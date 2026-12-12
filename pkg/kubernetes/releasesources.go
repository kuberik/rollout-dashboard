package kubernetes

import (
	"context"
	"fmt"
	"sort"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	rolloutv1alpha1 "github.com/kuberik/rollout-controller/api/v1alpha1"
	releasev1alpha1 "github.com/kuberik/rollout-dashboard/pkg/apis/release/v1alpha1"
	"k8s.io/apimachinery/pkg/api/meta"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"k8s.io/apimachinery/pkg/runtime/schema"
	"sigs.k8s.io/controller-runtime/pkg/client"
)

// Release sources come in one kind per upstream (design: release-sources-by-kind).
// Every kind publishes the same contract, like Flux's status.artifact: Ready,
// status.newest/count/backfillComplete/artifact and ReleaseSlices labelled with
// its name and kind. The dashboard therefore never imports a source's types: it
// reads each kind as unstructured by kind + name and picks only the contract
// fields, plus the few spec fields that name an image (OCI kinds) or a feed URL.

const (
	// SourceKindOCI and SourceKindHTTP are the current kinds.
	SourceKindOCI  = "OCIReleaseSource"
	SourceKindHTTP = "HTTPReleaseSource"
	// SourceKindDeprecated is the pre-split kind. A Rollout naming an
	// OCIReleaseSource still reads it while no such object exists (the
	// controller's migration fallback), and its slices carry no kind label.
	SourceKindDeprecated = "ReleaseSource"
)

// ReleaseSourceKinds is every kind the dashboard lists, in display order.
var ReleaseSourceKinds = []string{SourceKindOCI, SourceKindHTTP, SourceKindDeprecated}

var (
	KindOCIReleaseSource  = KindRef{SourceKindOCI, groupKuberik, "ocireleasesources"}
	KindHTTPReleaseSource = KindRef{SourceKindHTTP, groupKuberik, "httpreleasesources"}
)

// KindRefForSource is the RBAC resource of a release source kind.
func KindRefForSource(kind string) KindRef {
	switch kind {
	case SourceKindOCI:
		return KindOCIReleaseSource
	case SourceKindHTTP:
		return KindHTTPReleaseSource
	default:
		return KindReleaseSource
	}
}

// SourceGVK is the group-version-kind of one release source kind.
func SourceGVK(kind string) schema.GroupVersionKind {
	return schema.GroupVersionKind{Group: groupKuberik, Version: "v1alpha1", Kind: kind}
}

// NewSourceObject is an empty unstructured source of the given kind.
func NewSourceObject(kind string) *unstructured.Unstructured {
	u := &unstructured.Unstructured{}
	u.SetGroupVersionKind(SourceGVK(kind))
	return u
}

func newSourceList(kind string) *unstructured.UnstructuredList {
	l := &unstructured.UnstructuredList{}
	l.SetGroupVersionKind(SourceGVK(kind + "List"))
	return l
}

// IsSourceKind reports whether kind is one of the release source kinds.
func IsSourceKind(kind string) bool {
	for _, k := range ReleaseSourceKinds {
		if k == kind {
			return true
		}
	}
	return false
}

// SliceSourceKind is the kind of the source owning a slice: its kind label, or
// ReleaseSource when it has none (slices of the deprecated kind).
func SliceSourceKind(s *releasev1alpha1.ReleaseSlice) string {
	if k := s.Labels[releasev1alpha1.ReleaseSourceKindLabel]; k != "" {
		return k
	}
	return SourceKindDeprecated
}

// RefSourceKind is the kind a Rollout's releaseSourceRef names; the API
// defaults it to OCIReleaseSource, so an empty kind means that too.
func RefSourceKind(ref *rolloutv1alpha1.ReleaseSourceReference) string {
	if ref == nil || ref.Kind == "" {
		return SourceKindOCI
	}
	return ref.Kind
}

// RolloutSourceKind is the kind a Rollout actually reads its catalogue from:
// status.releaseSource.kind when the controller reported it (that reflects the
// deprecated-kind fallback), else the kind spec.releaseSourceRef names.
func RolloutSourceKind(r *rolloutv1alpha1.Rollout) string {
	if r == nil {
		return SourceKindOCI
	}
	if st := r.Status.ReleaseSource; st != nil && st.Kind != "" && (r.Spec.ReleaseSourceRef == nil || st.Name == r.Spec.ReleaseSourceRef.Name) {
		return st.Kind
	}
	return RefSourceKind(r.Spec.ReleaseSourceRef)
}

// optionalSourceKinds records which source kinds have a started informer, so a
// cache-backed read of a kind whose CRD is absent costs nothing instead of a
// discovery round trip on every request. Only consulted for cache-backed reads.
var optionalSourceKinds sync.Map

func markSourceKindCached(kind string) { optionalSourceKinds.Store(kind, true) }

func sourceKindCached(kind string) bool {
	_, ok := optionalSourceKinds.Load(kind)
	return ok
}

// sourceReader is where unstructured source reads go: the informer cache when
// this client has one, else the client itself.
func (c *Client) sourceReader() client.Reader {
	if c.sourceCache != nil {
		return c.sourceCache
	}
	return c.client
}

func (c *Client) sourceKindAvailable(kind string) bool {
	return c.sourceCache == nil || sourceKindCached(kind)
}

// noMatchError is the error a read of a kind whose CRD is not installed returns.
func noMatchError(kind string) error {
	return &meta.NoKindMatchError{GroupKind: schema.GroupKind{Group: groupKuberik, Kind: kind}, SearchedVersions: []string{"v1alpha1"}}
}

// ListReleaseSources lists every source kind in a namespace ("" = all),
// sorted by namespace, name, kind. A kind whose CRD is absent is skipped; when
// every kind is absent the CRD-not-installed error is returned so callers can
// answer "no catalogue". Each item has its kind set and managedFields dropped.
func (c *Client) ListReleaseSources(ctx context.Context, namespace string) (*unstructured.UnstructuredList, error) {
	out := &unstructured.UnstructuredList{Items: []unstructured.Unstructured{}}
	out.SetGroupVersionKind(SourceGVK("ReleaseSourceList"))
	var absent, lastAbsent = 0, error(nil)
	for _, kind := range ReleaseSourceKinds {
		if !c.sourceKindAvailable(kind) {
			absent++
			lastAbsent = noMatchError(kind)
			continue
		}
		list := newSourceList(kind)
		var opts []client.ListOption
		if namespace != "" {
			opts = append(opts, client.InNamespace(namespace))
		}
		if err := c.sourceReader().List(ctx, list, opts...); err != nil {
			if IsCRDNotInstalled(err) {
				absent++
				lastAbsent = err
				continue
			}
			return nil, fmt.Errorf("failed to list %s: %w", kind, err)
		}
		for i := range list.Items {
			it := list.Items[i].DeepCopy()
			it.SetGroupVersionKind(SourceGVK(kind))
			it.SetManagedFields(nil)
			out.Items = append(out.Items, *it)
		}
	}
	if absent == len(ReleaseSourceKinds) {
		return nil, fmt.Errorf("failed to list release sources: %w", lastAbsent)
	}
	sort.SliceStable(out.Items, func(i, j int) bool {
		a, b := &out.Items[i], &out.Items[j]
		if a.GetNamespace() != b.GetNamespace() {
			return a.GetNamespace() < b.GetNamespace()
		}
		if a.GetName() != b.GetName() {
			return a.GetName() < b.GetName()
		}
		return a.GetKind() < b.GetKind()
	})
	return out, nil
}

// FilterSourcesByKindAccess drops the sources in namespaces where the caller
// may not list that source's kind.
func FilterSourcesByKindAccess(c *gin.Context, items []unstructured.Unstructured) []unstructured.Unstructured {
	byKind := map[string][]unstructured.Unstructured{}
	for _, it := range items {
		byKind[it.GetKind()] = append(byKind[it.GetKind()], it)
	}
	out := make([]unstructured.Unstructured, 0, len(items))
	for _, kind := range ReleaseSourceKinds {
		out = append(out, FilterListByKind(c, KindRefForSource(kind), byKind[kind],
			func(u unstructured.Unstructured) string { return u.GetNamespace() })...)
	}
	sort.SliceStable(out, func(i, j int) bool {
		a, b := &out[i], &out[j]
		if a.GetNamespace() != b.GetNamespace() {
			return a.GetNamespace() < b.GetNamespace()
		}
		if a.GetName() != b.GetName() {
			return a.GetName() < b.GetName()
		}
		return a.GetKind() < b.GetKind()
	})
	return out
}

// ReleaseSourceView is a release source read through the source contract: the
// shared status fields plus the spec fields that name an image or a feed.
type ReleaseSourceView struct {
	Kind      string
	Namespace string
	Name      string
	// Object is the full unstructured source (what the list endpoint serves).
	Object *unstructured.Unstructured

	Conditions       []SourceCondition
	LastSyncTime     *time.Time
	Count            int64
	NewestTag        string
	BackfillComplete bool
	ArtifactTitle    string
	ArtifactSource   string

	// Image, SecretName and ImagePolicyName come from spec.image / spec.secretRef
	// / spec.imagePolicyRef (OCIReleaseSource) or spec.oci.* (ReleaseSource).
	// Empty for HTTPReleaseSource.
	Image           string
	SecretName      string
	ImagePolicyName string
	// URL is spec.url of an HTTPReleaseSource.
	URL string
}

// SourceCondition is one status condition.
type SourceCondition struct{ Type, Status, Reason, Message string }

// NewReleaseSourceView reads the contract fields out of one unstructured source.
func NewReleaseSourceView(u *unstructured.Unstructured) *ReleaseSourceView {
	v := &ReleaseSourceView{Kind: u.GetKind(), Namespace: u.GetNamespace(), Name: u.GetName(), Object: u}
	str := func(path ...string) string { s, _, _ := unstructured.NestedString(u.Object, path...); return s }
	if conds, ok, _ := unstructured.NestedSlice(u.Object, "status", "conditions"); ok {
		for _, c := range conds {
			m, _ := c.(map[string]interface{})
			if m == nil {
				continue
			}
			s := func(k string) string { x, _ := m[k].(string); return x }
			v.Conditions = append(v.Conditions, SourceCondition{s("type"), s("status"), s("reason"), s("message")})
		}
	}
	if ts := str("status", "lastSyncTime"); ts != "" {
		if t, err := time.Parse(time.RFC3339, ts); err == nil {
			v.LastSyncTime = &t
		}
	}
	v.Count, _, _ = unstructured.NestedInt64(u.Object, "status", "count")
	v.NewestTag = str("status", "newest", "tag")
	v.BackfillComplete, _, _ = unstructured.NestedBool(u.Object, "status", "backfillComplete")
	v.ArtifactTitle = str("status", "artifact", "title")
	v.ArtifactSource = str("status", "artifact", "sourceURL")
	switch v.Kind {
	case SourceKindHTTP:
		v.URL = str("spec", "url")
	case SourceKindDeprecated:
		v.Image = str("spec", "oci", "image")
		v.SecretName = str("spec", "oci", "secretRef", "name")
		v.ImagePolicyName = str("spec", "oci", "imagePolicyRef", "name")
	default:
		v.Image = str("spec", "image")
		v.SecretName = str("spec", "secretRef", "name")
		v.ImagePolicyName = str("spec", "imagePolicyRef", "name")
	}
	return v
}

// GetReleaseSource reads one source by kind and name. A kind whose CRD is not
// installed returns an error IsCRDNotInstalled reports true for.
func (c *Client) GetReleaseSource(ctx context.Context, kind, namespace, name string) (*ReleaseSourceView, error) {
	if !c.sourceKindAvailable(kind) {
		return nil, fmt.Errorf("failed to get release source: %w", noMatchError(kind))
	}
	u := NewSourceObject(kind)
	if err := c.sourceReader().Get(ctx, client.ObjectKey{Namespace: namespace, Name: name}, u); err != nil {
		return nil, fmt.Errorf("failed to get release source: %w", err)
	}
	u.SetGroupVersionKind(SourceGVK(kind))
	u.SetManagedFields(nil)
	return NewReleaseSourceView(u), nil
}
