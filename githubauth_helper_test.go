package main

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/kuberik/rollout-dashboard/pkg/githubapp"
)

// runTokenHelper calls githubUserToken with the given request cookies and
// returns the token plus the Set-Cookie values the response carried.
func runTokenHelper(t *testing.T, cookies map[string]string) (string, map[string]*http.Cookie) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodGet, "/", nil)
	for k, v := range cookies {
		c.Request.AddCookie(&http.Cookie{Name: k, Value: v})
	}
	tok := githubUserToken(c)
	set := map[string]*http.Cookie{}
	for _, ck := range w.Result().Cookies() {
		set[ck.Name] = ck
	}
	return tok, set
}

func fakeGitHubTokens(t *testing.T, body string, calls *atomic.Int64, status int) {
	t.Helper()
	t.Setenv("GITHUB_APP_CLIENT_ID", "cid")
	t.Setenv("GITHUB_APP_CLIENT_SECRET", "secret")
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		w.WriteHeader(status)
		w.Write([]byte(body))
	}))
	t.Cleanup(ts.Close)
	t.Cleanup(githubapp.SetTokenURLForTest(ts.URL))
}

func expiryIn(d time.Duration) string { return strconv.FormatInt(time.Now().Add(d).Unix(), 10) }

func TestGitHubUserTokenNonExpiringUnchanged(t *testing.T) {
	var calls atomic.Int64
	fakeGitHubTokens(t, `{}`, &calls, 200)
	tok, set := runTokenHelper(t, map[string]string{githubTokenCookie: "ghu_plain"})
	if tok != "ghu_plain" || len(set) != 0 || calls.Load() != 0 {
		t.Fatalf("tok=%q set=%v calls=%d", tok, set, calls.Load())
	}
}

func TestGitHubUserTokenFreshExpiringNotRefreshed(t *testing.T) {
	var calls atomic.Int64
	fakeGitHubTokens(t, `{}`, &calls, 200)
	tok, set := runTokenHelper(t, map[string]string{
		githubTokenCookie: "a-fresh", githubRefreshCookie: "r-fresh", githubExpiryCookie: expiryIn(2 * time.Hour),
	})
	if tok != "a-fresh" || len(set) != 0 || calls.Load() != 0 {
		t.Fatalf("tok=%q set=%v calls=%d", tok, set, calls.Load())
	}
}

func TestGitHubUserTokenExpiredIsRefreshedAndCookiesRewritten(t *testing.T) {
	var calls atomic.Int64
	fakeGitHubTokens(t, `{"access_token":"a-new","expires_in":28800,"refresh_token":"r-new","refresh_token_expires_in":15897600}`, &calls, 200)
	// Access cookie already aged out of the browser: only refresh + expiry remain.
	tok, set := runTokenHelper(t, map[string]string{
		githubRefreshCookie: "r-expired-case", githubExpiryCookie: expiryIn(-time.Hour),
	})
	if tok != "a-new" || calls.Load() != 1 {
		t.Fatalf("tok=%q calls=%d", tok, calls.Load())
	}
	if set[githubTokenCookie].Value != "a-new" || set[githubRefreshCookie].Value != "r-new" || set[githubExpiryCookie] == nil {
		t.Fatalf("cookies not rewritten: %v", set)
	}
	for _, name := range []string{githubTokenCookie, githubRefreshCookie, githubExpiryCookie} {
		if !set[name].HttpOnly || !set[name].Secure {
			t.Errorf("%s must be HttpOnly+Secure", name)
		}
	}
}

func TestGitHubUserTokenRefreshRejectedClearsCookies(t *testing.T) {
	var calls atomic.Int64
	fakeGitHubTokens(t, `{"error":"bad_refresh_token"}`, &calls, 200)
	tok, set := runTokenHelper(t, map[string]string{
		githubTokenCookie: "a-old", githubRefreshCookie: "r-dead", githubExpiryCookie: expiryIn(time.Minute),
	})
	if tok != "" {
		t.Fatalf("tok = %q, want not connected", tok)
	}
	for _, name := range []string{githubTokenCookie, githubRefreshCookie, githubExpiryCookie} {
		if set[name] == nil || set[name].MaxAge >= 0 {
			t.Errorf("%s not cleared: %v", name, set[name])
		}
	}
}

func TestGitHubUserTokenTransientFailureKeepsCookies(t *testing.T) {
	var calls atomic.Int64
	fakeGitHubTokens(t, `oops`, &calls, 502)
	tok, set := runTokenHelper(t, map[string]string{
		githubTokenCookie: "a-old", githubRefreshCookie: "r-transient", githubExpiryCookie: expiryIn(-time.Minute),
	})
	if tok != "" || len(set) != 0 {
		t.Fatalf("tok=%q set=%v", tok, set)
	}
}
