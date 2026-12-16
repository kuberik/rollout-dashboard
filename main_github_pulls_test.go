package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	rolloutv1alpha1 "github.com/kuberik/rollout-controller/api/v1alpha1"

	"github.com/gin-gonic/gin"
	"github.com/kuberik/rollout-dashboard/pkg/githubapp"
	"github.com/kuberik/rollout-dashboard/pkg/kubernetes"
	"sigs.k8s.io/controller-runtime/pkg/client"
)

// rolloutWithSource builds a rollout whose status.source is set, the only
// signal handleGitHubPullRequest's cluster-scope check has for "does some
// visible rollout deploy this repo".
func rolloutWithSource(namespace, name, source string) *rolloutv1alpha1.Rollout {
	r := rolloutObj(namespace, name)
	r.Status.Source = &source
	return r
}

// setupGitHubPullsTest wires a fake Kubernetes read client (seeded with objs)
// and points every githubapp.UserClient at the given stub GitHub server for
// the duration of the test.
func setupGitHubPullsTest(t *testing.T, objs []client.Object) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)

	fakeClient, err := kubernetes.NewTestClient(objs...)
	if err != nil {
		t.Fatalf("NewTestClient: %v", err)
	}
	t.Cleanup(kubernetes.SetReadClientForTest(fakeClient))

	return setupRouter()
}

func doGitHubPullsRequest(r *gin.Engine, path, token string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, path, nil)
	if token != "" {
		req.AddCookie(&http.Cookie{Name: githubTokenCookie, Value: token})
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func TestGitHubPullRequest_NotInCluster404(t *testing.T) {
	r := setupGitHubPullsTest(t, []client.Object{
		rolloutWithSource("team-a", "app-1", "https://github.com/some-owner/some-repo"),
	})
	// No stub server needed: the cluster-scope check runs before any GitHub call.
	w := doGitHubPullsRequest(r, "/api/github/pulls/other-owner/other-repo/1", "ghu_test_token")
	if w.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404 (body: %s)", w.Code, w.Body.String())
	}
	if !contains(w.Body.String(), `"error":"not_found"`) {
		t.Fatalf("body = %s, want error=not_found", w.Body.String())
	}
	if !contains(w.Body.String(), `"scope":"repo"`) {
		t.Fatalf("body = %s, want scope=repo (the repo itself is not deployed here)", w.Body.String())
	}
}

func TestGitHubPullRequest_WrongPRNumber404ScopePR(t *testing.T) {
	// The repo IS deployed on this cluster, but the PR number GitHub answers
	// 404 for is wrong — the frontend must tell this apart from "wrong repo"
	// (scope=repo above) so it can print "PR #999 not found in owner/repo",
	// not "no service on this cluster deploys owner/repo".
	r := setupGitHubPullsTest(t, []client.Object{
		rolloutWithSource("team-a", "app-1", "https://github.com/octo/repo"),
	})

	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		fmt.Fprint(w, `{"message":"Not Found"}`)
	}))
	defer ts.Close()
	defer githubapp.SetBaseURLForTest(ts.URL + "/")()

	w := doGitHubPullsRequest(r, "/api/github/pulls/octo/repo/999", "ghu_wrongpr_token")
	if w.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404 (body: %s)", w.Code, w.Body.String())
	}
	if !contains(w.Body.String(), `"error":"not_found"`) {
		t.Fatalf("body = %s, want error=not_found", w.Body.String())
	}
	if !contains(w.Body.String(), `"scope":"pr"`) {
		t.Fatalf("body = %s, want scope=pr (the repo is deployed here; the PR number is wrong)", w.Body.String())
	}
}

func TestGitHubPullRequest_NoToken401(t *testing.T) {
	r := setupGitHubPullsTest(t, []client.Object{
		rolloutWithSource("team-a", "app-1", "https://github.com/octo/repo"),
	})
	w := doGitHubPullsRequest(r, "/api/github/pulls/octo/repo/1", "")
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401 (body: %s)", w.Code, w.Body.String())
	}
	if !contains(w.Body.String(), `"error":"github_not_connected"`) {
		t.Fatalf("body = %s, want error=github_not_connected", w.Body.String())
	}
}

func TestGitHubPullRequest_Open(t *testing.T) {
	r := setupGitHubPullsTest(t, []client.Object{
		rolloutWithSource("team-a", "app-1", "https://github.com/octo/repo"),
	})

	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch req.URL.Path {
		case "/repos/octo/repo/pulls/42":
			fmt.Fprint(w, `{"number":42,"title":"Add feature","html_url":"https://github.com/octo/repo/pull/42","state":"open","user":{"login":"alice"},"created_at":"2026-09-07T00:00:00Z","head":{"sha":"abc1234def"},"changed_files":4}`)
		case "/repos/octo/repo/commits/abc1234def/check-runs":
			// Open PR, no merge sha yet: checks are asked on the head sha.
			// No check-runs at all on this repo -> state "none".
			fmt.Fprint(w, `{"total_count":0,"check_runs":[]}`)
		default:
			t.Fatalf("unexpected path %s", req.URL.Path)
		}
	}))
	defer ts.Close()
	defer githubapp.SetBaseURLForTest(ts.URL + "/")()

	w := doGitHubPullsRequest(r, "/api/github/pulls/octo/repo/42", "ghu_open_token")
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body: %s)", w.Code, w.Body.String())
	}
	var body map[string]interface{}
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal: %v (body: %s)", err, w.Body.String())
	}
	if body["state"] != "open" {
		t.Fatalf("state = %v, want open", body["state"])
	}
	if body["author"] != "alice" {
		t.Fatalf("author = %v, want alice", body["author"])
	}
	if body["mergedAt"] != nil {
		t.Fatalf("mergedAt = %v, want nil", body["mergedAt"])
	}
	if ci, ok := body["containedIn"].([]interface{}); !ok || len(ci) != 0 {
		t.Fatalf("containedIn = %v, want empty list", body["containedIn"])
	}
	if body["containedInAll"] != false {
		t.Fatalf("containedInAll = %v, want false", body["containedInAll"])
	}
	if got := w.Header().Get("Cache-Control"); got != "private, no-store" {
		t.Fatalf("Cache-Control = %q, want %q", got, "private, no-store")
	}
	if body["openedAt"] != "2026-09-07T00:00:00Z" {
		t.Fatalf("openedAt = %v, want 2026-09-07T00:00:00Z", body["openedAt"])
	}
	if body["headSha"] != "abc1234def" {
		t.Fatalf("headSha = %v, want abc1234def", body["headSha"])
	}
	if body["changedFiles"] != float64(4) {
		t.Fatalf("changedFiles = %v, want 4", body["changedFiles"])
	}
	checks, ok := body["checks"].(map[string]interface{})
	if !ok {
		t.Fatalf("checks = %v, want an object", body["checks"])
	}
	if checks["state"] != "none" {
		t.Fatalf("checks.state = %v, want none (no check-runs on this repo)", checks["state"])
	}
	if checks["total"] != float64(0) || checks["failed"] != float64(0) {
		t.Fatalf("checks = %v, want total=0 failed=0", checks)
	}
	if checks["url"] != nil {
		t.Fatalf("checks.url = %v, want null (matches frontend's PrChecks.url: string | null)", checks["url"])
	}
}

func TestGitHubPullRequest_Closed(t *testing.T) {
	r := setupGitHubPullsTest(t, []client.Object{
		rolloutWithSource("team-a", "app-1", "https://github.com/octo/repo"),
	})

	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"number":7,"title":"Abandoned","html_url":"https://github.com/octo/repo/pull/7","state":"closed","user":{"login":"bob"}}`)
	}))
	defer ts.Close()
	defer githubapp.SetBaseURLForTest(ts.URL + "/")()

	w := doGitHubPullsRequest(r, "/api/github/pulls/octo/repo/7", "ghu_closed_token")
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body: %s)", w.Code, w.Body.String())
	}
	var body map[string]interface{}
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	if body["state"] != "closed" {
		t.Fatalf("state = %v, want closed", body["state"])
	}
}

func TestGitHubPullRequest_MergedContainsCommits(t *testing.T) {
	r := setupGitHubPullsTest(t, []client.Object{
		rolloutWithSource("team-a", "app-1", "https://github.com/octo/repo"),
	})

	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case req.URL.Path == "/repos/octo/repo/pulls/99":
			fmt.Fprint(w, `{
				"number":99,"title":"Ship it","html_url":"https://github.com/octo/repo/pull/99",
				"state":"closed","merged_at":"2026-01-01T00:00:00Z","merge_commit_sha":"deadbeef01",
				"base":{"ref":"main","repo":{"default_branch":"main"}},"user":{"login":"carol"}
			}`)
		// ⭐ CONTAINMENT IS AN ANCESTRY COMPARE NOW, NOT A `since=` WALK — and the
		// path itself is the assertion: `{mergeSha}...{defaultBranch}`.
		case req.URL.Path == "/repos/octo/repo/compare/deadbeef01...main":
			fmt.Fprint(w, `{"status":"ahead","total_commits":1,"commits":[{"sha":"cafebabe02"}]}`)
		case req.URL.Path == "/repos/octo/repo/commits/deadbeef01/check-runs":
			// Merged PR: checks are asked on the merge sha. One passed, one
			// failed -> overall "failure".
			fmt.Fprint(w, `{"total_count":2,"check_runs":[
				{"status":"completed","conclusion":"success"},
				{"status":"completed","conclusion":"failure"}
			]}`)
		case strings.HasSuffix(req.URL.Path, "/timeline"):
			fmt.Fprint(w, "[]")
		default:
			t.Fatalf("unexpected path %s", req.URL.Path)
		}
	}))
	defer ts.Close()
	defer githubapp.SetBaseURLForTest(ts.URL + "/")()

	w := doGitHubPullsRequest(r, "/api/github/pulls/octo/repo/99", "ghu_merged_token")
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body: %s)", w.Code, w.Body.String())
	}
	var body map[string]interface{}
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	if body["state"] != "merged" {
		t.Fatalf("state = %v, want merged", body["state"])
	}
	if body["mergeCommitSha"] != "deadbeef01" {
		t.Fatalf("mergeCommitSha = %v, want deadbeef01", body["mergeCommitSha"])
	}
	if body["base"] != "main" {
		t.Fatalf("base = %v, want main", body["base"])
	}
	ci, ok := body["containedIn"].([]interface{})
	if !ok || len(ci) != 2 {
		t.Fatalf("containedIn = %v, want 2 shas", body["containedIn"])
	}
	if body["containedInAll"] != false {
		t.Fatalf("containedInAll = %v, want false", body["containedInAll"])
	}
	checks, ok := body["checks"].(map[string]interface{})
	if !ok {
		t.Fatalf("checks = %v, want an object", body["checks"])
	}
	if checks["state"] != "failure" {
		t.Fatalf("checks.state = %v, want failure (one of two runs failed)", checks["state"])
	}
	if checks["total"] != float64(2) || checks["failed"] != float64(1) {
		t.Fatalf("checks = %v, want total=2 failed=1", checks)
	}
	if checks["url"] != "https://github.com/octo/repo/commit/deadbeef01/checks" {
		t.Fatalf("checks.url = %v", checks["url"])
	}
}

// TestGitHubPullRequest_ChecksPending covers the third checks.state: a run
// that hasn't completed yet outranks a co-existing failure — the verdict
// isn't in, so "pending" beats "failure" here.
func TestGitHubPullRequest_ChecksPending(t *testing.T) {
	r := setupGitHubPullsTest(t, []client.Object{
		rolloutWithSource("team-a", "app-1", "https://github.com/octo/repo"),
	})

	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch req.URL.Path {
		case "/repos/octo/repo/pulls/11":
			fmt.Fprint(w, `{"number":11,"title":"WIP","html_url":"https://github.com/octo/repo/pull/11","state":"open","user":{"login":"dan"},"head":{"sha":"headsha11"}}`)
		case "/repos/octo/repo/commits/headsha11/check-runs":
			fmt.Fprint(w, `{"total_count":2,"check_runs":[
				{"status":"completed","conclusion":"failure"},
				{"status":"in_progress","conclusion":null}
			]}`)
		default:
			t.Fatalf("unexpected path %s", req.URL.Path)
		}
	}))
	defer ts.Close()
	defer githubapp.SetBaseURLForTest(ts.URL + "/")()

	w := doGitHubPullsRequest(r, "/api/github/pulls/octo/repo/11", "ghu_pending_token")
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body: %s)", w.Code, w.Body.String())
	}
	var body map[string]interface{}
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	checks, ok := body["checks"].(map[string]interface{})
	if !ok {
		t.Fatalf("checks = %v, want an object", body["checks"])
	}
	if checks["state"] != "pending" {
		t.Fatalf("checks.state = %v, want pending (a run is still in progress)", checks["state"])
	}
	if checks["total"] != float64(2) {
		t.Fatalf("checks.total = %v, want 2", checks["total"])
	}
}

func TestGitHubPullRequest_CompareCapReportedByTotalCommits(t *testing.T) {
	r := setupGitHubPullsTest(t, []client.Object{
		rolloutWithSource("team-a", "app-1", "https://github.com/octo/repo"),
	})

	pages := 0
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch req.URL.Path {
		case "/repos/octo/repo/pulls/5":
			fmt.Fprint(w, `{
				"number":5,"title":"Big PR","html_url":"https://github.com/octo/repo/pull/5",
				"state":"closed","merged_at":"2026-01-01T00:00:00Z","merge_commit_sha":"sha-p1-000",
				"base":{"ref":"main","repo":{"default_branch":"main"}},"user":{"login":"dave"}
			}`)
		case "/repos/octo/repo/compare/sha-p1-000...main":
			pages++
			// ⭐ TRUNCATION IS THE API'S OWN, NOT A PAGE COUNTER'S. `compare`
			// returns at most 250 commits in one response while `total_commits`
			// reports the true size of the range, so "this list is short" is a
			// fact GitHub states rather than one the handler infers by walking
			// until the pages run out.
			// Oldest first, like the real API: page 2 holds the newest 150.
			lo, hi := 0, 250
			if req.URL.Query().Get("page") == "2" {
				lo, hi = 250, 400
			}
			commits := make([]map[string]string, 0, 250)
			for i := lo; i < hi; i++ {
				commits = append(commits, map[string]string{"sha": fmt.Sprintf("sha-c-%03d", i)})
			}
			b, _ := json.Marshal(map[string]interface{}{
				"status": "ahead", "total_commits": 400, "commits": commits,
			})
			w.Write(b)
		case "/repos/octo/repo/commits/sha-p1-000/check-runs":
			fmt.Fprint(w, `{"total_count":0,"check_runs":[]}`)
		case "/repos/octo/repo/issues/5/timeline":
			fmt.Fprint(w, "[]")
		default:
			t.Fatalf("unexpected path %s", req.URL.Path)
		}
	}))
	defer ts.Close()
	defer githubapp.SetBaseURLForTest(ts.URL + "/")()

	w := doGitHubPullsRequest(r, "/api/github/pulls/octo/repo/5", "ghu_paginate_token")
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body: %s)", w.Code, w.Body.String())
	}
	var body map[string]interface{}
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	// 250 from the compare plus the merge commit union'd in front of them.
	ci, ok := body["containedIn"].([]interface{})
	if !ok || len(ci) != 301 {
		t.Fatalf("containedIn length = %v, want 301 (newest 300 + the merge sha)", len(ci))
	}
	// The NEWEST commits must survive the cap, the oldest must not.
	has := map[interface{}]bool{}
	for _, c := range ci {
		has[c] = true
	}
	if !has["sha-c-399"] || has["sha-c-000"] {
		t.Fatalf("cap kept the wrong end: newest present=%v oldest present=%v", has["sha-c-399"], has["sha-c-000"])
	}
	if body["containedInAll"] != true {
		t.Fatalf("containedInAll = %v, want true — total_commits (400) exceeded the returned page", body["containedInAll"])
	}
	// ⭐ AND IT COSTS ONE CALL, WHICH IS THE POINT. The walk this replaced paged
	// through `commits?since=` until the pages ran out — four requests for this
	// range. A compare answers the whole thing once, and says how much it left
	// out.
	if pages != 3 { // first page + the last two (newest) pages
		t.Fatalf("compare calls = %d, want 3", pages)
	}
}

func TestGitHubPullRequest_TokenRevokedClearsCookie(t *testing.T) {
	r := setupGitHubPullsTest(t, []client.Object{
		rolloutWithSource("team-a", "app-1", "https://github.com/octo/repo"),
	})

	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		fmt.Fprint(w, `{"message":"Bad credentials"}`)
	}))
	defer ts.Close()
	defer githubapp.SetBaseURLForTest(ts.URL + "/")()

	w := doGitHubPullsRequest(r, "/api/github/pulls/octo/repo/1", "ghu_revoked_token")
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401 (body: %s)", w.Code, w.Body.String())
	}
	if !contains(w.Body.String(), `"error":"github_not_connected"`) {
		t.Fatalf("body = %s, want error=github_not_connected", w.Body.String())
	}
	found := false
	for _, c := range w.Result().Cookies() {
		if c.Name == githubTokenCookie && c.MaxAge < 0 {
			found = true
		}
	}
	if !found {
		t.Fatalf("expected %s cookie to be cleared, got %v", githubTokenCookie, w.Result().Cookies())
	}
}

func TestGitHubPullRequest_DottedRepoNameNotTruncated(t *testing.T) {
	// Regression guard for the ParseRepoURL fix: a rollout sourced from a
	// dotted repo name must still be found by the cluster-scope check.
	r := setupGitHubPullsTest(t, []client.Object{
		rolloutWithSource("team-a", "app-1", "https://github.com/octo/foo.js"),
	})

	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if req.URL.Path != "/repos/octo/foo.js/pulls/3" {
			t.Fatalf("unexpected path %s (dotted repo name was mis-scoped)", req.URL.Path)
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"number":3,"title":"t","html_url":"https://github.com/octo/foo.js/pull/3","state":"open","user":{"login":"eve"}}`)
	}))
	defer ts.Close()
	defer githubapp.SetBaseURLForTest(ts.URL + "/")()

	w := doGitHubPullsRequest(r, "/api/github/pulls/octo/foo.js/3", "ghu_dotted_token")
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body: %s)", w.Code, w.Body.String())
	}
}

// TestGitHubPullRequest_DeletedBaseBranchDegrades is the live case from
// caffeinelabs/app#8864: a PR whose BASE is another PR's branch (stacked work,
// `base: gio/…`) which was deleted once the stack landed. The commit walk over
// that branch is a GitHub 404 forever, so this is not a transient blip — the
// page for a real, merged PR was permanently 502, and the frontend rendered
// that as "This pull request does not exist".
//
// The PR itself fetched fine, so everything except the containment range is
// known and must still be answered.
func TestGitHubPullRequest_DeletedBaseBranchDegrades(t *testing.T) {
	r := setupGitHubPullsTest(t, []client.Object{
		rolloutWithSource("team-a", "app-1", "https://github.com/octo/repo"),
	})

	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case req.URL.Path == "/repos/octo/repo/pulls/8864":
			fmt.Fprint(w, `{
				"number":8864,"title":"Stacked on a branch that is now gone",
				"html_url":"https://github.com/octo/repo/pull/8864",
				"state":"closed","merged_at":"2026-01-01T00:00:00Z","merge_commit_sha":"deadbeef01",
				"base":{"ref":"gio/stacked-branch","repo":{"default_branch":"main"}},"user":{"login":"gio"}
			}`)
		case req.URL.Path == "/repos/octo/repo/compare/deadbeef01...main":
			// ⭐ THE COMPARE IS WHAT FAILS NOW. The original defect was a DELETED
			// BASE BRANCH; containment no longer asks about the PR's base at all,
			// so that exact cause is gone — but any failure of this call must
			// still degrade rather than 502, which is what this asserts.
			w.WriteHeader(http.StatusNotFound)
			fmt.Fprint(w, `{"message":"Not Found"}`)
		case req.URL.Path == "/repos/octo/repo/commits/deadbeef01/check-runs":
			fmt.Fprint(w, `{"total_count":1,"check_runs":[{"status":"completed","conclusion":"success"}]}`)
		case strings.HasSuffix(req.URL.Path, "/timeline"):
			fmt.Fprint(w, "[]")
		default:
			t.Fatalf("unexpected path %s", req.URL.Path)
		}
	}))
	defer ts.Close()
	defer githubapp.SetBaseURLForTest(ts.URL + "/")()

	w := doGitHubPullsRequest(r, "/api/github/pulls/octo/repo/8864", "ghu_stacked_token")
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 — a missing commit range must not fail the whole PR (body: %s)", w.Code, w.Body.String())
	}
	var body map[string]interface{}
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	// Everything the PR fetch already knew is still answered.
	if body["state"] != "merged" {
		t.Fatalf("state = %v, want merged", body["state"])
	}
	if body["title"] != "Stacked on a branch that is now gone" {
		t.Fatalf("title = %v", body["title"])
	}
	if body["base"] != "gio/stacked-branch" {
		t.Fatalf("base = %v, want gio/stacked-branch", body["base"])
	}
	if body["containedInUnknown"] != true {
		t.Fatalf("containedInUnknown = %v, want true — the compare failed", body["containedInUnknown"])
	}
	// The merge commit is still union'd in — it is contained by definition.
	ci, ok := body["containedIn"].([]interface{})
	if !ok || len(ci) != 1 || ci[0] != "deadbeef01" {
		t.Fatalf("containedIn = %v, want just the merge sha", body["containedIn"])
	}
	// ⚠️ THE LOAD-BEARING ASSERTION. `containedInAll: true` is the frontend's
	// "this list is not a complete account, so absence from it proves nothing".
	// If this were false, every build would be confidently reported as NOT
	// carrying the change — unknown masquerading as a negative observation.
	if body["containedInAll"] != true {
		t.Fatalf("containedInAll = %v, want true (containment is unknown, not empty)", body["containedInAll"])
	}
	// The unrelated enrichment still works.
	checks, ok := body["checks"].(map[string]interface{})
	if !ok || checks["state"] != "success" {
		t.Fatalf("checks = %v, want success", body["checks"])
	}
}

// ⛔ THE TEST THAT USED TO LIVE HERE ASSERTED THE WORSE BEHAVIOUR, AND IS GONE.
// `TestGitHubPullRequest_StackedBaseMarksContainmentUnknown` pinned "a stacked
// PR's containment is unknown". That was true of the previous implementation
// and is no longer true of this one: containment is computed against the
// DEPLOY branch by ancestry, so a stacked PR whose stack has landed is fully
// knowable. `main_github_pulls_ancestry_test.go` covers the stacked case in
// both directions now — landed and not-yet-landed.

// An ordinary PR based on the default branch keeps containment authoritative.
func TestGitHubPullRequest_DefaultBaseKeepsContainmentKnown(t *testing.T) {
	r := setupGitHubPullsTest(t, []client.Object{
		rolloutWithSource("team-a", "app-1", "https://github.com/octo/repo"),
	})

	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case req.URL.Path == "/repos/octo/repo/pulls/42":
			fmt.Fprint(w, `{
				"number":42,"title":"Ordinary","html_url":"https://github.com/octo/repo/pull/42",
				"state":"closed","merged_at":"2026-01-01T00:00:00Z","merge_commit_sha":"deadbeef01",
				"base":{"ref":"main","repo":{"default_branch":"main"}},"user":{"login":"carol"}
			}`)
		case req.URL.Path == "/repos/octo/repo/compare/deadbeef01...main":
			fmt.Fprint(w, `{"status":"ahead","total_commits":1,"commits":[{"sha":"cafebabe02"}]}`)
		case req.URL.Path == "/repos/octo/repo/commits/deadbeef01/check-runs":
			fmt.Fprint(w, `{"total_count":0,"check_runs":[]}`)
		case strings.HasSuffix(req.URL.Path, "/timeline"):
			fmt.Fprint(w, "[]")
		default:
			t.Fatalf("unexpected path %s", req.URL.Path)
		}
	}))
	defer ts.Close()
	defer githubapp.SetBaseURLForTest(ts.URL + "/")()

	w := doGitHubPullsRequest(r, "/api/github/pulls/octo/repo/42", "ghu_ordinary")
	var body map[string]interface{}
	_ = json.Unmarshal(w.Body.Bytes(), &body)
	if body["containedInUnknown"] != false {
		t.Fatalf("containedInUnknown = %v, want false for a PR based on the default branch", body["containedInUnknown"])
	}
}
