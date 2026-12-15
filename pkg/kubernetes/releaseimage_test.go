package kubernetes

import (
	"context"
	"testing"

	imagereflectorv1 "github.com/fluxcd/image-reflector-controller/api/v1"
	meta "github.com/fluxcd/pkg/apis/meta"
	"github.com/stretchr/testify/require"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/apis/meta/v1/unstructured"
	"sigs.k8s.io/controller-runtime/pkg/client"
)

func resolve(t *testing.T, ref string, objs ...client.Object) (*ReleaseImage, error) {
	t.Helper()
	c, err := NewTestClient(objs...)
	require.NoError(t, err)
	return c.ResolveReleaseImage(context.Background(), rolloutWithSource(ref))
}

func TestResolveReleaseImage_OCIImageAndSecretAndLastSync(t *testing.T) {
	got, err := resolve(t, "src", srcObj(SourceKindOCI, "src",
		map[string]interface{}{"image": "ghcr.io/o/app", "secretRef": map[string]interface{}{"name": "pull"}},
		map[string]interface{}{"lastSyncTime": "2026-11-01T12:00:00Z"}))
	require.NoError(t, err)
	require.Equal(t, "ghcr.io/o/app", got.Image)
	require.Equal(t, "pull", got.SecretName)
	require.Equal(t, "2026-11-01T12:00:00Z", got.LastSync)
}

func TestResolveReleaseImage_DeprecatedKindReadsSpecOCI(t *testing.T) {
	c, err := NewTestClient(srcObj(SourceKindDeprecated, "src",
		map[string]interface{}{"oci": map[string]interface{}{"image": "ghcr.io/o/old", "secretRef": map[string]interface{}{"name": "pull"}}}, nil))
	require.NoError(t, err)
	got, err := c.ResolveReleaseImage(context.Background(), rolloutWithKindedSource("", "src", SourceKindDeprecated))
	require.NoError(t, err)
	require.Equal(t, "ghcr.io/o/old", got.Image)
	require.Equal(t, "pull", got.SecretName)
}

func TestResolveReleaseImage_HTTPSourceHasNoImage(t *testing.T) {
	c, err := NewTestClient(srcObj(SourceKindHTTP, "eks", map[string]interface{}{"url": "https://feed.example/eks.json"}, nil))
	require.NoError(t, err)
	_, err = c.ResolveReleaseImage(context.Background(), rolloutWithKindedSource(SourceKindHTTP, "eks", ""))
	require.ErrorIs(t, err, ErrReleaseSourceNotUsable)
	status, ok := IsReleaseImageUnresolvable(err)
	require.True(t, ok)
	require.Equal(t, 422, status)
}

func TestResolveReleaseImage_ImagePolicyRefThroughImageRepository(t *testing.T) {
	got, err := resolve(t, "src",
		srcObj(SourceKindOCI, "src", map[string]interface{}{"imagePolicyRef": map[string]interface{}{"name": "pol"}}, nil),
		&imagereflectorv1.ImagePolicy{
			ObjectMeta: metav1.ObjectMeta{Name: "pol", Namespace: "ns"},
			Spec:       imagereflectorv1.ImagePolicySpec{ImageRepositoryRef: meta.NamespacedObjectReference{Name: "repo"}},
		},
		&imagereflectorv1.ImageRepository{
			ObjectMeta: metav1.ObjectMeta{Name: "repo", Namespace: "ns"},
			Spec: imagereflectorv1.ImageRepositorySpec{
				Image:     "ghcr.io/o/policy",
				SecretRef: &meta.LocalObjectReference{Name: "repo-pull"},
			},
		},
	)
	require.NoError(t, err)
	require.Equal(t, "ghcr.io/o/policy", got.Image)
	require.Equal(t, "repo-pull", got.SecretName)
}

func TestResolveReleaseImage_NoSourceIs422(t *testing.T) {
	_, err := resolve(t, "")
	require.ErrorIs(t, err, ErrNoReleaseImage)
	status, ok := IsReleaseImageUnresolvable(err)
	require.True(t, ok)
	require.Equal(t, 422, status)
}

func TestResolveReleaseImage_MissingSourceIs404(t *testing.T) {
	_, err := resolve(t, "src")
	require.True(t, apierrors.IsNotFound(err), "%v", err)
	status, ok := IsReleaseImageUnresolvable(err)
	require.True(t, ok)
	require.Equal(t, 404, status)
}

func TestResolveReleaseImage_BrokenSourceIs422WithTheReason(t *testing.T) {
	notReady := srcObj(SourceKindOCI, "src",
		map[string]interface{}{"image": "ghcr.io/o/app"},
		map[string]interface{}{"conditions": []interface{}{map[string]interface{}{
			"type": "Ready", "status": "False", "reason": "SourceUnreachable", "message": "registry refused the credentials"}}})
	noImage := srcObj(SourceKindOCI, "src", map[string]interface{}{}, nil)
	oldNoOCI := srcObj(SourceKindDeprecated, "src", map[string]interface{}{}, nil)
	for name, src := range map[string]*unstructured.Unstructured{"not ready": notReady, "no image": noImage} {
		_, err := resolve(t, "src", src)
		require.ErrorIs(t, err, ErrReleaseSourceNotUsable, name)
		status, ok := IsReleaseImageUnresolvable(err)
		require.True(t, ok, name)
		require.Equal(t, 422, status, name)
	}
	c, err := NewTestClient(oldNoOCI)
	require.NoError(t, err)
	_, err = c.ResolveReleaseImage(context.Background(), rolloutWithKindedSource("", "src", SourceKindDeprecated))
	require.ErrorIs(t, err, ErrReleaseSourceNotUsable)
	_, err = resolve(t, "src", notReady)
	require.Contains(t, err.Error(), "SourceUnreachable")
	require.Contains(t, err.Error(), "registry refused the credentials")
}

func TestResolveReleaseImage_MissingCRDIs404(t *testing.T) {
	c, err := NewTestClient()
	require.NoError(t, err)
	c.sourceCache = c.client
	_, err = c.ResolveReleaseImage(context.Background(), rolloutWithKindedSource(SourceKindHTTP, "eks", ""))
	status, ok := IsReleaseImageUnresolvable(err)
	require.True(t, ok, "%v", err)
	require.Equal(t, 404, status)
}
