package main

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/go-github/v88/github"
	"github.com/kuberik/rollout-dashboard/pkg/githubapp"
)

// READY TO MERGE: the instant the author handed a pull request over to be
// merged, the start of the Time to prod card's "Ready → prod" (owner
// decision 2026-12-16). Derived from GitHub's issue timeline
// (GET /repos/{o}/{r}/issues/{n}/timeline), in this order:
//
//  1. merge_queue / auto_merge: the LATEST added_to_merge_queue, or
//     auto_merge_enabled / auto_squash_enabled / auto_rebase_enabled, at or
//     before the merge. The author said "merge this when it is green".
//  2. approval: with neither, the later of the last approving review
//     (reviewed, state approved, its submitted_at) and the last commit
//     (committed, its committer date) at or before the merge: the moment
//     the PR was both approved and final.
//  3. none: no approval at all (a self-merge, an admin merge): ready is the
//     merge itself, so the card draws no Merge stage.
//
// Once a PR is merged its timeline before the merge never changes, so the
// answer is cached for good (readyCache), keyed by the PR alone. That is safe
// to share between viewers only because the caller has already read the PR
// with the viewer's own token (handleGitHubPullRequest's pulls/{n} Get): a
// viewer who cannot see the PR never reaches this.

const (
	readySourceMergeQueue = "merge_queue"
	readySourceAutoMerge  = "auto_merge"
	readySourceApproval   = "approval"
)

// prReadiness is a merged PR's ready instant. Source is "" when the PR had
// no approval and no enqueue: ReadyAt is then the merge itself.
type prReadiness struct {
	ReadyAt time.Time
	Source  string
}

// maxTimelinePages bounds the walk (100 events a page): a PR with more than
// 1,000 timeline events is not worth more calls; what was read still answers.
const maxTimelinePages = 10

// readyCacheMax bounds the cache; one entry is a few dozen bytes, so this is
// well under a megabyte. Past it the cache starts over (a merged PR's answer
// is recomputed once on its next read, never wrong).
const readyCacheMax = 20000

var (
	readyCacheMu sync.Mutex
	readyCache   = map[string]prReadiness{}
)

func readyCacheKey(owner, repo string, number int) string {
	return fmt.Sprintf("%s#%d", githubapp.NormalizedRepoKey(owner, repo), number)
}

// resetReadyCacheForTest empties the cache (tests share the process).
func resetReadyCacheForTest() {
	readyCacheMu.Lock()
	readyCache = map[string]prReadiness{}
	readyCacheMu.Unlock()
}

// readinessFromTimeline is the derivation, separate from the fetch so it is
// tested on its own. Events after mergedAt are ignored (a PR can be reviewed
// after it merged).
func readinessFromTimeline(events []*github.Timeline, mergedAt time.Time) prReadiness {
	var enqueue, approved, committed time.Time
	enqueueSource := ""
	atOrBefore := func(t time.Time) bool { return !t.IsZero() && !t.After(mergedAt) }
	for _, e := range events {
		if e == nil {
			continue
		}
		switch e.GetEvent() {
		case "added_to_merge_queue", "auto_merge_enabled", "auto_squash_enabled", "auto_rebase_enabled":
			t := e.GetCreatedAt().Time
			if atOrBefore(t) && !t.Before(enqueue) {
				enqueue = t
				if e.GetEvent() == "added_to_merge_queue" {
					enqueueSource = readySourceMergeQueue
				} else {
					enqueueSource = readySourceAutoMerge
				}
			}
		case "reviewed":
			if !strings.EqualFold(e.GetState(), "approved") {
				continue
			}
			t := e.GetSubmittedAt().Time
			if atOrBefore(t) && t.After(approved) {
				approved = t
			}
		case "committed":
			var t time.Time
			if e.Committer != nil && e.Committer.Date != nil {
				t = e.Committer.Date.Time
			} else if e.Author != nil && e.Author.Date != nil {
				t = e.Author.Date.Time
			}
			if atOrBefore(t) && t.After(committed) {
				committed = t
			}
		}
	}
	if !enqueue.IsZero() {
		return prReadiness{ReadyAt: enqueue, Source: enqueueSource}
	}
	if !approved.IsZero() {
		ready := approved
		if committed.After(ready) {
			ready = committed
		}
		return prReadiness{ReadyAt: ready, Source: readySourceApproval}
	}
	return prReadiness{ReadyAt: mergedAt}
}

// prReadyAt answers a merged PR's readiness from the cache, or reads the
// timeline once and caches it. An error is never cached: the caller leaves
// readyAt out and the next read asks again.
func prReadyAt(ctx context.Context, gh *github.Client, owner, repo string, number int, mergedAt time.Time) (prReadiness, error) {
	key := readyCacheKey(owner, repo, number)
	readyCacheMu.Lock()
	if r, ok := readyCache[key]; ok {
		readyCacheMu.Unlock()
		return r, nil
	}
	readyCacheMu.Unlock()

	var events []*github.Timeline
	opts := &github.ListOptions{PerPage: 100}
	for page := 0; page < maxTimelinePages; page++ {
		batch, resp, err := gh.Issues.ListIssueTimeline(ctx, owner, repo, number, opts)
		if err != nil {
			return prReadiness{}, err
		}
		events = append(events, batch...)
		if resp == nil || resp.NextPage == 0 {
			break
		}
		opts.Page = resp.NextPage
	}
	r := readinessFromTimeline(events, mergedAt)

	readyCacheMu.Lock()
	if len(readyCache) >= readyCacheMax {
		readyCache = map[string]prReadiness{}
	}
	readyCache[key] = r
	readyCacheMu.Unlock()
	return r, nil
}
