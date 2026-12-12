// Package githubapp authenticates GitHub API calls as the *viewing user* via
// the GitHub App's user-authorization (user-to-server) flow, rather than as the
// app installation. This means commit data the dashboard surfaces is scoped to
// what each user can actually see on GitHub — a user with no access to a repo
// gets a 404, never someone else's private history.
//
// The app itself is identified by GITHUB_APP_CLIENT_ID / GITHUB_APP_CLIENT_SECRET.
// Tokens are held in httpOnly cookies by the caller, never server-side. Apps
// with token expiry disabled get non-expiring access tokens; apps (or orgs) that
// enforce expiry get an 8h access token plus a refresh token, which Refresh
// trades for a new pair.
package githubapp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/google/go-github/v88/github"
	"golang.org/x/sync/singleflight"

	"github.com/kuberik/rollout-dashboard/pkg/githubcache"
)

const (
	githubAuthorizeURL = "https://github.com/login/oauth/authorize"
	githubTokenURL     = "https://github.com/login/oauth/access_token"
)

// testTokenURL, set only via SetTokenURLForTest, replaces the GitHub token
// endpoint with a stub server.
var testTokenURL string

func tokenURL() string {
	if testTokenURL != "" {
		return testTokenURL
	}
	return githubTokenURL
}

// SetTokenURLForTest points the code exchange and refresh grant at u. Returns
// a restore func; same sequential-tests caveat as SetBaseURLForTest.
func SetTokenURLForTest(u string) func() {
	testTokenURL = u
	return func() { testTokenURL = "" }
}

// Configured reports whether the GitHub App user-OAuth env vars are set.
func Configured() bool {
	return os.Getenv("GITHUB_APP_CLIENT_ID") != "" && os.Getenv("GITHUB_APP_CLIENT_SECRET") != ""
}

func clientID() string     { return os.Getenv("GITHUB_APP_CLIENT_ID") }
func clientSecret() string { return os.Getenv("GITHUB_APP_CLIENT_SECRET") }

// AuthorizeURL builds the GitHub user-authorization redirect the browser is sent
// to when the user clicks "Connect GitHub". redirectURI must match a callback
// URL registered on the GitHub App; state is an opaque CSRF token echoed back to
// the callback. GitHub App user tokens derive access from the app's permissions
// intersected with the user's — no OAuth scope param is used.
func AuthorizeURL(redirectURI, state string) string {
	q := url.Values{}
	q.Set("client_id", clientID())
	q.Set("redirect_uri", redirectURI)
	q.Set("state", state)
	return githubAuthorizeURL + "?" + q.Encode()
}

// Tokens is what GitHub's token endpoint returns for a user authorization.
// ExpiresAt / RefreshExpiresAt are zero for non-expiring tokens (the app has
// "expire user authorization tokens" disabled), in which case RefreshToken is
// empty too and the access token is simply used until GitHub says 401.
type Tokens struct {
	AccessToken      string
	RefreshToken     string
	ExpiresAt        time.Time
	RefreshExpiresAt time.Time
}

// Expiring reports whether the access token has a lifetime and so needs
// refreshing.
func (t Tokens) Expiring() bool { return !t.ExpiresAt.IsZero() }

// ErrRefreshRejected means GitHub definitively refused the refresh token
// (expired, revoked, already rotated). The caller must treat the user as not
// connected; a transient failure is any other error and is worth retrying.
var ErrRefreshRejected = errors.New("github refresh token rejected")

// ExchangeCode swaps the authorization code from the callback for user tokens,
// authenticating the exchange with the app's client id + secret.
func ExchangeCode(ctx context.Context, code, redirectURI string) (*Tokens, error) {
	form := url.Values{}
	form.Set("code", code)
	form.Set("redirect_uri", redirectURI)
	tokens, _, err := postTokenRequest(ctx, form)
	return tokens, err
}

// tokenResponse is the JSON GitHub answers both the code exchange and the
// refresh grant with. Errors arrive as a 200 with `error` set.
type tokenResponse struct {
	AccessToken           string `json:"access_token"`
	TokenType             string `json:"token_type"`
	ExpiresIn             int64  `json:"expires_in"`
	RefreshToken          string `json:"refresh_token"`
	RefreshTokenExpiresIn int64  `json:"refresh_token_expires_in"`
	Error                 string `json:"error"`
	ErrorDescription      string `json:"error_description"`
}

// postTokenRequest posts form (plus the app's client id + secret) to the token
// endpoint. The second return is the GitHub-side error code, if any, so the
// refresh path can tell a rejected token from a transport failure.
func postTokenRequest(ctx context.Context, form url.Values) (*Tokens, string, error) {
	form.Set("client_id", clientID())
	form.Set("client_secret", clientSecret())

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, tokenURL(), strings.NewReader(form.Encode()))
	if err != nil {
		return nil, "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")

	httpClient := &http.Client{Timeout: 15 * time.Second}
	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()

	var body tokenResponse
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		return nil, "", fmt.Errorf("failed to decode token response: %w", err)
	}
	if body.Error != "" {
		return nil, body.Error, fmt.Errorf("github token exchange failed: %s (%s)", body.Error, body.ErrorDescription)
	}
	if body.AccessToken == "" {
		return nil, "", fmt.Errorf("github token exchange returned no access token")
	}
	now := time.Now()
	t := &Tokens{AccessToken: body.AccessToken}
	if body.ExpiresIn > 0 {
		t.ExpiresAt = now.Add(time.Duration(body.ExpiresIn) * time.Second)
		t.RefreshToken = body.RefreshToken
		if body.RefreshTokenExpiresIn > 0 {
			t.RefreshExpiresAt = now.Add(time.Duration(body.RefreshTokenExpiresIn) * time.Second)
		}
	}
	return t, "", nil
}

// refreshReuseWindow is how long the result of a refresh is remembered under
// the OLD refresh token. GitHub rotates the refresh token on every use, so a
// second request that still carries the old cookie (the browser had several
// calls in flight, or the new Set-Cookie hadn't landed yet) would otherwise be
// refused and look like a revocation.
const refreshReuseWindow = time.Minute

var (
	refreshGroup singleflight.Group
	refreshMu    sync.Mutex
	refreshed    = map[string]refreshedEntry{}
)

type refreshedEntry struct {
	tokens *Tokens
	at     time.Time
}

// Refresh trades a refresh token for a fresh token pair. Concurrent calls with
// the same refresh token share one request to GitHub, and a call shortly after
// reuses that answer, because the old refresh token is dead the moment GitHub
// has rotated it. Returns ErrRefreshRejected if GitHub refuses the token.
func Refresh(ctx context.Context, refreshToken string) (*Tokens, error) {
	refreshMu.Lock()
	now := time.Now()
	for k, e := range refreshed {
		if now.Sub(e.at) > refreshReuseWindow {
			delete(refreshed, k)
		}
	}
	if e, ok := refreshed[refreshToken]; ok {
		refreshMu.Unlock()
		return e.tokens, nil
	}
	refreshMu.Unlock()

	v, err, _ := refreshGroup.Do(refreshToken, func() (any, error) {
		form := url.Values{}
		form.Set("grant_type", "refresh_token")
		form.Set("refresh_token", refreshToken)
		// Detached from the first caller's context: the other waiters share this
		// result, and abandoning it midway could leave the token rotated but lost.
		rctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 20*time.Second)
		defer cancel()
		tokens, code, err := postTokenRequest(rctx, form)
		if err != nil {
			if code != "" {
				return nil, fmt.Errorf("%w: %v", ErrRefreshRejected, err)
			}
			return nil, err
		}
		refreshMu.Lock()
		refreshed[refreshToken] = refreshedEntry{tokens: tokens, at: time.Now()}
		refreshMu.Unlock()
		return tokens, nil
	})
	if err != nil {
		return nil, err
	}
	return v.(*Tokens), nil
}

// UserClient returns a github client that acts as the user who owns token.
//
// ⭐ EVERY GET THIS CLIENT MAKES IS CONDITIONAL. `githubcache.Shared()` is the
// client's transport, so a repeat question carries the stored `ETag` and comes
// back `304 Not Modified` — which GitHub does not charge to the rate limit —
// instead of re-downloading a comparison the dashboard already has.
//
// ⚠️ THE ORDER OF THESE TWO OPTIONS IS THE SECURITY PROPERTY, not a style
// choice. go-github's `newClient` installs `WithTransport` first and then wraps
// it with the token setter, so the cache sees each request WITH its final
// `Authorization` header and partitions on it. A cache placed above the auth
// layer would file every user's private answers under one key. See the package
// comment on `pkg/githubcache`.
func UserClient(token string) (*github.Client, error) {
	return github.NewClient(userClientOptions(token)...)
}

// testBaseURL, set only via SetBaseURLForTest, redirects every UserClient
// built while it's non-empty at a stub server instead of api.github.com — the
// seam that lets a handler test (main_github_pulls_test.go) exercise the real
// production call path (handler -> UserClient -> go-github) against an
// httptest server, the same way kubernetes.SetReadClientForTest lets handler
// tests swap in a fake Kubernetes client.
var testBaseURL string

// SetBaseURLForTest points every UserClient built while active at baseURL
// (must be a full URL ending in "/"). Returns a restore func; tests are
// expected to run sequentially (this is a package-level var, not
// goroutine-safe against concurrent tests setting it).
func SetBaseURLForTest(baseURL string) func() {
	testBaseURL = baseURL
	return func() { testBaseURL = "" }
}

// userClientOptions is the option list UserClient is built from, split out so a
// test can append `WithURLs` and exercise the REAL chain against a stub server
// rather than a hand-rebuilt copy of it.
func userClientOptions(token string) []github.ClientOptionsFunc {
	opts := []github.ClientOptionsFunc{
		github.WithTransport(githubcache.Shared()),
		github.WithAuthToken(token),
	}
	if testBaseURL != "" {
		opts = append(opts, github.WithURLs(&testBaseURL, &testBaseURL))
	}
	return opts
}

// AuthenticatedUser looks up the login + avatar for a token, used to render the
// connected identity and to validate that a stored token is still good.
type AuthenticatedUser struct {
	Login     string `json:"login"`
	AvatarURL string `json:"avatarUrl"`
}

// CurrentUser calls /user with the token. Returns an error if the token is
// invalid/revoked, which the caller treats as "not connected".
func CurrentUser(ctx context.Context, token string) (*AuthenticatedUser, error) {
	client, err := UserClient(token)
	if err != nil {
		return nil, err
	}
	u, _, err := client.Users.Get(ctx, "")
	if err != nil {
		return nil, err
	}
	return &AuthenticatedUser{Login: u.GetLogin(), AvatarURL: u.GetAvatarURL()}, nil
}
