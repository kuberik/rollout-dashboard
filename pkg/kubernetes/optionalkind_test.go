package kubernetes

import (
	"bytes"
	"context"
	"log"
	"os"
	"strings"
	"testing"
	"time"

	"k8s.io/apimachinery/pkg/api/errors"
	"k8s.io/apimachinery/pkg/api/meta"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/runtime/schema"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"
	"sigs.k8s.io/controller-runtime/pkg/client/interceptor"

	openkruisev1alpha1 "github.com/kuberik/openkruise-controller/api/v1alpha1"
	kruiserolloutv1beta1 "github.com/openkruise/kruise-rollout-api/rollouts/v1beta1"
)

func resetOptionalKinds(t *testing.T) (*time.Time, *bytes.Buffer) {
	t.Helper()
	clock := time.Unix(1000, 0)
	optionalKinds.Lock()
	optionalKinds.absentUntil = map[string]time.Time{}
	optionalKinds.now = func() time.Time { return clock }
	optionalKinds.Unlock()
	var buf bytes.Buffer
	log.SetOutput(&buf)
	t.Cleanup(func() {
		log.SetOutput(os.Stderr)
		optionalKinds.Lock()
		optionalKinds.now = time.Now
		optionalKinds.Unlock()
	})
	return &clock, &buf
}

func kruiseClient(t *testing.T, listErr *error, calls *int) *Client {
	scheme := runtime.NewScheme()
	_ = kruiserolloutv1beta1.AddToScheme(scheme)
	_ = openkruisev1alpha1.AddToScheme(scheme)
	cl := fake.NewClientBuilder().WithScheme(scheme).WithInterceptorFuncs(interceptor.Funcs{
		List: func(ctx context.Context, c client.WithWatch, l client.ObjectList, opts ...client.ListOption) error {
			*calls++
			if *listErr != nil {
				return *listErr
			}
			return c.List(ctx, l, opts...)
		},
	}).Build()
	return &Client{client: cl}
}

func TestOpenKruiseAbsentIsQuietAndRechecked(t *testing.T) {
	clock, buf := resetOptionalKinds(t)
	var listErr error = &meta.NoKindMatchError{GroupKind: schema.GroupKind{Group: "rollouts.kruise.io", Kind: "Rollout"}}
	calls := 0
	c := kruiseClient(t, &listErr, &calls)
	ctx := context.Background()

	for i := 0; i < 3; i++ {
		l, err := c.GetKruiseRolloutsAllNamespaces(ctx)
		if err != nil || l == nil || len(l.Items) != 0 {
			t.Fatalf("absent kind: want empty list and nil error, got %v, %v", l, err)
		}
		if l, err := c.GetKruiseRollouts(ctx, "ns"); err != nil || len(l.Items) != 0 {
			t.Fatalf("namespaced absent: %v, %v", l, err)
		}
	}
	if calls != 1 {
		t.Errorf("cluster probed %d times within the recheck window, want 1", calls)
	}
	if n := strings.Count(buf.String(), "KruiseRollout is not installed"); n != 1 {
		t.Errorf("logged %d times, want once: %q", n, buf.String())
	}

	// Recheck after the interval; still absent keeps quiet.
	*clock = clock.Add(optionalKindRecheck + time.Second)
	if _, err := c.GetKruiseRolloutsAllNamespaces(ctx); err != nil || calls != 2 {
		t.Fatalf("recheck: err=%v calls=%d", err, calls)
	}
	if n := strings.Count(buf.String(), "not installed"); n != 1 {
		t.Errorf("re-detection logged again: %q", buf.String())
	}

	// Installed later: next recheck reads for real.
	listErr = nil
	*clock = clock.Add(optionalKindRecheck + time.Second)
	if _, err := c.GetKruiseRolloutsAllNamespaces(ctx); err != nil {
		t.Fatalf("after install: %v", err)
	}
	if !strings.Contains(buf.String(), "now installed") {
		t.Errorf("no install log: %q", buf.String())
	}
}

func TestOpenKruiseRolloutTestsAbsentQuiet(t *testing.T) {
	_, buf := resetOptionalKinds(t)
	var listErr error = errors.NewNotFound(schema.GroupResource{Group: "kuberik.com", Resource: "rollouttests"}, "")
	calls := 0
	c := kruiseClient(t, &listErr, &calls)
	l, err := c.GetRolloutTests(context.Background(), "")
	if err != nil || l == nil || len(l.Items) != 0 {
		t.Fatalf("got %v, %v", l, err)
	}
	if strings.Count(buf.String(), "RolloutTest is not installed") != 1 {
		t.Errorf("log: %q", buf.String())
	}
}

func TestOpenKruisePresentUnchangedAndRealErrorsSurface(t *testing.T) {
	_, buf := resetOptionalKinds(t)
	var listErr error
	calls := 0
	c := kruiseClient(t, &listErr, &calls)
	ctx := context.Background()
	if err := c.client.Create(ctx, &kruiserolloutv1beta1.Rollout{ObjectMeta: metav1.ObjectMeta{Name: "b", Namespace: "x"}}); err != nil {
		t.Fatal(err)
	}
	if err := c.client.Create(ctx, &kruiserolloutv1beta1.Rollout{ObjectMeta: metav1.ObjectMeta{Name: "a", Namespace: "x"}}); err != nil {
		t.Fatal(err)
	}
	l, err := c.GetKruiseRolloutsAllNamespaces(ctx)
	if err != nil || len(l.Items) != 2 || l.Items[0].Name != "a" {
		t.Fatalf("present: %v, %v", l, err)
	}
	listErr = errors.NewForbidden(schema.GroupResource{Resource: "rollouts"}, "", nil)
	if _, err := c.GetKruiseRolloutsAllNamespaces(ctx); err == nil {
		t.Fatal("forbidden must surface")
	}
	if buf.Len() != 0 {
		t.Errorf("unexpected log: %q", buf.String())
	}
}
