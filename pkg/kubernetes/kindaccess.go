package kubernetes

import (
	"log"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/kuberik/rollout-dashboard/pkg/auth"
	"golang.org/x/sync/errgroup"
)

// Per-kind read access — the second half of the visibility boundary in
// context.go. CanListRolloutsInNamespace answers "may this user see rollouts
// in namespace N"; that is not the same as "may they read the Kustomizations,
// ReleaseSources, HealthChecks... the dashboard's service account fetched
// alongside". Every related object of kind K in namespace N that reaches a
// response for a signed-in request must also pass `<verb> K in N` as that user.
//
// Answers are SelfSubjectAccessReviews run as the user (the impersonating
// client, which needs no RBAC beyond impersonation), cached in the same map and
// for the same visibilityTTL as the rollout-visibility answers, keyed on
// (user + groups, namespace, group/resource, verb): one review per key per TTL.
//
// What a user may not read is omitted (an object dropped from a list, a field
// left null), never turned into a failed page. A review that errors is treated
// as "not allowed" for that kind only and logged, never cached. No identity on
// the request (sign-in off) allows everything, as for rollouts.

// KindRef names an API resource for an access review.
type KindRef struct {
	Kind     string // ChangeEvent.Kind spelling, for the event stream
	Group    string
	Resource string
}

const (
	groupKuberik      = "kuberik.com"
	groupFluxKustomiz = "kustomize.toolkit.fluxcd.io"
	groupFluxHelm     = "helm.toolkit.fluxcd.io"
	groupFluxSource   = "source.toolkit.fluxcd.io"
)

// The related kinds the dashboard reads through the service account.
var (
	KindKustomization     = KindRef{"Kustomization", groupFluxKustomiz, "kustomizations"}
	KindHelmRelease       = KindRef{"HelmRelease", groupFluxHelm, "helmreleases"}
	KindOCIRepository     = KindRef{"OCIRepository", groupFluxSource, "ocirepositories"}
	KindEnvironment       = KindRef{"Environment", "environments.kuberik.com", "environments"}
	KindRolloutGate       = KindRef{"RolloutGate", groupKuberik, "rolloutgates"}
	KindHealthCheck       = KindRef{"HealthCheck", groupKuberik, "healthchecks"}
	KindRolloutDependency = KindRef{"RolloutDependency", groupKuberik, "rolloutdependencies"}
	KindRolloutSchedule   = KindRef{"RolloutSchedule", groupKuberik, "rolloutschedules"}
	KindClusterSchedule   = KindRef{"ClusterRolloutSchedule", groupKuberik, "clusterrolloutschedules"}
	KindReleaseSource     = KindRef{"ReleaseSource", groupKuberik, "releasesources"}
	KindReleaseSlice      = KindRef{"ReleaseSlice", groupKuberik, "releaseslices"}
	KindRolloutTest       = KindRef{"RolloutTest", "rollout.kuberik.com", "rollouttests"}
	KindKruiseRollout     = KindRef{"KruiseRollout", "rollouts.kruise.io", "rollouts"}
	KindDeployment        = KindRef{"Deployment", "apps", "deployments"}
	KindReplicaSet        = KindRef{"ReplicaSet", "apps", "replicasets"}
	KindCoreEvent         = KindRef{"Event", "", "events"}
)

// eventKinds maps ChangeEvent.Kind to its resource. "Rollout" is absent: the
// event stream already gates it with the rollout-visibility check.
var eventKinds = func() map[string]KindRef {
	m := map[string]KindRef{}
	for _, k := range []KindRef{KindKustomization, KindHelmRelease, KindOCIRepository, KindEnvironment,
		KindRolloutGate, KindHealthCheck, KindRolloutDependency, KindRolloutSchedule, KindClusterSchedule,
		KindReleaseSource, KindOCIReleaseSource, KindHTTPReleaseSource, KindReleaseSlice, KindRolloutTest, KindKruiseRollout, KindDeployment, KindReplicaSet} {
		m[k.Kind] = k
	}
	return m
}()

// checkKindPermission is the real SelfSubjectAccessReview as the signed-in
// user; a package var so tests can fake it.
var checkKindPermission = func(c *gin.Context, k KindRef, verb, ns string) (bool, error) {
	wc, err := GetWriteClient(c)
	if err != nil {
		return false, err
	}
	return wc.CheckPermission(c.Request.Context(), k.Group, k.Resource, verb, ns, "")
}

func kindCacheKey(id *auth.Identity, ns string, k KindRef, verb string) string {
	return visibilityCacheKey(id, ns) + "|" + k.Group + "/" + k.Resource + "|" + verb
}

// CanReadKind reports whether the caller behind c may `verb` (list, get) kind k
// in namespace ns. Cached per (identity, ns, kind, verb) for visibilityTTL.
func CanReadKind(c *gin.Context, k KindRef, verb, ns string) (bool, error) {
	id := auth.GetIdentityFromContext(c)
	if id == nil {
		return true, nil
	}
	key := kindCacheKey(id, ns, k, verb)
	visibilityMu.Lock()
	if e, ok := visibilityCache[key]; ok && time.Now().Before(e.expires) {
		visibilityMu.Unlock()
		return e.allowed, nil
	}
	visibilityMu.Unlock()

	allowed, err := checkKindPermission(c, k, verb, ns)
	if err != nil {
		return false, err
	}
	visibilityMu.Lock()
	visibilityCache[key] = visibilityEntry{allowed: allowed, expires: time.Now().Add(visibilityTTL)}
	visibilityMu.Unlock()
	return allowed, nil
}

// canReadKindOrHide is CanReadKind with an error read as "hidden", logged.
func canReadKindOrHide(c *gin.Context, k KindRef, verb, ns string) bool {
	ok, err := CanReadKind(c, k, verb, ns)
	if err != nil {
		log.Printf("Error checking %s %s access in %q (hiding it): %v", verb, k.Resource, ns, err)
		return false
	}
	return ok
}

// ReadableKinds answers, concurrently, which of kinds the caller may `verb` in
// ns. Every kind is present in the result.
func ReadableKinds(c *gin.Context, verb, ns string, kinds ...KindRef) map[KindRef]bool {
	out := make(map[KindRef]bool, len(kinds))
	if auth.GetIdentityFromContext(c) == nil {
		for _, k := range kinds {
			out[k] = true
		}
		return out
	}
	var mu sync.Mutex
	var wg sync.WaitGroup
	for _, k := range kinds {
		k := k
		wg.Add(1)
		go func() {
			defer wg.Done()
			ok := canReadKindOrHide(c, k, verb, ns)
			mu.Lock()
			out[k] = ok
			mu.Unlock()
		}()
	}
	wg.Wait()
	return out
}

// FilterListByKind drops the items of kind k in namespaces the caller may not
// list k in. A no-op without an identity. Checks run concurrently, one per
// distinct namespace.
func FilterListByKind[T any](c *gin.Context, k KindRef, items []T, namespaceOf func(T) string) []T {
	if auth.GetIdentityFromContext(c) == nil || len(items) == 0 {
		return items
	}
	seen := map[string]struct{}{}
	var nss []string
	for _, it := range items {
		ns := namespaceOf(it)
		if _, dup := seen[ns]; !dup {
			seen[ns] = struct{}{}
			nss = append(nss, ns)
		}
	}
	allowed := make(map[string]bool, len(nss))
	var mu sync.Mutex
	g := errgroup.Group{}
	for _, ns := range nss {
		ns := ns
		g.Go(func() error {
			ok := canReadKindOrHide(c, k, "list", ns)
			mu.Lock()
			allowed[ns] = ok
			mu.Unlock()
			return nil
		})
	}
	_ = g.Wait()
	return FilterByNamespace(items, namespaceOf, allowed)
}

// filterEventsByKind drops events of kinds the caller may not list in the
// event's namespace (Rollout events are gated by FilterEventsByVisibility).
// Derived workload payloads ride on Deployment/ReplicaSet events, so those are
// dropped with the event.
func filterEventsByKind(c *gin.Context, events []ChangeEvent) []ChangeEvent {
	if auth.GetIdentityFromContext(c) == nil {
		return events
	}
	out := make([]ChangeEvent, 0, len(events))
	for _, ev := range events {
		if k, ok := eventKinds[ev.Kind]; ok && !canReadKindOrHide(c, k, "list", ev.Namespace) {
			continue
		}
		out = append(out, ev)
	}
	return out
}

// SetKindPermissionCheckForTest replaces the per-kind review for a test and
// clears the shared cache on both ends. Returns a restore func.
func SetKindPermissionCheckForTest(fn func(c *gin.Context, k KindRef, verb, ns string) (bool, error)) func() {
	prev := checkKindPermission
	clear := func() {
		visibilityMu.Lock()
		visibilityCache = map[string]visibilityEntry{}
		visibilityMu.Unlock()
	}
	checkKindPermission = fn
	clear()
	return func() { checkKindPermission = prev; clear() }
}
