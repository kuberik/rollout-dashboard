package kubernetes

import (
	"context"
	"strings"

	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/runtime/schema"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/apiutil"
)

// cachedKindsReader sends a read to the informer cache only when the kind is
// one this file's cache is meant to hold (cachedByObject plus
// optionalCachedObjects). Every other kind goes to the apiserver.
//
// Why this exists: a controller-runtime cache starts an informer for ANY
// typed kind the first time something reads it, and that informer lists and
// watches the kind in every namespace for the rest of the process. Listing
// the kinds in cache.Options.ByObject does not limit it. So a single
// GetSecret on the read client (the release image endpoints fetch the
// registry pull secret: /rollouts/:ns/:name/{tags,manifest,mediatype,
// annotations}) made the dashboard hold every Secret in the cluster in
// memory, Helm release secrets included, and the same for Namespaces,
// ImagePolicies and ImageRepositories. On caffeine-prod that took the pod
// from ~160 MB to 19.7 GB within minutes (2026-12-11).
type cachedKindsReader struct {
	cache   client.Reader
	live    client.Reader
	scheme  *runtime.Scheme
	allowed map[schema.GroupVersionKind]bool
}

func newCachedKindsReader(cache, live client.Reader, scheme *runtime.Scheme, objs []client.Object) (*cachedKindsReader, error) {
	allowed := make(map[schema.GroupVersionKind]bool, len(objs))
	for _, obj := range objs {
		gvk, err := apiutil.GVKForObject(obj, scheme)
		if err != nil {
			return nil, err
		}
		allowed[gvk] = true
	}
	return &cachedKindsReader{cache: cache, live: live, scheme: scheme, allowed: allowed}, nil
}

// readerFor picks the cache for an allowed kind and the apiserver for the
// rest, including anything whose kind can't be resolved.
func (r *cachedKindsReader) readerFor(obj runtime.Object) client.Reader {
	gvk, err := apiutil.GVKForObject(obj, r.scheme)
	if err != nil {
		return r.live
	}
	gvk.Kind = strings.TrimSuffix(gvk.Kind, "List")
	if r.allowed[gvk] {
		return r.cache
	}
	return r.live
}

func (r *cachedKindsReader) Get(ctx context.Context, key client.ObjectKey, obj client.Object, opts ...client.GetOption) error {
	return r.readerFor(obj).Get(ctx, key, obj, opts...)
}

func (r *cachedKindsReader) List(ctx context.Context, list client.ObjectList, opts ...client.ListOption) error {
	return r.readerFor(list).List(ctx, list, opts...)
}

// cachedKinds is every kind the read cache is meant to hold.
func cachedKinds() []client.Object {
	objs := make([]client.Object, 0, len(cachedByObject())+len(optionalCachedObjects()))
	for obj := range cachedByObject() {
		objs = append(objs, obj)
	}
	return append(objs, optionalCachedObjects()...)
}
