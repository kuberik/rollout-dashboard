package kubernetes

import (
	"context"
	"fmt"
	releasev1alpha1 "github.com/kuberik/rollout-dashboard/pkg/apis/release/v1alpha1"
	"log"
	"sync/atomic"
	"time"

	kustomizev1 "github.com/fluxcd/kustomize-controller/api/v1"
	sourcev1 "github.com/fluxcd/source-controller/api/v1"
	envv1alpha1 "github.com/kuberik/environment-controller/api/v1alpha1"
	openkruisev1alpha1 "github.com/kuberik/openkruise-controller/api/v1alpha1"
	rolloutv1alpha1 "github.com/kuberik/rollout-controller/api/v1alpha1"
	kruiserolloutv1beta1 "github.com/openkruise/kruise-rollout-api/rollouts/v1beta1"
	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	apiequality "k8s.io/apimachinery/pkg/api/equality"
	"k8s.io/apimachinery/pkg/api/meta"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/apimachinery/pkg/runtime"
	toolscache "k8s.io/client-go/tools/cache"
	"sigs.k8s.io/controller-runtime/pkg/client/apiutil"

	"k8s.io/client-go/kubernetes"
	"sigs.k8s.io/controller-runtime/pkg/cache"
	"sigs.k8s.io/controller-runtime/pkg/client"
)

// Informer cache for reads — hub-local resources only.
//
// PERF-2026-09-04 §C.1: every LIST/GET this dashboard's handlers issue for the
// types below used to be a live apiserver round trip on every request (§B.2:
// +5 apiserver LISTs for 5 identical /api/rollouts calls). This file wires an
// informer cache behind the shared read client (GetReadClient in context.go)
// so repeat reads between watch events are in-memory.
//
// Deliberately hub-local only. rollout-dashboard's multi-cluster fan-out
// (main_fanout.go) reaches spokes over plain HTTP to each spoke's own
// /api/rollouts — never a second controller-runtime client watching a remote
// apiserver directly. Extending this cache to a spoke would mean this process
// opening an inbound watch against a cluster it doesn't own, which is exactly
// the shape this product's pull-based design forbids. A spoke dashboard gets
// its own cache for its own hub-local reads, the same way this file gives one
// to whichever single cluster this process is deployed into.
//
// cachedByObject lists the exact resource types the dashboard's read handlers
// fetch (cross-checked against pkg/kubernetes/client.go's Get*/List methods
// and every handler in main.go): Rollout, RolloutDependency, RolloutGate,
// RolloutSchedule, ClusterRolloutSchedule, HealthCheck (all kuberik.com),
// RolloutTest (openkruise-controller), Environment (environment-controller),
// KruiseRollout (rollouts.kruise.io), Kustomization and OCIRepository (Flux),
// plus apps/v1 Deployment and ReplicaSet (CHILDREN-2026-09-04: the
// /namespaces/:namespace/deployments/:name/children and
// /kustomizations/:namespace/:name/managed-resources read paths — see
// client.go's GetDeployment/GetReplicaSetsBySelector and
// listInventoryGroup/listInventoryGroupCached). Both are cluster-wide, same
// as every other entry here — this dashboard has no per-namespace cache
// scoping today.
//
// ReleaseSource and ReleaseSlice (release-controller's catalogue) are cached
// too but live in optionalCachedObjects(), not here: see its doc comment.
//
// Deliberately NOT Pod: cluster-wide Pods are heavy (every namespace, every
// replica, every restart) and nothing else in this cache needs them — the
// children/managed-resources handlers keep doing a namespaced, selector-
// scoped live LIST for Pods, same as before this change. One consequence:
// a pod restart that doesn't change its ReplicaSet's status counters
// (readyReplicas/availableReplicas/replicas) produces no event on the
// stream — the frontend's existing polling safety net, not this push path,
// is what eventually shows it.
//
// Arbitrary/unstructured reads (GetKustomizationManagedResources' per-item
// GET fallback, which covers whatever GVKs happen to be in a Kustomization's
// inventory beyond Deployment/ReplicaSet) are intentionally NOT cached here —
// client.CacheOptions.Unstructured defaults to false, so those stay live
// lookups, unchanged from before.
func cachedByObject() map[client.Object]cache.ByObject {
	return map[client.Object]cache.ByObject{
		&rolloutv1alpha1.Rollout{}:                {},
		&rolloutv1alpha1.RolloutDependency{}:      {},
		&rolloutv1alpha1.RolloutGate{}:            {},
		&rolloutv1alpha1.RolloutSchedule{}:        {},
		&rolloutv1alpha1.ClusterRolloutSchedule{}: {},
		&rolloutv1alpha1.HealthCheck{}:            {},
		&envv1alpha1.Environment{}:                {},
		&kustomizev1.Kustomization{}:              {},
		&sourcev1.OCIRepository{}:                 {},
		&appsv1.Deployment{}:                      {},
		&appsv1.ReplicaSet{}:                      {},
	}
}

// optionalCachedObjects are informer-cached kinds whose CRDs may be absent
// (release-controller's catalogue; OpenKruise's Rollout and the
// openkruise-controller's RolloutTest, which only exist with that
// integration). They MUST stay out of cachedByObject():
// cache.New resolves every ByObject type through the RESTMapper up front
// (IsObjectNamespaced) and fails for the whole cache when one has no mapping,
// which would take every other kind and the SSE stream down on any cluster
// without release-controller. They are registered by
// registerOptionalInformers once the mapper resolves them, and retried in the
// background until then. A read of one before that returns the cache's own
// no-match error, which handlers treat as "CRD not installed" (null).
func optionalCachedObjects() []client.Object {
	return []client.Object{
		// One informer per release source kind, unstructured: consumers read the
		// source contract (status fields) and never import a kind's types.
		NewSourceObject(SourceKindOCI),
		NewSourceObject(SourceKindHTTP),
		NewSourceObject(SourceKindDeprecated),
		&releasev1alpha1.ReleaseSlice{},
		&kruiserolloutv1beta1.Rollout{},
		&openkruisev1alpha1.RolloutTest{},
	}
}

// optionalRetryInterval is how often unresolved optional kinds are retried.
var optionalRetryInterval = 30 * time.Second

// retryOptionalInformers polls discovery every interval until every pending
// kind resolves and has its informer, so a CRD installed after startup starts
// streaming without a restart. Until then reads of the kind return the
// cache's no-match error, which the handlers answer as an empty catalogue.
func retryOptionalInformers(ctx context.Context, interval time.Duration, g informerGetter, mapper meta.RESTMapper, scheme *runtime.Scheme, pending []client.Object, attach func(kind string, inf cache.Informer)) {
	t := time.NewTicker(interval)
	defer t.Stop()
	for len(pending) > 0 {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
		meta.MaybeResetRESTMapper(mapper)
		pending = registerOptionalInformers(ctx, g, mapper, scheme, pending, attach)
	}
}

// informerGetter is the slice of cache.Cache registerOptionalInformers needs.
type informerGetter interface {
	GetInformer(ctx context.Context, obj client.Object, opts ...cache.InformerGetOption) (cache.Informer, error)
}

// registerOptionalInformers starts an informer for each object in pending
// whose kind the mapper resolves, calls attach with it, and returns the
// objects that are still unresolved.
func registerOptionalInformers(ctx context.Context, g informerGetter, mapper meta.RESTMapper, scheme *runtime.Scheme, pending []client.Object, attach func(kind string, inf cache.Informer)) []client.Object {
	var still []client.Object
	for _, obj := range pending {
		gvk, err := apiutil.GVKForObject(obj, scheme)
		if err != nil {
			log.Printf("[read-cache] optional kind %T not in scheme: %v", obj, err)
			continue
		}
		if _, err := mapper.RESTMapping(gvk.GroupKind(), gvk.Version); err != nil {
			still = append(still, obj)
			continue
		}
		inf, err := g.GetInformer(ctx, obj)
		if err != nil {
			log.Printf("[read-cache] failed to start informer for optional kind %s: %v", gvk.Kind, err)
			still = append(still, obj)
			continue
		}
		attach(kindOf(obj), inf)
		log.Printf("[read-cache] optional kind %s registered", gvk.Kind)
	}
	return still
}

// kindOf names the object type for ChangeEvent.Kind. A plain type switch over
// the same set cachedByObject() lists — kept in sync with it by inspection,
// same as the doc comment above cachedByObject already promises to be kept in
// sync with the handlers in main.go.
func kindOf(obj client.Object) string {
	switch o := obj.(type) {
	case *rolloutv1alpha1.Rollout:
		return "Rollout"
	case *rolloutv1alpha1.RolloutDependency:
		return "RolloutDependency"
	case *rolloutv1alpha1.RolloutGate:
		return "RolloutGate"
	case *rolloutv1alpha1.RolloutSchedule:
		return "RolloutSchedule"
	case *rolloutv1alpha1.ClusterRolloutSchedule:
		return "ClusterRolloutSchedule"
	case *rolloutv1alpha1.HealthCheck:
		return "HealthCheck"
	case *unstructured.Unstructured:
		return o.GetKind()
	case *releasev1alpha1.ReleaseSlice:
		return "ReleaseSlice"
	case *openkruisev1alpha1.RolloutTest:
		return "RolloutTest"
	case *envv1alpha1.Environment:
		return "Environment"
	case *kruiserolloutv1beta1.Rollout:
		return "KruiseRollout"
	case *kustomizev1.Kustomization:
		return "Kustomization"
	case *sourcev1.OCIRepository:
		return "OCIRepository"
	case *appsv1.Deployment:
		return "Deployment"
	case *appsv1.ReplicaSet:
		return "ReplicaSet"
	default:
		return fmt.Sprintf("%T", obj)
	}
}

// publishChange converts one raw informer callback value into a ChangeEvent
// and publishes it to hub. obj is normally the typed object itself
// (client.Object); a delete callback firing after a watch resync/relist can
// instead hand back a toolscache.DeletedFinalStateUnknown wrapping the last
// known object, which is unwrapped here so deletes still carry a real
// name/namespace instead of being silently dropped.
//
// For a ReplicaSet, also reads its owner Deployment's name off co's own
// OwnerReferences right here — DERIVED-2026-09-04 — rather than leaving
// eventhub.go's derived-data step to re-Get the ReplicaSet later. That later
// Get would fail for a delete event (the object is gone from the cache by
// the time flush() runs), so capturing it now, while co is still the actual
// (possibly since-deleted) object the informer handed us, is what lets a
// ReplicaSet delete event still carry derived.ownerDeployment. Reading
// OwnerReferences is a pure in-memory field access — no informer/apiserver
// cost — so doing it unconditionally here, even for kinds that never end up
// wanting it, is free.
func publishChange(hub *EventHub, changeType, kind string, obj interface{}) {
	if d, ok := obj.(toolscache.DeletedFinalStateUnknown); ok {
		obj = d.Obj
	}
	co, ok := obj.(client.Object)
	if !ok || co == nil {
		return
	}
	ev := ChangeEvent{
		Type:            changeType,
		Kind:            kind,
		Namespace:       co.GetNamespace(),
		Name:            co.GetName(),
		ResourceVersion: co.GetResourceVersion(),
		Ts:              time.Now().UnixMilli(),
	}
	if kind == "ReplicaSet" {
		for _, owner := range co.GetOwnerReferences() {
			if owner.Kind == "Deployment" {
				ev.ownerDeployment = owner.Name
				break
			}
		}
	}
	hub.Publish(ev)
}

// shouldPublishUpdate gates an informer UpdateFunc callback before it
// reaches publishChange. Every kind not special-cased below returns true
// unconditionally — unchanged behavior, every update is published.
//
// ReplicaSet is special-cased because its controller rewrites
// status.observedGeneration and other bookkeeping fields on nearly every
// reconcile even when nothing a viewer cares about changed, which would
// otherwise flood the 250ms-coalesced event stream (EventHub.window) with
// updates that just cause an identical refetch. Comparing the fields the
// children/managed-resources responses actually surface — replica counts and
// the pod-template-hash label that changes when a new revision's ReplicaSet
// takes over — keeps every update that could change what a client sees,
// while dropping the pure-bookkeeping churn in between.
func shouldPublishUpdate(kind string, oldObj, newObj interface{}) bool {
	switch kind {
	case "ReplicaSet":
		return replicaSetMeaningfullyChanged(oldObj, newObj)
	case SourceKindOCI, SourceKindHTTP, SourceKindDeprecated:
		return releaseSourceMeaningfullyChanged(oldObj, newObj)
	default:
		return true
	}
}

// releaseSourceMeaningfullyChanged ignores updates where only
// status.lastSyncTime (bumped every sync interval), resourceVersion or
// managedFields changed: those would otherwise stream a no-op event per
// source per minute. Non-unstructured values publish (safe default).
func releaseSourceMeaningfullyChanged(oldObj, newObj interface{}) bool {
	o, ok := oldObj.(*unstructured.Unstructured)
	if !ok {
		return true
	}
	n, ok := newObj.(*unstructured.Unstructured)
	if !ok {
		return true
	}
	strip := func(u *unstructured.Unstructured) map[string]interface{} {
		u = u.DeepCopy()
		unstructured.RemoveNestedField(u.Object, "status", "lastSyncTime")
		unstructured.RemoveNestedField(u.Object, "metadata", "resourceVersion")
		unstructured.RemoveNestedField(u.Object, "metadata", "managedFields")
		return u.Object
	}
	return !apiequality.Semantic.DeepEqual(strip(o), strip(n))
}

const podTemplateHashLabel = "pod-template-hash"

// replicaSetMeaningfullyChanged reports whether newObj differs from oldObj in
// any field this dashboard's read paths (client.go's GetReplicaSetsBySelector
// / GetKustomizationManagedResources) actually expose to a client: replica
// counts (desired, current, ready, available) and the pod-template-hash
// label identifying which revision this ReplicaSet is for. Returns true
// (i.e. "publish it") whenever either object isn't a *appsv1.ReplicaSet —
// the safe default is to over-publish, never to silently drop a real change.
func replicaSetMeaningfullyChanged(oldObj, newObj interface{}) bool {
	oldRS, ok := oldObj.(*appsv1.ReplicaSet)
	if !ok {
		return true
	}
	newRS, ok := newObj.(*appsv1.ReplicaSet)
	if !ok {
		return true
	}

	if oldRS.Status.Replicas != newRS.Status.Replicas ||
		oldRS.Status.ReadyReplicas != newRS.Status.ReadyReplicas ||
		oldRS.Status.AvailableReplicas != newRS.Status.AvailableReplicas {
		return true
	}
	if !int32PtrEqual(oldRS.Spec.Replicas, newRS.Spec.Replicas) {
		return true
	}
	if oldRS.Labels[podTemplateHashLabel] != newRS.Labels[podTemplateHashLabel] {
		return true
	}
	return false
}

func int32PtrEqual(a, b *int32) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

func attachChangeHandlers(kind string, informer cache.Informer) {
	if _, err := informer.AddEventHandler(toolscache.ResourceEventHandlerFuncs{
		AddFunc: func(o interface{}) { publishChange(Hub, "add", kind, o) },
		UpdateFunc: func(oldObj, newObj interface{}) {
			if !shouldPublishUpdate(kind, oldObj, newObj) {
				return
			}
			publishChange(Hub, "update", kind, newObj)
		},
		DeleteFunc: func(o interface{}) { publishChange(Hub, "delete", kind, o) },
	}); err != nil {
		log.Printf("[read-cache] failed to register change-stream handler for %s: %v", kind, err)
	}
}

// ErrCacheWarming is returned by GetReadClient while InitReadCache's initial
// sync is still in flight. Handler code (main_helper.go's getK8sReadClient)
// turns this into a 503 instead of blocking the request on the sync —
// warm-up for a fresh pod is bounded (InitReadCache's syncTimeout) and ought
// to be visible as a clean, fast outage response, not request latency.
var ErrCacheWarming = fmt.Errorf("kubernetes read cache is still warming up")

var (
	readCacheClient *Client
	readCacheReady  atomic.Bool
)

// SetReadClientForTest overrides GetReadClient's result for the duration of a
// test, bypassing InitReadCache (and therefore any real apiserver/kubeconfig)
// entirely. Returns a restore func that puts back whatever GetReadClient
// would have returned before the override — call it via `defer`.
//
// Exists for handler-level tests (main_list_order_test.go) that need
// getK8sReadClient (main_helper.go) to hand back a client backed by a fake
// controller-runtime client loaded with fixture objects, so the test
// exercises the real production handler in main.go rather than a
// reimplementation of it.
func SetReadClientForTest(c *Client) func() {
	prevClient, prevReady := readCacheClient, readCacheReady.Load()
	readCacheClient = c
	readCacheReady.Store(true)
	return func() {
		readCacheClient = prevClient
		readCacheReady.Store(prevReady)
	}
}

// InitReadCache builds the informer cache and its cache-backed read client,
// starts the cache, eagerly registers an informer for every type in
// cachedByObject (GetInformer — without this, informers are created lazily on
// first Get/List, which would defeat "wait for sync at startup"), and blocks
// this goroutine (not the caller — call this via `go InitReadCache(...)`)
// until WaitForCacheSync returns or syncTimeout elapses, whichever is first.
//
// A single informer that never syncs (e.g. a CRD not installed on this
// cluster — RolloutDependency is optional today, see client.go's existing
// non-fatal handling for it) does not block the others or leave the read
// path permanently 503: after the timeout, readCacheReady is set regardless,
// and any type that never synced falls through to the cache library's own
// per-call error for that one type, exactly like an uncached client would
// return for a missing CRD.
func InitReadCache(ctx context.Context, syncTimeout time.Duration) {
	cfg, err := baseRestConfig()
	if err != nil {
		log.Printf("[read-cache] failed to build rest config, reads stay uncached: %v", err)
		return
	}
	scheme, mapper, err := sharedSchemeAndMapper()
	if err != nil {
		log.Printf("[read-cache] failed to build shared scheme/mapper, reads stay uncached: %v", err)
		return
	}

	c, err := cache.New(cfg, cache.Options{
		Scheme:   scheme,
		Mapper:   mapper,
		ByObject: cachedByObject(),
		// managedFields are the largest part of most objects and nothing in
		// the dashboard reads them; dropping them at the informer shrinks the
		// cache and every list response built from it (PERF C.9).
		DefaultTransform: cache.TransformStripManagedFields(),
	})
	if err != nil {
		log.Printf("[read-cache] failed to build informer cache, reads stay uncached: %v", err)
		return
	}

	// Runs for the process lifetime — there is currently no shutdown path that
	// needs to cancel it (the pod exits, the OS reclaims everything).
	go func() {
		if err := c.Start(context.Background()); err != nil {
			log.Printf("[read-cache] informer cache stopped: %v", err)
		}
	}()

	// Eagerly create an informer per type so WaitForCacheSync below actually
	// waits on something — GetInformer registers+starts, it does not block for
	// sync itself. Logged per-type (not fatal) so one bad CRD doesn't hide the
	// others' failures. Also registers the add/update/delete handler that
	// feeds Hub (eventhub.go) — PERF-2026-09-04 §C.6: the informer cache
	// already knows the instant anything changes, so this is the one place
	// that turns a watch event into a ChangeEvent for /api/events/stream.
	for obj := range cachedByObject() {
		informer, err := c.GetInformer(ctx, obj)
		if err != nil {
			log.Printf("[read-cache] failed to start informer for %T (resync/list failures for this type will be visible on read, not here): %v", obj, err)
			continue
		}
		attachChangeHandlers(kindOf(obj), informer)
	}

	// Optional kinds (absent CRDs): register what resolves now, retry the rest
	// in the background so a release-controller installed after this process
	// started streams without a restart.
	attach := func(kind string, inf cache.Informer) {
		if IsSourceKind(kind) {
			markSourceKindCached(kind)
		}
		attachChangeHandlers(kind, inf)
	}
	if pending := registerOptionalInformers(ctx, c, mapper, scheme, optionalCachedObjects(), attach); len(pending) > 0 {
		go retryOptionalInformers(ctx, optionalRetryInterval, c, mapper, scheme, pending, attach)
	}

	cl, err := client.New(cfg, client.Options{
		Scheme: scheme,
		Mapper: mapper,
		Cache: &client.CacheOptions{
			Reader: c,
			// Secrets are always a live GET, never an informer: the only
			// Secret read is a release source's registry pull Secret, and the
			// service account may get those by name only (chart value
			// dashboard.registrySecretNames), never list or watch Secrets.
			// Without this the first read would start a cluster-wide Secret
			// informer, caching every Secret in memory.
			DisableFor: []client.Object{&corev1.Secret{}},
		},
	})
	if err != nil {
		log.Printf("[read-cache] failed to build cache-backed client, reads stay uncached: %v", err)
		return
	}
	clientset, err := kubernetes.NewForConfig(cfg)
	if err != nil {
		log.Printf("[read-cache] failed to build clientset for cache-backed client, reads stay uncached: %v", err)
		return
	}
	readCacheClient = &Client{client: cl, config: cfg, clientset: clientset, sourceCache: c}

	syncCtx, cancel := context.WithTimeout(ctx, syncTimeout)
	defer cancel()
	if c.WaitForCacheSync(syncCtx) {
		log.Printf("[read-cache] informer cache synced for all %d configured types", len(cachedByObject()))
	} else {
		log.Printf("[read-cache] initial sync did not complete within %s — serving reads now anyway; any type still unsynced (e.g. a missing CRD) will error per-call exactly as an uncached client would", syncTimeout)
	}
	readCacheReady.Store(true)
}
