package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"

	kustomizev1 "github.com/fluxcd/kustomize-controller/api/v1"
	"github.com/gin-gonic/gin"
	"github.com/kuberik/rollout-dashboard/pkg/kubernetes"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

// kindRBAC fakes the per-user SelfSubjectAccessReview: a user is allowed the
// kinds listed for them ("*" = all), rollouts always (visibility is separate).
type kindRBAC struct {
	mu    sync.Mutex
	calls int
	allow map[string]map[string]bool // user -> resource -> allowed
}

func (k *kindRBAC) install(t *testing.T) {
	t.Helper()
	t.Cleanup(kubernetes.SetListRolloutsPermissionCheckForTest(func(_ *gin.Context, _ string) (bool, error) { return true, nil }))
	t.Cleanup(kubernetes.SetKindPermissionCheckForTest(func(c *gin.Context, ref kubernetes.KindRef, _, _ string) (bool, error) {
		user := c.GetHeader("Authorization")[len("Bearer "):]
		k.mu.Lock()
		defer k.mu.Unlock()
		k.calls++
		return k.allow[user]["*"] || k.allow[user][ref.Resource], nil
	}))
}

func ksObj(ns, name string) *kustomizev1.Kustomization {
	return &kustomizev1.Kustomization{ObjectMeta: metav1.ObjectMeta{Namespace: ns, Name: name}}
}

func rbacGet(t *testing.T, path, token string) (int, map[string]json.RawMessage) {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, path, nil)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	w := httptest.NewRecorder()
	setupRouter().ServeHTTP(w, req)
	var body map[string]json.RawMessage
	_ = json.Unmarshal(w.Body.Bytes(), &body)
	return w.Code, body
}

func itemCount(t *testing.T, raw json.RawMessage) int {
	t.Helper()
	var l struct {
		Items []json.RawMessage `json:"items"`
	}
	if err := json.Unmarshal(raw, &l); err != nil {
		t.Fatalf("list %s: %v", raw, err)
	}
	return len(l.Items)
}

func kindFixture(t *testing.T) {
	hcIsolation(t)
	withHCReadClient(t, nil, rolloutObj("team-a", "app"), ksObj("team-a", "app"),
		relSource("team-a", "s"), relSlice("team-a", "s"))
}

func TestRolloutsList_RelatedKindsFollowUserRBAC(t *testing.T) {
	kindFixture(t)
	withSignIn(t)
	rb := &kindRBAC{allow: map[string]map[string]bool{
		"bob":   {},
		"alice": {"*": true},
		"carol": {"kustomizations": true},
	}}
	rb.install(t)

	want := map[string][3]int{ // kustomizations, releaseSources, releaseSlices
		"bob":   {0, 0, 0},
		"alice": {1, 1, 1},
		"carol": {1, 0, 0},
	}
	for user, w := range want {
		code, body := rbacGet(t, "/api/rollouts", user)
		if code != http.StatusOK {
			t.Fatalf("%s: status %d", user, code)
		}
		if n := itemCount(t, body["rollouts"]); n != 1 {
			t.Errorf("%s: rollouts = %d, want 1 (rollouts visibility is independent)", user, n)
		}
		got := [3]int{itemCount(t, body["kustomizations"]), itemCount(t, body["releaseSources"]), itemCount(t, body["releaseSlices"])}
		if got != w {
			t.Errorf("%s: kustomizations/releaseSources/releaseSlices = %v, want %v", user, got, w)
		}
		if _, partial := body["partialReads"]; partial {
			t.Errorf("%s: hidden kinds must not be reported as partialReads: %s", user, body["partialReads"])
		}
	}
}

func TestRolloutsList_NoIdentityUnchanged(t *testing.T) {
	kindFixture(t)
	rb := &kindRBAC{}
	rb.install(t)
	code, body := rbacGet(t, "/api/rollouts", "")
	if code != http.StatusOK {
		t.Fatalf("status %d", code)
	}
	if itemCount(t, body["kustomizations"]) != 1 || itemCount(t, body["releaseSources"]) != 1 {
		t.Fatalf("anonymous (sign-in off) response lost objects: %v", body)
	}
	if rb.calls != 0 {
		t.Fatalf("no identity must not run access reviews, ran %d", rb.calls)
	}
}

func TestRolloutsList_KindReviewsAreCached(t *testing.T) {
	kindFixture(t)
	withSignIn(t)
	rb := &kindRBAC{allow: map[string]map[string]bool{"alice": {"*": true}}}
	rb.install(t)
	rbacGet(t, "/api/rollouts", "alice")
	first := rb.calls
	if first == 0 {
		t.Fatal("expected access reviews on the first request")
	}
	rbacGet(t, "/api/rollouts", "alice")
	if rb.calls != first {
		t.Fatalf("second request ran %d more reviews, want 0 (cached)", rb.calls-first)
	}
}

func TestRolloutDetail_RelatedKindsFollowUserRBAC(t *testing.T) {
	kindFixture(t)
	withSignIn(t)
	rb := &kindRBAC{allow: map[string]map[string]bool{"bob": {}, "alice": {"*": true}}}
	rb.install(t)

	_, body := rbacGet(t, "/api/rollouts/team-a/app", "alice")
	if string(body["kustomizations"]) == "null" || body["kustomizations"] == nil {
		t.Fatalf("alice lost kustomizations: %s", body["kustomizations"])
	}
	code, body := rbacGet(t, "/api/rollouts/team-a/app", "bob")
	if code != http.StatusOK {
		t.Fatalf("bob: status %d, hidden kinds must not fail the page", code)
	}
	for _, f := range []string{"kustomizations", "ociRepositories", "rolloutGates", "environment", "rolloutTests", "helmReleases"} {
		if s := string(body[f]); s != "null" {
			t.Errorf("bob: %s = %s, want null", f, s)
		}
	}
	if len(body["rollout"]) == 0 || string(body["rollout"]) == "null" {
		t.Fatalf("bob lost the rollout itself")
	}
}

func TestKindEndpoints_ForbiddenWithoutKindRBAC(t *testing.T) {
	kindFixture(t)
	withSignIn(t)
	rb := &kindRBAC{allow: map[string]map[string]bool{"bob": {}, "alice": {"*": true}}}
	rb.install(t)
	for _, p := range []string{
		"/api/kustomizations/team-a/app/test",
		"/api/kustomizations/team-a/app/managed-resources",
		"/api/rollouts/team-a/app/environments",
		"/api/rollouts/team-a/app/health-checks",
	} {
		if code, _ := rbacGet(t, p, "bob"); code != http.StatusForbidden {
			t.Errorf("bob %s = %d, want 403", p, code)
		}
	}
	if code, _ := rbacGet(t, "/api/kustomizations/team-a/app/test", "alice"); code != http.StatusOK {
		t.Errorf("alice kustomization test = %d, want 200", code)
	}
}
