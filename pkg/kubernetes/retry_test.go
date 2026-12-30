package kubernetes

import (
	"context"
	"testing"
	"time"

	openkruisev1alpha1 "github.com/kuberik/openkruise-controller/api/v1alpha1"
	rolloutv1alpha1 "github.com/kuberik/rollout-controller/api/v1alpha1"
	"github.com/stretchr/testify/require"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"
)

func newTestClient(t *testing.T, initial ...client.Object) *Client {
	t.Helper()
	scheme := runtime.NewScheme()
	require.NoError(t, rolloutv1alpha1.AddToScheme(scheme))
	c := fake.NewClientBuilder().
		WithScheme(scheme).
		WithObjects(initial...).
		Build()
	return &Client{client: c}
}

func TestSetRetryAnnotation_RetryMode(t *testing.T) {
	rollout := &rolloutv1alpha1.Rollout{
		ObjectMeta: metav1.ObjectMeta{Name: "app", Namespace: "ns"},
	}
	cli := newTestClient(t, rollout)

	require.NoError(t, cli.SetRetryAnnotation(context.Background(), "ns", "app", openkruisev1alpha1.RetryModeRetry))

	got := &rolloutv1alpha1.Rollout{}
	require.NoError(t, cli.client.Get(context.Background(), client.ObjectKey{Name: "app", Namespace: "ns"}, got))
	require.Equal(t, "", got.Annotations[rolloutv1alpha1.RetryAnnotation])
	require.NotContains(t, got.Annotations, openkruisev1alpha1.RetryModeAnnotation)
}

func TestSetRetryAnnotation_SkipMode(t *testing.T) {
	rollout := &rolloutv1alpha1.Rollout{
		ObjectMeta: metav1.ObjectMeta{Name: "app", Namespace: "ns"},
	}
	cli := newTestClient(t, rollout)

	require.NoError(t, cli.SetRetryAnnotation(context.Background(), "ns", "app", openkruisev1alpha1.RetryModeSkip))

	got := &rolloutv1alpha1.Rollout{}
	require.NoError(t, cli.client.Get(context.Background(), client.ObjectKey{Name: "app", Namespace: "ns"}, got))
	require.Equal(t, "", got.Annotations[rolloutv1alpha1.RetryAnnotation])
	require.Equal(t, openkruisev1alpha1.RetryModeSkip, got.Annotations[openkruisev1alpha1.RetryModeAnnotation])
}

func TestSetRetryAnnotation_UnknownModeDefaultsToRetry(t *testing.T) {
	rollout := &rolloutv1alpha1.Rollout{
		ObjectMeta: metav1.ObjectMeta{Name: "app", Namespace: "ns"},
	}
	cli := newTestClient(t, rollout)

	require.NoError(t, cli.SetRetryAnnotation(context.Background(), "ns", "app", "bogus"))

	got := &rolloutv1alpha1.Rollout{}
	require.NoError(t, cli.client.Get(context.Background(), client.ObjectKey{Name: "app", Namespace: "ns"}, got))
	require.Equal(t, "", got.Annotations[rolloutv1alpha1.RetryAnnotation])
	require.NotContains(t, got.Annotations, openkruisev1alpha1.RetryModeAnnotation)
}

func TestSetRetryAnnotation_PreservesExistingAnnotations(t *testing.T) {
	rollout := &rolloutv1alpha1.Rollout{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "app",
			Namespace: "ns",
			Annotations: map[string]string{
				"rollout.kuberik.com/deploy-user": "alice",
			},
		},
	}
	cli := newTestClient(t, rollout)

	require.NoError(t, cli.SetRetryAnnotation(context.Background(), "ns", "app", openkruisev1alpha1.RetryModeRetry))

	got := &rolloutv1alpha1.Rollout{}
	require.NoError(t, cli.client.Get(context.Background(), client.ObjectKey{Name: "app", Namespace: "ns"}, got))
	require.Equal(t, "alice", got.Annotations["rollout.kuberik.com/deploy-user"])
	require.Contains(t, got.Annotations, rolloutv1alpha1.RetryAnnotation)
}

func TestSetRetryAnnotation_RetryModeClearsStaleSkip(t *testing.T) {
	rollout := &rolloutv1alpha1.Rollout{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "app",
			Namespace: "ns",
			Annotations: map[string]string{
				openkruisev1alpha1.RetryModeAnnotation: openkruisev1alpha1.RetryModeSkip,
			},
		},
	}
	cli := newTestClient(t, rollout)

	require.NoError(t, cli.SetRetryAnnotation(context.Background(), "ns", "app", openkruisev1alpha1.RetryModeRetry))

	got := &rolloutv1alpha1.Rollout{}
	require.NoError(t, cli.client.Get(context.Background(), client.ObjectKey{Name: "app", Namespace: "ns"}, got))
	require.NotContains(t, got.Annotations, openkruisev1alpha1.RetryModeAnnotation)
}

func TestSetRetryAnnotation_RolloutMissing(t *testing.T) {
	cli := newTestClient(t)
	err := cli.SetRetryAnnotation(context.Background(), "ns", "missing", openkruisev1alpha1.RetryModeRetry)
	require.Error(t, err)
}

// Continue starts a new attempt like the retry annotation does and never writes a HealthCheck.
func TestResetBakeStatusToDeploying_NewAttemptLeavesHealthChecksAlone(t *testing.T) {
	failed := rolloutv1alpha1.BakeStatusFailed
	errAt := metav1.NewTime(metav1.Now().Add(-time.Hour))
	rollout := &rolloutv1alpha1.Rollout{
		ObjectMeta: metav1.ObjectMeta{Name: "app", Namespace: "ns"},
		Spec: rolloutv1alpha1.RolloutSpec{HealthCheckSelector: &rolloutv1alpha1.HealthCheckSelectorConfig{
			Selector: &metav1.LabelSelector{MatchLabels: map[string]string{"app": "x"}}}},
		Status: rolloutv1alpha1.RolloutStatus{History: []rolloutv1alpha1.DeploymentHistoryEntry{{
			Version: rolloutv1alpha1.VersionInfo{Tag: "2.0.0"}, Attempt: 3, BakeStatus: &failed,
			FailedHealthChecks: []rolloutv1alpha1.FailedHealthCheck{{Name: "pods", Namespace: "ns"}},
		}}},
	}
	hc := &rolloutv1alpha1.HealthCheck{
		ObjectMeta: metav1.ObjectMeta{Name: "pods", Namespace: "ns", Labels: map[string]string{"app": "x"}},
		Status:     rolloutv1alpha1.HealthCheckStatus{Status: rolloutv1alpha1.HealthStatusUnhealthy, LastErrorTime: &errAt},
	}
	scheme := runtime.NewScheme()
	require.NoError(t, rolloutv1alpha1.AddToScheme(scheme))
	cl := fake.NewClientBuilder().WithScheme(scheme).WithObjects(rollout, hc).WithStatusSubresource(rollout, hc).Build()
	cli := &Client{client: cl}
	ctx := context.Background()

	before := time.Now().Add(-time.Second)
	_, err := cli.ResetBakeStatusToDeploying(ctx, "ns", "app")
	require.NoError(t, err)

	got := &rolloutv1alpha1.Rollout{}
	require.NoError(t, cl.Get(ctx, client.ObjectKey{Namespace: "ns", Name: "app"}, got))
	e := got.Status.History[0]
	require.Equal(t, rolloutv1alpha1.BakeStatusDeploying, *e.BakeStatus)
	require.Equal(t, int64(4), e.Attempt, "a retry is a new attempt")
	require.NotNil(t, e.LastRetryTimestamp)
	require.True(t, e.LastRetryTimestamp.Time.After(before))
	require.Nil(t, e.FailedHealthChecks)

	gotHC := &rolloutv1alpha1.HealthCheck{}
	require.NoError(t, cl.Get(ctx, client.ObjectKey{Namespace: "ns", Name: "pods"}, gotHC))
	require.Equal(t, rolloutv1alpha1.HealthStatusUnhealthy, gotHC.Status.Status, "the health check is not written")
	require.NotNil(t, gotHC.Status.LastErrorTime, "the earlier failure stays on record")
	require.Equal(t, errAt.Unix(), gotHC.Status.LastErrorTime.Unix())
	require.Equal(t, hc.ResourceVersion, gotHC.ResourceVersion, "nothing wrote the HealthCheck")
}
