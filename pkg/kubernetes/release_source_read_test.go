package kubernetes

import (
	"context"
	"testing"

	rolloutv1alpha1 "github.com/kuberik/rollout-controller/api/v1alpha1"
	"github.com/stretchr/testify/require"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"sigs.k8s.io/controller-runtime/pkg/client"
)

// srcObj builds an unstructured release source of one kind.
func srcObj(kind, name string, spec, status map[string]interface{}) *unstructured.Unstructured {
	u := NewSourceObject(kind)
	u.SetNamespace("ns")
	u.SetName(name)
	if spec != nil {
		u.Object["spec"] = spec
	}
	if status != nil {
		u.Object["status"] = status
	}
	return u
}

// rolloutWithSource names a source of kind (empty kind = the API default) and,
// when statusKind is set, reports it in status.releaseSource.
func rolloutWithKindedSource(kind, name, statusKind string) *rolloutv1alpha1.Rollout {
	r := &rolloutv1alpha1.Rollout{ObjectMeta: metav1.ObjectMeta{Name: "app", Namespace: "ns"}}
	if name != "" {
		r.Spec.ReleaseSourceRef = &rolloutv1alpha1.ReleaseSourceReference{Kind: kind, Name: name}
	}
	if statusKind != "" {
		r.Status.ReleaseSource = &rolloutv1alpha1.ReleaseSourceStatusRef{Kind: statusKind, Name: name}
	}
	return r
}

func rolloutWithSource(ref string) *rolloutv1alpha1.Rollout {
	return rolloutWithKindedSource("", ref, "")
}

func TestRolloutReleaseSourceComesFromTheReferencedSource(t *testing.T) {
	src := srcObj(SourceKindOCI, "app-releases",
		map[string]interface{}{"image": "registry.example/app", "secretRef": map[string]interface{}{"name": "pull"}},
		map[string]interface{}{
			"lastSyncTime": "2026-11-01T12:00:00Z",
			"count":        int64(7),
			"newest":       map[string]interface{}{"tag": "v7"},
			"artifact":     map[string]interface{}{"title": "App", "sourceURL": "https://example.test/app"},
		})
	c, err := NewTestClient(src)
	require.NoError(t, err)
	got, err := c.GetRolloutReleaseSource(context.Background(), rolloutWithSource("app-releases"))
	require.NoError(t, err)
	require.Equal(t, SourceKindOCI, got.Kind)
	require.Equal(t, "registry.example/app", got.Image)
	require.Equal(t, "pull", got.SecretName)
	require.Equal(t, "App", got.ArtifactTitle)
	require.Equal(t, "https://example.test/app", got.ArtifactSource)
	require.Equal(t, int64(7), got.Count)
	require.Equal(t, "v7", got.NewestTag)
	require.Equal(t, "2026-11-01T12:00:00Z", got.LastSyncTime.UTC().Format("2006-01-02T15:04:05Z"))
}

func TestRolloutWithoutAReleaseSourceHasNone(t *testing.T) {
	c, err := NewTestClient()
	require.NoError(t, err)
	_, err = c.GetRolloutReleaseSource(context.Background(), rolloutWithSource(""))
	require.Error(t, err, "a rollout with no releaseSourceRef must not resolve a source")
	_, err = c.GetRolloutReleaseSource(context.Background(), rolloutWithSource("missing"))
	require.Error(t, err, "a missing source must be an error")
}

// Two sources of different kinds can share a name; a Rollout reads the one its
// ref names.
func TestSameNameTwoKindsEachRolloutReadsItsOwn(t *testing.T) {
	oci := srcObj(SourceKindOCI, "api", map[string]interface{}{"image": "ghcr.io/o/api"}, nil)
	http := srcObj(SourceKindHTTP, "api", map[string]interface{}{"url": "https://feed.example/api.json"}, nil)
	c, err := NewTestClient(oci, http)
	require.NoError(t, err)
	ctx := context.Background()

	got, err := c.GetRolloutReleaseSource(ctx, rolloutWithKindedSource(SourceKindOCI, "api", ""))
	require.NoError(t, err)
	require.Equal(t, SourceKindOCI, got.Kind)
	require.Equal(t, "ghcr.io/o/api", got.Image)
	require.Empty(t, got.URL)

	got, err = c.GetRolloutReleaseSource(ctx, rolloutWithKindedSource(SourceKindHTTP, "api", ""))
	require.NoError(t, err)
	require.Equal(t, SourceKindHTTP, got.Kind)
	require.Equal(t, "https://feed.example/api.json", got.URL)
	require.Empty(t, got.Image)

	list, err := c.ListReleaseSources(ctx, "")
	require.NoError(t, err)
	require.Len(t, list.Items, 2)
	require.Equal(t, SourceKindHTTP, list.Items[0].GetKind(), "sorted by namespace, name, kind")
	require.Equal(t, SourceKindOCI, list.Items[1].GetKind())
}

// A Rollout naming an OCIReleaseSource that does not exist reads the deprecated
// ReleaseSource of the same name; the controller reports that in
// status.releaseSource.kind and the dashboard follows it.
func TestDeprecatedFallbackKindFollowsStatus(t *testing.T) {
	old := srcObj(SourceKindDeprecated, "api", map[string]interface{}{"oci": map[string]interface{}{"image": "ghcr.io/o/old"}}, nil)
	c, err := NewTestClient(old)
	require.NoError(t, err)
	r := rolloutWithKindedSource("", "api", SourceKindDeprecated)
	require.Equal(t, SourceKindDeprecated, RolloutSourceKind(r))
	got, err := c.GetRolloutReleaseSource(context.Background(), r)
	require.NoError(t, err)
	require.Equal(t, SourceKindDeprecated, got.Kind)
	require.Equal(t, "ghcr.io/o/old", got.Image)

	// Without the status (a brand-new Rollout) the spec's default kind is read.
	require.Equal(t, SourceKindOCI, RolloutSourceKind(rolloutWithSource("api")))
	// A status about another source name is not the answer for this ref.
	other := rolloutWithKindedSource(SourceKindHTTP, "api", "")
	other.Status.ReleaseSource = &rolloutv1alpha1.ReleaseSourceStatusRef{Kind: SourceKindOCI, Name: "other"}
	require.Equal(t, SourceKindHTTP, RolloutSourceKind(other))
}

func TestMissingCRDReadsAsNotInstalled(t *testing.T) {
	c, err := NewTestClient()
	require.NoError(t, err)
	c.sourceCache = c.client // a cache-backed client that never started the HTTP informer
	markSourceKindCached(SourceKindOCI)
	_, err = c.GetReleaseSource(context.Background(), SourceKindHTTP, "ns", "eks")
	require.True(t, IsCRDNotInstalled(err), "%v", err)
	list, err := c.ListReleaseSources(context.Background(), "")
	require.NoError(t, err, "one installed kind is enough")
	require.Empty(t, list.Items)
}

func TestReconcileAsksTheReleaseSourceToSyncAndReturnsItsLastSync(t *testing.T) {
	for _, kind := range ReleaseSourceKinds {
		other := srcObj(SourceKindHTTP, "app-releases", nil, nil)
		if kind == SourceKindHTTP {
			other = srcObj(SourceKindOCI, "app-releases", nil, nil)
		}
		src := srcObj(kind, "app-releases", nil, map[string]interface{}{"lastSyncTime": "2026-11-01T12:00:00Z"})
		ref := kind
		if kind == SourceKindDeprecated {
			ref = SourceKindOCI
		}
		c, err := NewTestClient(rolloutWithKindedSource(ref, "app-releases", kind), src, other)
		require.NoError(t, err)
		prev, err := c.ReconcileAllFluxResources(context.Background(), "ns", "app")
		require.NoError(t, err)
		require.Equal(t, "2026-11-01T12:00:00Z", prev, kind)

		after := NewSourceObject(kind)
		require.NoError(t, c.client.Get(context.Background(), client.ObjectKey{Namespace: "ns", Name: "app-releases"}, after))
		require.NotEmpty(t, after.GetAnnotations()["reconcile.fluxcd.io/requestedAt"], "%s was not annotated to sync now", kind)

		untouched := NewSourceObject(other.GetKind())
		require.NoError(t, c.client.Get(context.Background(), client.ObjectKey{Namespace: "ns", Name: "app-releases"}, untouched))
		require.Empty(t, untouched.GetAnnotations()["reconcile.fluxcd.io/requestedAt"], "the same-named %s must not be annotated", other.GetKind())
	}
}
