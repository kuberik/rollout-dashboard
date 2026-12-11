package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/kuberik/rollout-dashboard/pkg/auth"
	"github.com/kuberik/rollout-dashboard/pkg/kubernetes"
)

// allowAnonymousWritesForTest is ALLOW_ANONYMOUS_WRITES=true for one test:
// handler tests that drive mutations without sign-in opt in, exactly as an
// operator would.
func allowAnonymousWritesForTest(t *testing.T) {
	t.Helper()
	prev := auth.AnonymousWritesAllowed()
	auth.SetAnonymousWritesAllowed(true)
	t.Cleanup(func() { auth.SetAnonymousWritesAllowed(prev) })
}

// mutationRoutes is every route that changes the cluster. A new mutating
// route belongs here.
var mutationRoutes = []string{
	"/api/rollouts/team-a/app/pin",
	"/api/rollouts/team-a/app/force-deploy",
	"/api/rollouts/team-a/app/bypass-gates",
	"/api/rollouts/team-a/app/change-version",
	"/api/rollouts/team-a/app/unblock-failed",
	"/api/rollouts/team-a/app/mark-successful",
	"/api/rollouts/team-a/app/reconcile",
	"/api/rollouts/team-a/app/continue",
	"/api/rollouts/team-a/app/retry",
	"/api/rollouts/team-a/app/approve",
}

// errWriteClientReached marks that a handler got past the read-only check.
var errWriteClientReached = errors.New("write client reached")

// countWriteClient swaps writeClientFn for one that counts calls and fails,
// so a test sees whether a handler asked for a write identity at all.
func countWriteClient(t *testing.T) *int {
	t.Helper()
	calls := 0
	prev := writeClientFn
	writeClientFn = func(*gin.Context) (*kubernetes.Client, error) {
		calls++
		return nil, errWriteClientReached
	}
	t.Cleanup(func() { writeClientFn = prev })
	return &calls
}

// Bodies valid enough to get every handler past its request validation.
const mutationBody = `{"version":"v1","message":"m","mode":"all","gates":["g"]}`

func postMutation(r http.Handler, path, token string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(mutationBody))
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	r.ServeHTTP(w, req)
	return w
}

// Without sign-in and without the opt-in, every mutation is a 403 that says
// the dashboard is read-only, and no write identity is ever built.
func TestReadOnly_RefusesEveryMutation(t *testing.T) {
	gin.SetMode(gin.TestMode)
	calls := countWriteClient(t)
	r := ClusterPathRewriteHandler(setupRouter())
	for _, path := range mutationRoutes {
		w := postMutation(r, path, "")
		if w.Code != http.StatusForbidden {
			t.Errorf("POST %s = %d, want 403 (%s)", path, w.Code, w.Body.String())
			continue
		}
		var body map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
			t.Fatalf("POST %s: bad JSON: %v", path, err)
		}
		if body["readOnly"] != true || !strings.Contains(body["details"].(string), auth.AnonymousWritesEnv) {
			t.Errorf("POST %s body = %v, want readOnly and a pointer to %s", path, body, auth.AnonymousWritesEnv)
		}
	}
	if *calls != 0 {
		t.Errorf("write client built %d times on a read-only dashboard", *calls)
	}
}

// Reads stay open on a read-only dashboard.
func TestReadOnly_ReadsStayOpen(t *testing.T) {
	gin.SetMode(gin.TestMode)
	fc, err := kubernetes.NewTestClient(gateKindFixture()...)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(kubernetes.SetReadClientForTest(fc))
	r := ClusterPathRewriteHandler(setupRouter())
	for _, path := range []string{"/api/rollouts", "/api/rollouts/team-a/app"} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		if w.Code != http.StatusOK {
			t.Errorf("GET %s = %d, want 200 (%s)", path, w.Code, w.Body.String())
		}
	}
}

// The permissions endpoints answer "nothing allowed, read-only" without an
// access review, so the frontend disables its actions instead of letting
// them fail.
func TestReadOnly_PermissionsSayReadOnly(t *testing.T) {
	gin.SetMode(gin.TestMode)
	calls := countWriteClient(t)
	r := ClusterPathRewriteHandler(setupRouter())

	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/rollouts/team-a/app/permissions/all", nil))
	if w.Code != http.StatusOK {
		t.Fatalf("permissions/all = %d: %s", w.Code, w.Body.String())
	}
	var all struct {
		Permissions map[string]bool `json:"permissions"`
		ReadOnly    bool            `json:"readOnly"`
		Reason      string          `json:"reason"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &all); err != nil {
		t.Fatal(err)
	}
	if !all.ReadOnly || all.Reason == "" {
		t.Errorf("permissions/all = %s, want readOnly with a reason", w.Body.String())
	}
	for _, action := range []string{"update", "patch", "approve"} {
		if allowed, present := all.Permissions[action]; !present || allowed {
			t.Errorf("permissions/all %s = %v (present %v), want false", action, allowed, present)
		}
	}

	w = httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/rollouts/team-a/app/permissions?verb=patch", nil))
	var one map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &one); err != nil {
		t.Fatal(err)
	}
	if w.Code != http.StatusOK || one["allowed"] != false || one["readOnly"] != true {
		t.Errorf("permissions = %d %s, want allowed=false readOnly=true", w.Code, w.Body.String())
	}
	if *calls != 0 {
		t.Errorf("access review identity built %d times on a read-only dashboard", *calls)
	}
}

// ALLOW_ANONYMOUS_WRITES=true restores service-account writes: every
// mutation reaches the write client.
func TestReadOnly_AnonymousWritesOptIn(t *testing.T) {
	gin.SetMode(gin.TestMode)
	allowAnonymousWritesForTest(t)
	calls := countWriteClient(t)
	r := ClusterPathRewriteHandler(setupRouter())
	for _, path := range mutationRoutes {
		if w := postMutation(r, path, ""); w.Code == http.StatusForbidden {
			t.Errorf("POST %s = 403 with anonymous writes allowed: %s", path, w.Body.String())
		}
	}
	if *calls != len(mutationRoutes) {
		t.Errorf("write client built %d times, want %d (once per mutation)", *calls, len(mutationRoutes))
	}
}

// With sign-in the read-only rule does not apply: a verified user writes as
// themselves whatever ALLOW_ANONYMOUS_WRITES says.
func TestReadOnly_SignedInUserWrites(t *testing.T) {
	gin.SetMode(gin.TestMode)
	withSignIn(t)
	calls := countWriteClient(t)
	r := ClusterPathRewriteHandler(setupRouter())
	for _, path := range mutationRoutes {
		if w := postMutation(r, path, "alice"); w.Code == http.StatusForbidden {
			t.Errorf("POST %s as alice = 403: %s", path, w.Body.String())
		}
	}
	if *calls != len(mutationRoutes) {
		t.Errorf("write client built %d times, want %d", *calls, len(mutationRoutes))
	}
}
