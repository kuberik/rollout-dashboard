package main

import (
	"encoding/json"
	"log"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	envv1alpha1 "github.com/kuberik/environment-controller/api/v1alpha1"
	rolloutv1alpha1 "github.com/kuberik/rollout-controller/api/v1alpha1"
	"github.com/kuberik/rollout-dashboard/pkg/auth"
	"github.com/kuberik/rollout-dashboard/pkg/delivery"
	"github.com/kuberik/rollout-dashboard/pkg/kubernetes"
)

// spokeDeliveryCache holds spoke /api/stats/delivery payloads (own cache per
// fan-out path, see fanoutSpec).
var spokeDeliveryCache = newSWRCache[map[string]json.RawMessage](spokeDataTTL, spokeColdGrace, spokeRefreshTimeout)

var deliveryFanout = fanoutSpec{
	path:       "/api/stats/delivery",
	cache:      func() *swrCache[map[string]json.RawMessage] { return spokeDeliveryCache },
	mergedKeys: []string{"deliveryEvents"},
}

// deliveryWire is one item of a fan-out leg's "deliveryEvents" list. The list
// rides the same {items:[...]} merge every other fanned-in list uses, so each
// item carries a (source-stamped) metadata object. Exactly one item per leg is
// a coverage row (Coverage != nil); the rest are history entries.
type deliveryWire struct {
	Metadata   map[string]any `json:"metadata"`
	T          int64          `json:"t,omitempty"`
	Env        string         `json:"env,omitempty"`
	Failed     bool           `json:"failed,omitempty"`
	RolledBack bool           `json:"rolledBack,omitempty"`
	HealthyMin *float64       `json:"healthyMin,omitempty"`
	RecoverMin *float64       `json:"recoverMin,omitempty"`
	Coverage   *struct {
		FromMs int64    `json:"fromMs"`
		Envs   []string `json:"envs"`
	} `json:"coverage,omitempty"`
}

// maxDeliveryDays bounds ?days=; a leg always sends everything its histories hold.
const maxDeliveryDays = 60

// handleDeliveryStats serves GET /api/stats/delivery?days=14: deploys,
// failures, rollbacks and time to healthy per environment tier, per UTC day
// and per 6-hour slot, counted from the status.history of the Rollouts the
// caller may see (the same namespace visibility GET /api/rollouts applies),
// across the hub and its spokes.
//
// `from`/`to` are the window actually covered: a Rollout keeps only its
// newest spec.versionHistoryLimit entries, so the window can be shorter than
// `days`. leadMinutes (merge to prod) is not served: it needs commit times
// from GitHub for the caller and is omitted until that exists.
func handleDeliveryStats(c *gin.Context) {
	k8sClient, ok := getK8sReadClient(c)
	if !ok {
		return
	}
	ctx := c.Request.Context()
	isLeg := c.GetHeader(fanoutHeader) != ""

	days := 14
	if v := c.Query("days"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid days", "details": "days must be a positive integer"})
			return
		}
		days = min(n, maxDeliveryDays)
	}

	rollouts, err := k8sClient.GetRolloutsAllNamespaces(ctx)
	if err != nil {
		log.Printf("Error fetching rollouts for delivery stats: %v", err)
		writeUpstreamError(c, "Failed to fetch delivery stats", err)
		return
	}
	var envs *envv1alpha1.EnvironmentList
	if !isLeg {
		if envs, err = k8sClient.GetEnvironmentsAllNamespaces(ctx); err != nil {
			log.Printf("Error fetching environments for delivery-stats spoke discovery: %v", err)
			envs = nil
		}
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
	rollouts.Items = kubernetes.FilterByNamespace(rollouts.Items, func(r rolloutv1alpha1.Rollout) string { return r.Namespace }, allowedNS)
	if envs != nil {
		envs.Items = kubernetes.FilterByNamespace(envs.Items, func(e envv1alpha1.Environment) string { return e.Namespace }, allowedNS)
	}

	items := deliveryLegItems(rollouts.Items)
	list := gin.H{"items": items}
	if isLeg {
		c.JSON(http.StatusOK, gin.H{"deliveryEvents": list})
		return
	}

	localURL := localDashboardURL(c)
	token := auth.GetTokenFromContext(c)
	localData := map[string]json.RawMessage{"deliveryEvents": marshalToRaw(list)}
	var envsJSON json.RawMessage
	if envs != nil {
		envsJSON = marshalToRaw(envs)
	}
	merged, clusters, clusterErrors, _ := fanOut(ctx, deliveryFanout, localData, envsJSON, localURL, token)

	stats := deliveryStatsFromItems(merged["deliveryEvents"], time.Now(), days)
	response := gin.H{
		"now": stats.Now, "from": stats.From, "to": stats.To,
		"envs": stats.Envs, "days": stats.Days, "slots": stats.Slots,
	}
	if len(clusters) > 0 {
		response["clusters"] = clusters
	}
	if len(clusterErrors) > 0 {
		response["clusterErrors"] = clusterErrors
	}
	c.JSON(http.StatusOK, response)
}

// deliveryLegItems is this cluster's contribution: one item per history entry
// plus the coverage row.
func deliveryLegItems(rollouts []rolloutv1alpha1.Rollout) []deliveryWire {
	items := []deliveryWire{}
	present := map[string]bool{}
	var covered time.Time
	for i := range rollouts {
		src := delivery.FromRollout(&rollouts[i])
		present[src.Env] = true
		if src.CoveredFrom.After(covered) {
			covered = src.CoveredFrom
		}
		for _, e := range src.Events {
			items = append(items, deliveryWire{
				Metadata: map[string]any{}, T: e.T.UnixMilli(), Env: e.Env,
				Failed: e.Failed, RolledBack: e.RolledBack, HealthyMin: e.HealthyMin, RecoverMin: e.RecoverMin,
			})
		}
	}
	cov := deliveryWire{Metadata: map[string]any{}}
	cov.Coverage = &struct {
		FromMs int64    `json:"fromMs"`
		Envs   []string `json:"envs"`
	}{Envs: delivery.Envs(present)}
	if !covered.IsZero() {
		cov.Coverage.FromMs = covered.UnixMilli()
	}
	return append(items, cov)
}

// deliveryStatsFromItems folds the merged hub+spoke items into the response.
func deliveryStatsFromItems(raw json.RawMessage, now time.Time, days int) delivery.Stats {
	var list struct {
		Items []deliveryWire `json:"items"`
	}
	_ = json.Unmarshal(raw, &list)
	var events []delivery.Event
	present := map[string]bool{}
	var covered time.Time
	for _, it := range list.Items {
		if it.Coverage != nil {
			for _, e := range it.Coverage.Envs {
				present[e] = true
			}
			if it.Coverage.FromMs > 0 {
				if t := time.UnixMilli(it.Coverage.FromMs); t.After(covered) {
					covered = t
				}
			}
			continue
		}
		events = append(events, delivery.Event{
			T: time.UnixMilli(it.T), Env: it.Env, Failed: it.Failed, RolledBack: it.RolledBack,
			HealthyMin: it.HealthyMin, RecoverMin: it.RecoverMin,
		})
	}
	return delivery.Compute(events, delivery.Envs(present), covered, now, days)
}
