package kubernetes

import (
	"context"
	"testing"

	releasev1alpha1 "github.com/kuberik/rollout-dashboard/pkg/apis/release/v1alpha1"
	"github.com/stretchr/testify/require"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

func kindSlice(name, kind string, seqs ...int64) *releasev1alpha1.ReleaseSlice {
	s := &releasev1alpha1.ReleaseSlice{ObjectMeta: metav1.ObjectMeta{Namespace: "ns", Name: name + "-x"}, Source: name}
	if kind != "" {
		s.Labels = map[string]string{releasev1alpha1.ReleaseSourceKindLabel: kind}
	}
	for _, q := range seqs {
		s.Releases = append(s.Releases, releasev1alpha1.Release{Tag: string(rune('a'+q)) + "-" + kindOrOld(kind), Sequence: q})
	}
	return s
}

func kindOrOld(kind string) string {
	if kind == "" {
		return "old"
	}
	return kind
}

func TestSliceSourceKindMissingLabelIsDeprecatedKind(t *testing.T) {
	require.Equal(t, SourceKindDeprecated, SliceSourceKind(kindSlice("api", "")))
	require.Equal(t, SourceKindHTTP, SliceSourceKind(kindSlice("api", SourceKindHTTP)))
}

func TestRolloutCatalogueTagsSelectsBySourceKindAndName(t *testing.T) {
	ctx := context.Background()
	slices := []*releasev1alpha1.ReleaseSlice{
		kindSlice("api", SourceKindOCI, 1),
		kindSlice("api", SourceKindHTTP, 2),
		kindSlice("api", "", 3), // deprecated kind, no label
		kindSlice("other", SourceKindOCI, 4),
	}
	// Names differ per kind in reality; force distinct object names here.
	slices[0].Name, slices[1].Name, slices[2].Name, slices[3].Name = "api-o00000", "api-h00000", "api-00000", "other-o00000"
	c, err := NewTestClient(slices[0], slices[1], slices[2], slices[3])
	require.NoError(t, err)

	cases := []struct {
		kind, statusKind string
		want             []string
	}{
		{SourceKindOCI, "", []string{"b-OCIReleaseSource"}},
		{SourceKindHTTP, "", []string{"c-HTTPReleaseSource"}},
		// A Rollout naming an OCIReleaseSource that falls back to the deprecated
		// kind reports it in status and reads the unlabelled slices.
		{SourceKindOCI, SourceKindDeprecated, []string{"d-old"}},
	}
	for _, tc := range cases {
		got, err := c.RolloutCatalogueTags(ctx, rolloutWithKindedSource(tc.kind, "api", tc.statusKind))
		require.NoError(t, err)
		require.Equal(t, tc.want, got, "%s (status %q)", tc.kind, tc.statusKind)
	}
}
