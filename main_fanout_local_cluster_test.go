package main

import "testing"

// The hub's own cluster leads the /api/rollouts clusters list, named as its
// rollouts are stamped, so the frontend can join rollouts to it.
func TestWithLocalCluster_HubLeadsSpokes(t *testing.T) {
	t.Setenv("CLUSTER_NAME", "prod")
	got := withLocalCluster([]ClusterInfo{{URL: "https://dev.example", Name: "dev"}}, "https://hub.example")
	if len(got) != 2 || got[0].Name != "prod" || got[0].URL != "https://hub.example" || got[1].Name != "dev" {
		t.Fatalf("clusters = %+v", got)
	}
}

func TestWithLocalCluster_NoSpokesStillListsTheHub(t *testing.T) {
	t.Setenv("CLUSTER_NAME", "prod")
	got := withLocalCluster(nil, "https://hub.example")
	if len(got) != 1 || got[0].Name != "prod" {
		t.Fatalf("clusters = %+v", got)
	}
}

func TestWithLocalCluster_NoDuplicateWhenASpokeSharesTheName(t *testing.T) {
	t.Setenv("CLUSTER_NAME", "prod")
	got := withLocalCluster([]ClusterInfo{{URL: "https://x", Name: "prod"}, {URL: "https://d", Name: "dev"}}, "https://hub.example")
	if len(got) != 2 || got[0].URL != "https://hub.example" {
		t.Fatalf("clusters = %+v", got)
	}
}
