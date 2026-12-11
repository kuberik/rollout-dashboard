package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/kuberik/rollout-dashboard/pkg/auth"
)

// tokenAsIdentity accepts any bearer token and signs it in as a user named
// after it — handler tests care about the per-user trim, not JWT checks
// (pkg/auth covers those).
type tokenAsIdentity struct{}

func (tokenAsIdentity) Verify(_ context.Context, raw string) (*auth.Identity, error) {
	return &auth.Identity{Username: raw}, nil
}

// withSignIn turns sign-in on for routers built during the test.
func withSignIn(t *testing.T) {
	t.Helper()
	prev := identityVerifier
	identityVerifier = tokenAsIdentity{}
	auth.SetEnabled(true)
	t.Cleanup(func() {
		identityVerifier = prev
		auth.SetEnabled(false)
	})
}

// With sign-in on, the production router refuses every /api call that has no
// token — no service-account fallback — while liveness stays open.
func TestSignIn_RefusesAnonymousAPI(t *testing.T) {
	withSignIn(t)
	r := ClusterPathRewriteHandler(setupRouter())
	for path, want := range map[string]int{
		"/api/health":                     http.StatusOK,
		"/api/rollouts":                   http.StatusUnauthorized,
		"/api/rollouts/shop/checkout/pin": http.StatusUnauthorized,
		"/api/clusters/spoke1/rollouts":   http.StatusUnauthorized,
	} {
		method := http.MethodGet
		if strings.HasSuffix(path, "/pin") {
			method = http.MethodPost
		}
		w := httptest.NewRecorder()
		req := httptest.NewRequest(method, path, nil)
		req.Header.Set("X-Auth-Request-Email", "mallory@example.com")
		r.ServeHTTP(w, req)
		if w.Code != want {
			t.Errorf("%s %s = %d, want %d", method, path, w.Code, want)
		}
	}
}
