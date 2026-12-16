package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/go-github/v88/github"
	"github.com/kuberik/rollout-dashboard/pkg/githubapp"
	"sigs.k8s.io/controller-runtime/pkg/client"
)

var readyMerged = time.Date(2026, 12, 16, 12, 0, 0, 0, time.UTC)

func at(min int) time.Time { return readyMerged.Add(time.Duration(min) * time.Minute) }

func ev(event string, created time.Time) *github.Timeline {
	return &github.Timeline{Event: github.Ptr(event), CreatedAt: &github.Timestamp{Time: created}}
}

func review(state string, submitted time.Time) *github.Timeline {
	return &github.Timeline{Event: github.Ptr("reviewed"), State: github.Ptr(state), SubmittedAt: &github.Timestamp{Time: submitted}}
}

func commit(date time.Time) *github.Timeline {
	return &github.Timeline{Event: github.Ptr("committed"), Committer: &github.CommitAuthor{Date: &github.Timestamp{Time: date}}}
}

func TestReadiness_MergeQueueWinsOverApproval(t *testing.T) {
	r := readinessFromTimeline([]*github.Timeline{
		commit(at(-300)), review("approved", at(-200)),
		ev("added_to_merge_queue", at(-90)), ev("removed_from_merge_queue", at(-60)),
		ev("added_to_merge_queue", at(-40)),
	}, readyMerged)
	if r.Source != readySourceMergeQueue || !r.ReadyAt.Equal(at(-40)) {
		t.Fatalf("got %v %s, want the LATEST enqueue (-40m) from merge_queue", r.ReadyAt, r.Source)
	}
}

func TestReadiness_AutoMergeKinds(t *testing.T) {
	for _, kind := range []string{"auto_merge_enabled", "auto_squash_enabled", "auto_rebase_enabled"} {
		r := readinessFromTimeline([]*github.Timeline{review("approved", at(-200)), ev(kind, at(-30))}, readyMerged)
		if r.Source != readySourceAutoMerge || !r.ReadyAt.Equal(at(-30)) {
			t.Fatalf("%s: got %v %s, want -30m auto_merge", kind, r.ReadyAt, r.Source)
		}
	}
}

func TestReadiness_ApprovalThenLaterCommit(t *testing.T) {
	// approved, then a fixup pushed: ready when the PR was both approved and final
	r := readinessFromTimeline([]*github.Timeline{
		commit(at(-500)), review("approved", at(-120)), commit(at(-45)), review("commented", at(-10)),
	}, readyMerged)
	if r.Source != readySourceApproval || !r.ReadyAt.Equal(at(-45)) {
		t.Fatalf("got %v %s, want the last commit (-45m) from approval", r.ReadyAt, r.Source)
	}
}

func TestReadiness_ApprovalAfterLastCommit(t *testing.T) {
	r := readinessFromTimeline([]*github.Timeline{
		commit(at(-500)), review("changes_requested", at(-300)), commit(at(-200)), review("APPROVED", at(-70)), review("dismissed", at(-20)),
	}, readyMerged)
	if r.Source != readySourceApproval || !r.ReadyAt.Equal(at(-70)) {
		t.Fatalf("got %v %s, want the approval (-70m)", r.ReadyAt, r.Source)
	}
}

func TestReadiness_NoApprovalIsTheMerge(t *testing.T) {
	r := readinessFromTimeline([]*github.Timeline{commit(at(-500)), review("commented", at(-100))}, readyMerged)
	if r.Source != "" || !r.ReadyAt.Equal(readyMerged) {
		t.Fatalf("got %v %q, want the merge itself with no source", r.ReadyAt, r.Source)
	}
}

func TestReadiness_EventsAfterTheMergeIgnored(t *testing.T) {
	r := readinessFromTimeline([]*github.Timeline{
		review("approved", at(-100)), ev("added_to_merge_queue", at(5)), review("approved", at(30)), commit(at(40)),
	}, readyMerged)
	if r.Source != readySourceApproval || !r.ReadyAt.Equal(at(-100)) {
		t.Fatalf("got %v %s, want the pre-merge approval only", r.ReadyAt, r.Source)
	}
}

// TestGitHubPullRequest_ReadyAtFromTimelineCached: the merged PR's payload
// carries readyAt/readySource, and a second read never asks the timeline again.
func TestGitHubPullRequest_ReadyAtFromTimelineCached(t *testing.T) {
	resetReadyCacheForTest()
	t.Cleanup(resetReadyCacheForTest)
	r := setupGitHubPullsTest(t, []client.Object{
		rolloutWithSource("team-a", "app-1", "https://github.com/octo/ready"),
	})
	var timelineCalls atomic.Int32
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case req.URL.Path == "/repos/octo/ready/pulls/7":
			fmt.Fprint(w, `{"number":7,"title":"Queue me","html_url":"https://github.com/octo/ready/pull/7",
				"state":"closed","merged_at":"2026-12-16T12:00:00Z","merge_commit_sha":"feed01",
				"base":{"ref":"main","repo":{"default_branch":"main"}},"user":{"login":"dana"}}`)
		case req.URL.Path == "/repos/octo/ready/issues/7/timeline":
			timelineCalls.Add(1)
			fmt.Fprint(w, `[
				{"event":"committed","sha":"a1","committer":{"date":"2026-12-16T09:00:00Z"}},
				{"event":"reviewed","state":"approved","submitted_at":"2026-12-16T10:00:00Z"},
				{"event":"added_to_merge_queue","created_at":"2026-12-16T11:20:00Z"},
				{"event":"merged","created_at":"2026-12-16T12:00:00Z"}
			]`)
		case strings.HasPrefix(req.URL.Path, "/repos/octo/ready/compare/"):
			fmt.Fprint(w, `{"status":"identical","total_commits":0,"commits":[]}`)
		case strings.HasSuffix(req.URL.Path, "/check-runs"):
			fmt.Fprint(w, `{"total_count":0,"check_runs":[]}`)
		default:
			t.Fatalf("unexpected path %s", req.URL.Path)
		}
	}))
	defer ts.Close()
	defer githubapp.SetBaseURLForTest(ts.URL + "/")()

	for i := 0; i < 2; i++ {
		w := doGitHubPullsRequest(r, "/api/github/pulls/octo/ready/7", "ghu_ready_token")
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d (body: %s)", w.Code, w.Body.String())
		}
		var body map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		if body["readyAt"] != "2026-12-16T11:20:00Z" || body["readySource"] != "merge_queue" {
			t.Fatalf("readyAt=%v readySource=%v, want 11:20 merge_queue", body["readyAt"], body["readySource"])
		}
	}
	if n := timelineCalls.Load(); n != 1 {
		t.Fatalf("timeline asked %d times, want once (merged PRs are cached for good)", n)
	}
}

// TestGitHubPullRequest_ReadyAtTimelineErrorDegrades: a timeline GitHub will
// not answer leaves readyAt null, the PR still answers 200, nothing cached.
func TestGitHubPullRequest_ReadyAtTimelineErrorDegrades(t *testing.T) {
	resetReadyCacheForTest()
	t.Cleanup(resetReadyCacheForTest)
	r := setupGitHubPullsTest(t, []client.Object{
		rolloutWithSource("team-a", "app-1", "https://github.com/octo/ready"),
	})
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case req.URL.Path == "/repos/octo/ready/pulls/8":
			fmt.Fprint(w, `{"number":8,"title":"x","state":"closed","merged_at":"2026-12-16T12:00:00Z","merge_commit_sha":"feed02",
				"base":{"ref":"main","repo":{"default_branch":"main"}},"user":{"login":"dana"}}`)
		case req.URL.Path == "/repos/octo/ready/issues/8/timeline":
			w.WriteHeader(http.StatusInternalServerError)
			fmt.Fprint(w, `{"message":"boom"}`)
		case strings.HasPrefix(req.URL.Path, "/repos/octo/ready/compare/"):
			fmt.Fprint(w, `{"status":"identical","total_commits":0,"commits":[]}`)
		case strings.HasSuffix(req.URL.Path, "/check-runs"):
			fmt.Fprint(w, `{"total_count":0,"check_runs":[]}`)
		default:
			t.Fatalf("unexpected path %s", req.URL.Path)
		}
	}))
	defer ts.Close()
	defer githubapp.SetBaseURLForTest(ts.URL + "/")()

	w := doGitHubPullsRequest(r, "/api/github/pulls/octo/ready/8", "ghu_ready_token")
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d (body: %s)", w.Code, w.Body.String())
	}
	if !strings.Contains(w.Body.String(), `"readyAt":null`) {
		t.Fatalf("body = %s, want readyAt null", w.Body.String())
	}
	readyCacheMu.Lock()
	n := len(readyCache)
	readyCacheMu.Unlock()
	if n != 0 {
		t.Fatalf("an error was cached")
	}
}
