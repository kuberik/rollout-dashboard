package kubernetes

import (
	"errors"
	"sync/atomic"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestCanReadKind_NoIdentityAllowsWithoutReview(t *testing.T) {
	var n int32
	t.Cleanup(SetKindPermissionCheckForTest(func(*gin.Context, KindRef, string, string) (bool, error) {
		atomic.AddInt32(&n, 1)
		return false, nil
	}))
	ok, err := CanReadKind(newTestGinContext(t, ""), KindKustomization, "list", "ns")
	if err != nil || !ok || n != 0 {
		t.Fatalf("ok=%v err=%v reviews=%d, want allowed with no review", ok, err, n)
	}
}

func TestCanReadKind_CachedPerKindVerbNamespaceUser(t *testing.T) {
	var n int32
	t.Cleanup(SetKindPermissionCheckForTest(func(_ *gin.Context, k KindRef, _, _ string) (bool, error) {
		atomic.AddInt32(&n, 1)
		return k == KindKustomization, nil
	}))
	c := newTestGinContext(t, "bob")
	for i := 0; i < 3; i++ {
		if ok, _ := CanReadKind(c, KindKustomization, "list", "a"); !ok {
			t.Fatal("kustomizations should be allowed")
		}
		if ok, _ := CanReadKind(c, KindReleaseSource, "list", "a"); ok {
			t.Fatal("releasesources should be denied")
		}
	}
	if n != 2 {
		t.Fatalf("reviews = %d, want 2 (one per kind, repeats cached)", n)
	}
	CanReadKind(c, KindKustomization, "get", "a")
	CanReadKind(c, KindKustomization, "list", "b")
	CanReadKind(newTestGinContext(t, "eve"), KindKustomization, "list", "a")
	if n != 5 {
		t.Fatalf("reviews = %d, want 5 (verb, namespace and user each key separately)", n)
	}
}

func TestFilterListByKind_DropsDeniedNamespaces(t *testing.T) {
	t.Cleanup(SetKindPermissionCheckForTest(func(_ *gin.Context, _ KindRef, _, ns string) (bool, error) {
		if ns == "broken" {
			return false, errors.New("ssar down")
		}
		return ns == "a", nil
	}))
	type obj struct{ ns string }
	items := []obj{{"a"}, {"b"}, {"a"}, {"broken"}}
	got := FilterListByKind(newTestGinContext(t, "bob"), KindHealthCheck, items, func(o obj) string { return o.ns })
	if len(got) != 2 || got[0].ns != "a" || got[1].ns != "a" {
		t.Fatalf("got %v, want only namespace a (denied and errored namespaces hidden)", got)
	}
	all := FilterListByKind(newTestGinContext(t, ""), KindHealthCheck, items, func(o obj) string { return o.ns })
	if len(all) != 4 {
		t.Fatalf("no identity must not filter, got %v", all)
	}
}

func TestFilterEventsByVisibility_DropsKindsTheUserCannotList(t *testing.T) {
	withFakeChecker(t, func(*gin.Context, string) (bool, error) { return true, nil })
	t.Cleanup(SetKindPermissionCheckForTest(func(_ *gin.Context, k KindRef, _, _ string) (bool, error) {
		return k != KindKustomization, nil
	}))
	evs := []ChangeEvent{{Kind: "Rollout", Namespace: "a"}, {Kind: "Kustomization", Namespace: "a"}, {Kind: "Environment", Namespace: "a"}}
	got := FilterEventsByVisibility(newTestGinContext(t, "bob"), evs)
	if len(got) != 2 || got[0].Kind != "Rollout" || got[1].Kind != "Environment" {
		t.Fatalf("got %+v, want Kustomization event dropped", got)
	}
}
