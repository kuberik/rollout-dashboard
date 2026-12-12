package main

import (
	"context"
	"encoding/json"
	"net/http"
	"sort"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	envv1alpha1 "github.com/kuberik/environment-controller/api/v1alpha1"
	"github.com/kuberik/rollout-dashboard/pkg/auth"
	"github.com/kuberik/rollout-dashboard/pkg/kubernetes"
	"log"
)

// fleetFactsTTL is how long this cluster's own facts are reused. They are the
// same for every caller (versions, nodes, Flux state), so one entry serves all.
const fleetFactsTTL = 60 * time.Second

var spokeFleetCache = newSWRCache[map[string]json.RawMessage](spokeDataTTL, spokeColdGrace, spokeRefreshTimeout)

var fleetFanout = fanoutSpec{
	path:       "/api/fleet/clusters",
	cache:      func() *swrCache[map[string]json.RawMessage] { return spokeFleetCache },
	mergedKeys: []string{"fleetClusters"},
}

// factsCache memoises one cluster's facts for fleetFactsTTL. The read runs
// under the lock so a burst of requests costs one set of reads.
type factsCache struct {
	mu   sync.Mutex
	at   time.Time
	val  kubernetes.FleetFacts
	have bool
}

func (fc *factsCache) get(now time.Time, read func() kubernetes.FleetFacts) kubernetes.FleetFacts {
	fc.mu.Lock()
	defer fc.mu.Unlock()
	if fc.have && now.Sub(fc.at) < fleetFactsTTL {
		return fc.val
	}
	fc.val, fc.at, fc.have = read(), now, true
	return fc.val
}

var localFleetFacts = &factsCache{}

// fleetItem is one cluster in a leg's "fleetClusters" list ({items:[...]}, the
// shape every fanned-in list shares, so the hub stamps and merges it with the
// same code). The hub reads the cluster name off the source-cluster annotation.
type fleetItem struct {
	Metadata map[string]any `json:"metadata"`
	kubernetes.FleetFacts
}

// fleetClusterOut is one cluster in the response; the same fields the
// dashboard's mock serves, minus what a cluster cannot say.
type fleetClusterOut struct {
	Name          string `json:"name"`
	K8s           string `json:"k8s,omitempty"`
	Flux          string `json:"flux,omitempty"`
	FluxSuspended *bool  `json:"fluxSuspended,omitempty"`
	Kuberik       string `json:"kuberik,omitempty"`
	// KuberikLatest is the newest controller version among the clusters, only
	// when every reported version is a semantic version.
	KuberikLatest string   `json:"kuberikLatest,omitempty"`
	Nodes         *int     `json:"nodes,omitempty"`
	Region        string   `json:"region,omitempty"`
	Provider      string   `json:"provider,omitempty"`
	LastContact   string   `json:"lastContact,omitempty"`
	Unavailable   []string `json:"unavailable,omitempty"`
}

// handleFleetClusters serves GET /api/fleet/clusters: per cluster (the hub,
// then every spoke the hub discovers) its Kubernetes version, Flux version
// and suspended state, kuberik controller version, node count, region and
// last successful read. Fields a cluster cannot supply are omitted. A spoke
// that does not answer is absent here and named in clusterErrors, as on every
// fanned-in route. The caller must be able to see at least one namespace.
func handleFleetClusters(c *gin.Context) {
	k8sClient, ok := getK8sReadClient(c)
	if !ok {
		return
	}
	ctx := c.Request.Context()
	isLeg := c.GetHeader(fanoutHeader) != ""

	envs, err := k8sClient.GetEnvironmentsAllNamespaces(ctx)
	if err != nil {
		if !isLeg {
			log.Printf("Error fetching environments for fleet spoke discovery: %v", err)
		}
		envs = nil
	}
	rollouts, rerr := k8sClient.GetRolloutsAllNamespaces(ctx)
	if rerr != nil {
		log.Printf("Error fetching rollouts for fleet visibility: %v", rerr)
		writeUpstreamError(c, "Failed to fetch fleet clusters", rerr)
		return
	}
	nsSet := map[string]struct{}{}
	for _, r := range rollouts.Items {
		nsSet[r.Namespace] = struct{}{}
	}
	if envs != nil {
		for _, e := range envs.Items {
			nsSet[e.Namespace] = struct{}{}
		}
	}
	namespaces := make([]string, 0, len(nsSet))
	for ns := range nsSet {
		namespaces = append(namespaces, ns)
	}
	allowedNS, err := kubernetes.AllowedNamespaces(c, namespaces)
	if err != nil {
		log.Printf("Error checking namespace visibility: %v", err)
		writeUpstreamError(c, "Failed to check namespace visibility", err)
		return
	}
	if envs != nil {
		envs.Items = kubernetes.FilterByNamespace(envs.Items, func(e envv1alpha1.Environment) string { return e.Namespace }, allowedNS)
	}
	// Cluster facts are not namespaced; a signed-in caller who may list rollouts
	// nowhere gets none. No identity = the trusted service-account identity.
	sees := auth.GetIdentityFromContext(c) == nil
	for _, ok := range allowedNS {
		sees = sees || ok
	}
	items := []fleetItem{}
	if sees {
		facts := localFleetFacts.get(time.Now(), func() kubernetes.FleetFacts {
			rctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
			defer cancel()
			return k8sClient.ReadFleetFacts(rctx, time.Now())
		})
		items = append(items, fleetItem{Metadata: map[string]any{}, FleetFacts: facts})
	}
	list := gin.H{"items": items}
	if isLeg {
		c.JSON(http.StatusOK, gin.H{"fleetClusters": list})
		return
	}

	localURL := localDashboardURL(c)
	token := auth.GetTokenFromContext(c)
	localData := map[string]json.RawMessage{"fleetClusters": marshalToRaw(list)}
	var envsJSON json.RawMessage
	if envs != nil {
		envsJSON = marshalToRaw(envs)
	}
	merged, _, clusterErrors, _ := fanOut(ctx, fleetFanout, localData, envsJSON, localURL, token)

	response := gin.H{"clusters": fleetClustersFromMerged(merged["fleetClusters"])}
	if len(clusterErrors) > 0 {
		response["clusterErrors"] = clusterErrors
	}
	c.JSON(http.StatusOK, response)
}

// fleetClustersFromMerged flattens the merged, source-stamped items into the
// response list (hub first, then spokes by name) and fills kuberikLatest.
func fleetClustersFromMerged(raw json.RawMessage) []fleetClusterOut {
	var list struct {
		Items []struct {
			Metadata struct {
				Annotations map[string]string `json:"annotations"`
			} `json:"metadata"`
			kubernetes.FleetFacts
		} `json:"items"`
	}
	_ = json.Unmarshal(raw, &list)
	out := make([]fleetClusterOut, 0, len(list.Items))
	var versions []string
	for _, it := range list.Items {
		f := it.FleetFacts
		out = append(out, fleetClusterOut{
			Name: it.Metadata.Annotations[sourceClusterAnnotation],
			K8s:  f.K8s, Flux: f.Flux, FluxSuspended: f.FluxSuspended, Kuberik: f.Kuberik,
			Nodes: f.Nodes, Region: f.Region, Provider: f.Provider, LastContact: f.LastContact, Unavailable: f.Unavailable,
		})
		if f.Kuberik != "" {
			versions = append(versions, f.Kuberik)
		}
	}
	if latest := kubernetes.NewestSemver(versions); latest != "" {
		for i := range out {
			if out[i].Kuberik != "" {
				out[i].KuberikLatest = latest
			}
		}
	}
	if len(out) > 1 {
		sort.SliceStable(out[1:], func(i, j int) bool { return out[1+i].Name < out[1+j].Name })
	}
	return out
}
