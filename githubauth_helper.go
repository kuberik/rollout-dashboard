package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"log"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/kuberik/rollout-dashboard/pkg/githubapp"
)

// githubRefreshSkew is how long before expiry an access token is refreshed, so
// a request never starts with a token that dies mid-flight.
const githubRefreshSkew = 5 * time.Minute

// nonExpiringCookieAge is the client-side hint maxAge for a non-expiring token.
const nonExpiringCookieAge = 365 * 24 * 3600

// Cookie names for the GitHub App user-authorization flow.
const (
	// githubTokenCookie holds the user's GitHub access token (httpOnly, Secure).
	// The backend reads it per-request so it stays stateless; it forwards to
	// spokes automatically via the existing proxy (Cookie is a normal header).
	githubTokenCookie = "gh_token"
	// githubRefreshCookie and githubExpiryCookie are only set when the app (or
	// the user's org) enforces expiring user tokens: the refresh token, and the
	// access token's expiry as unix seconds. Same httpOnly + Secure protections
	// as gh_token; absent for non-expiring tokens.
	githubRefreshCookie = "gh_refresh_token"
	githubExpiryCookie  = "gh_token_expires"
	// githubStateCookie is the short-lived CSRF token for the OAuth round-trip.
	githubStateCookie = "gh_oauth_state"
	// githubReturnCookie remembers the in-app path to return to after login.
	githubReturnCookie = "gh_oauth_return"
)

// randomToken returns a URL-safe random hex string for CSRF state.
func randomToken() string {
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		// rand.Read failing is effectively impossible; fall back to a fixed
		// value so state comparison simply fails closed rather than panicking.
		return "state-unavailable"
	}
	return hex.EncodeToString(b)
}

// readCookie returns a cookie value or "" if absent.
func readCookie(c *gin.Context, name string) string {
	v, err := c.Cookie(name)
	if err != nil {
		return ""
	}
	return v
}

// secureCompare is a constant-time equality check for CSRF state.
func secureCompare(a, b string) bool {
	return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}

// sanitizeReturnPath ensures the post-login redirect stays same-origin: it must
// be an absolute in-app path ("/...") and not a protocol-relative ("//host")
// or scheme URL, preventing an open-redirect. Defaults to "/".
func sanitizeReturnPath(p string) string {
	if p == "" || !strings.HasPrefix(p, "/") || strings.HasPrefix(p, "//") {
		return "/"
	}
	return p
}

// setGitHubTokenCookies stores a token set from the code exchange or a refresh.
// An expiring token's cookies live as long as its refresh token, NOT as long as
// the 8h access token: the browser must keep sending them after the access
// token lapses so the next request can refresh it.
func setGitHubTokenCookies(c *gin.Context, t *githubapp.Tokens) {
	if !t.Expiring() {
		c.SetCookie(githubTokenCookie, t.AccessToken, nonExpiringCookieAge, "/", "", true, true)
		c.SetCookie(githubRefreshCookie, "", -1, "/", "", true, true)
		c.SetCookie(githubExpiryCookie, "", -1, "/", "", true, true)
		return
	}
	age := nonExpiringCookieAge / 2 // refresh tokens last ~6 months
	if !t.RefreshExpiresAt.IsZero() {
		age = int(time.Until(t.RefreshExpiresAt).Seconds())
	}
	c.SetCookie(githubTokenCookie, t.AccessToken, age, "/", "", true, true)
	c.SetCookie(githubRefreshCookie, t.RefreshToken, age, "/", "", true, true)
	c.SetCookie(githubExpiryCookie, strconv.FormatInt(t.ExpiresAt.Unix(), 10), age, "/", "", true, true)
}

// clearGitHubTokenCookies disconnects the user: every GitHub token cookie goes.
func clearGitHubTokenCookies(c *gin.Context) {
	c.SetCookie(githubTokenCookie, "", -1, "/", "", true, true)
	c.SetCookie(githubRefreshCookie, "", -1, "/", "", true, true)
	c.SetCookie(githubExpiryCookie, "", -1, "/", "", true, true)
}

// githubUserToken returns the viewing user's usable GitHub access token, or ""
// if they are not connected. Non-expiring tokens are returned as stored. An
// expiring token that is expired or about to be is refreshed first and the
// cookies rewritten; if GitHub rejects the refresh the cookies are cleared, so
// the UI sees "not connected" and asks to reconnect. A transient refresh
// failure keeps the cookies and reports not connected for this request only.
func githubUserToken(c *gin.Context) string {
	token := readCookie(c, githubTokenCookie)
	refresh := readCookie(c, githubRefreshCookie)
	expiry, err := strconv.ParseInt(readCookie(c, githubExpiryCookie), 10, 64)
	if refresh == "" || err != nil {
		return token // non-expiring (or not connected)
	}
	if token != "" && time.Until(time.Unix(expiry, 0)) > githubRefreshSkew {
		return token
	}
	tokens, err := githubapp.Refresh(c.Request.Context(), refresh)
	if err != nil {
		if errors.Is(err, githubapp.ErrRefreshRejected) {
			log.Printf("GitHub token refresh rejected, disconnecting: %v", err)
			clearGitHubTokenCookies(c)
		} else {
			log.Printf("GitHub token refresh failed: %v", err)
		}
		return ""
	}
	setGitHubTokenCookies(c, tokens)
	return tokens.AccessToken
}
