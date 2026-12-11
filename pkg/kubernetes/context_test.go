package kubernetes

import (
	"errors"
	"reflect"
	"testing"

	"github.com/kuberik/rollout-dashboard/pkg/auth"
)

func TestGetWriteClientRefusesMissingIdentityWhenSignInOn(t *testing.T) {
	auth.SetEnabled(true)
	t.Cleanup(func() { auth.SetEnabled(false) })

	// A raw token alone is not an identity: only the middleware's verified
	// identity may reach Kubernetes, and never as the service account.
	c := newTestGinContext(t, "")
	c.Set(auth.TokenContextKey, "unverified-token")
	if _, err := GetWriteClient(c); !errors.Is(err, auth.ErrUnauthenticated) {
		t.Fatalf("err = %v, want ErrUnauthenticated", err)
	}
}

func TestRestConfigImpersonating(t *testing.T) {
	base, err := baseRestConfig()
	if err != nil {
		t.Skipf("no in-cluster config or kubeconfig: %v", err)
	}
	id := auth.Identity{Username: "alice@example.com", Groups: []string{"team-a"}}
	cfg, err := restConfigImpersonating(id)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Impersonate.UserName != id.Username || !reflect.DeepEqual(cfg.Impersonate.Groups, id.Groups) {
		t.Fatalf("impersonate = %+v, want %+v", cfg.Impersonate, id)
	}
	if cfg.Host != base.Host || cfg.BearerToken != base.BearerToken || cfg.BearerTokenFile != base.BearerTokenFile {
		t.Fatal("impersonating config must keep the service account's own credentials")
	}
	if base.Impersonate.UserName != "" {
		t.Fatal("base config was mutated")
	}
}
