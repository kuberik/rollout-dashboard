// Package delivery turns Rollout status.history into the delivery figures
// behind GET /api/stats/delivery: deploys, failures, rollbacks and time to
// healthy, per environment tier, per UTC day and per 6-hour slot.
//
// Everything here is a count of what the cluster actually recorded. A Rollout
// keeps only its newest spec.versionHistoryLimit entries (default 10), so a
// busy rollout's history can be shorter than the window asked for; Coverage
// reports that honestly instead of padding the window.
package delivery

import (
	"math"
	"sort"
	"strings"
	"time"

	rolloutv1alpha1 "github.com/kuberik/rollout-controller/api/v1alpha1"
)

// DefaultHistoryLimit is the controller's default for spec.versionHistoryLimit.
const DefaultHistoryLimit = 10

// SlotHours is the width of a slot.
const SlotHours = 6

var tierOrder = []string{"dev", "test", "staging", "prod"}

// foldInto is where a rollout whose environment label matches no tier is
// counted (the same rule the dashboard's mock uses), so the tiers shown and
// the counts agree.
const foldInto = "staging"

// EnvOf is the tier of a rollout's `environment` label: prod-eu-west and
// production count as prod.
func EnvOf(label string) string {
	e := strings.ToLower(label)
	for _, t := range tierOrder {
		if e == t || strings.HasPrefix(e, t+"-") || (t == "prod" && strings.HasPrefix(e, "prod")) {
			return t
		}
	}
	return foldInto
}

func tierRank(e string) int {
	for i, t := range tierOrder {
		if t == e {
			return i
		}
	}
	return len(tierOrder)
}

// Event is one history entry reduced to what the figures need.
type Event struct {
	T          time.Time
	Env        string
	Failed     bool
	RolledBack bool
	// HealthyMin: deploy to the bake succeeding (bakeEndTime - timestamp).
	HealthyMin *float64
	// RecoverMin: a failed entry to the next newer Succeeded entry.
	RecoverMin *float64
}

// Source is what one rollout contributes.
type Source struct {
	Env    string
	Events []Event
	// CoveredFrom is the oldest instant this rollout's history is complete
	// from: zero when the history is not truncated (it reaches back to the
	// rollout's creation), else the timestamp of its oldest kept entry.
	CoveredFrom time.Time
}

func isRollback(h rolloutv1alpha1.DeploymentHistoryEntry) bool {
	return h.DeployKind == rolloutv1alpha1.DeployKindAutoRollback || h.RollbackOf != nil
}

func bake(h rolloutv1alpha1.DeploymentHistoryEntry) string {
	if h.BakeStatus == nil {
		return ""
	}
	return *h.BakeStatus
}

// FromRollout reduces one Rollout's status.history.
func FromRollout(r *rolloutv1alpha1.Rollout) Source {
	env := EnvOf(r.Labels["environment"])
	hist := append([]rolloutv1alpha1.DeploymentHistoryEntry(nil), r.Status.History...)
	sort.SliceStable(hist, func(i, j int) bool { return hist[i].Timestamp.Time.Before(hist[j].Timestamp.Time) }) // oldest first
	limit := DefaultHistoryLimit
	if r.Spec.VersionHistoryLimit != nil {
		limit = int(*r.Spec.VersionHistoryLimit)
	}
	src := Source{Env: env}
	if len(hist) > 0 && len(hist) >= limit {
		src.CoveredFrom = hist[0].Timestamp.Time
	}
	for i, h := range hist {
		ev := Event{T: h.Timestamp.Time, Env: env}
		switch {
		case bake(h) == "Failed":
			ev.Failed = true
			for _, n := range hist[i+1:] {
				if bake(n) == "Succeeded" && n.Timestamp.Time.After(h.Timestamp.Time) {
					m := n.Timestamp.Time.Sub(h.Timestamp.Time).Minutes()
					ev.RecoverMin = &m
					break
				}
			}
		case isRollback(h):
			ev.RolledBack = true
		}
		if bake(h) == "Succeeded" && h.BakeEndTime != nil && !h.BakeEndTime.Time.Before(h.Timestamp.Time) {
			m := h.BakeEndTime.Sub(h.Timestamp.Time).Minutes()
			ev.HealthyMin = &m
		}
		src.Events = append(src.Events, ev)
	}
	return src
}

// EnvBucket is one environment's figures inside a day or slot.
type EnvBucket struct {
	Deploys        int      `json:"deploys"`
	Failed         int      `json:"failed"`
	RolledBack     int      `json:"rolledBack"`
	HealthyMinutes *float64 `json:"healthyMinutes,omitempty"`
}

// Day is one UTC day. LeadMinutes (merge to prod) is deliberately not a field
// here: it exists only when GitHub data is available for the caller.
type Day struct {
	Date           string               `json:"date"`
	StartMs        int64                `json:"startMs"`
	Deploys        int                  `json:"deploys"`
	Failed         int                  `json:"failed"`
	RolledBack     int                  `json:"rolledBack"`
	LeadMinutes    *float64             `json:"leadMinutes,omitempty"`
	RecoverMinutes *float64             `json:"recoverMinutes"`
	HealthyMinutes *float64             `json:"healthyMinutes,omitempty"`
	ByEnv          map[string]EnvBucket `json:"byEnv"`
}

// Slot is one 6-hour UTC window.
type Slot struct {
	StartMs        int64                `json:"startMs"`
	EndMs          int64                `json:"endMs"`
	Deploys        int                  `json:"deploys"`
	Failed         int                  `json:"failed"`
	RolledBack     int                  `json:"rolledBack"`
	HealthyMinutes *float64             `json:"healthyMinutes,omitempty"`
	ByEnv          map[string]EnvBucket `json:"byEnv"`
}

// Stats is the response body of GET /api/stats/delivery.
type Stats struct {
	Now string `json:"now"`
	// From and To are the window the figures actually cover: From is the
	// window start, or later when a rollout's history was cut by its
	// versionHistoryLimit. Shorter than the days asked for = partial history.
	From  string   `json:"from"`
	To    string   `json:"to"`
	Envs  []string `json:"envs"`
	Days  []Day    `json:"days"`
	Slots []Slot   `json:"slots"`
}

func median(xs []float64) *float64 {
	if len(xs) == 0 {
		return nil
	}
	s := append([]float64(nil), xs...)
	sort.Float64s(s)
	m := len(s) / 2
	v := s[m]
	if len(s)%2 == 0 {
		v = (s[m-1] + s[m]) / 2
	}
	v = math.Max(1, math.Round(v))
	return &v
}

type acc struct {
	deploys, failed, rolled int
	healthy, recover        []float64
}

func (a *acc) add(e Event) {
	a.deploys++
	if e.Failed {
		a.failed++
	}
	if e.RolledBack {
		a.rolled++
	}
	if e.HealthyMin != nil {
		a.healthy = append(a.healthy, *e.HealthyMin)
	}
	if e.RecoverMin != nil {
		a.recover = append(a.recover, *e.RecoverMin)
	}
}

func (a *acc) bucket() EnvBucket {
	return EnvBucket{Deploys: a.deploys, Failed: a.failed, RolledBack: a.rolled, HealthyMinutes: median(a.healthy)}
}

// Envs lists the tiers present in tier order.
func Envs(present map[string]bool) []string {
	out := make([]string, 0, len(present))
	for e := range present {
		out = append(out, e)
	}
	sort.Slice(out, func(i, j int) bool {
		if ri, rj := tierRank(out[i]), tierRank(out[j]); ri != rj {
			return ri < rj
		}
		return out[i] < out[j]
	})
	return out
}

func startOfDay(t time.Time) time.Time {
	t = t.UTC()
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

// Compute buckets events into `days` UTC days (oldest first, the last one
// today) and into 6-hour slots over the same window. coveredFrom is the
// latest CoveredFrom of any rollout (zero when none was truncated).
func Compute(events []Event, envs []string, coveredFrom, now time.Time, days int) Stats {
	if days < 1 {
		days = 14
	}
	if days > 60 {
		days = 60
	}
	now = now.UTC()
	first := startOfDay(now).AddDate(0, 0, -(days - 1))
	end := startOfDay(now).AddDate(0, 0, 1)
	from := first
	if coveredFrom.After(from) {
		from = coveredFrom.UTC()
	}

	dayN := days
	slotN := days * 24 / SlotHours
	dayAcc := make([]acc, dayN)
	dayEnv := make([]map[string]*acc, dayN)
	slotAcc := make([]acc, slotN)
	slotEnv := make([]map[string]*acc, slotN)
	for i := range dayEnv {
		dayEnv[i] = map[string]*acc{}
	}
	for i := range slotEnv {
		slotEnv[i] = map[string]*acc{}
	}
	for _, e := range events {
		t := e.T.UTC()
		if t.Before(first) || !t.Before(end) {
			continue
		}
		di := int(t.Sub(first) / (24 * time.Hour))
		si := int(t.Sub(first) / (SlotHours * time.Hour))
		dayAcc[di].add(e)
		slotAcc[si].add(e)
		for _, ms := range []map[string]*acc{dayEnv[di], slotEnv[si]} {
			a := ms[e.Env]
			if a == nil {
				a = &acc{}
				ms[e.Env] = a
			}
			a.add(e)
		}
	}
	envBuckets := func(m map[string]*acc) map[string]EnvBucket {
		out := make(map[string]EnvBucket, len(envs))
		for _, e := range envs {
			if a := m[e]; a != nil {
				out[e] = a.bucket()
			} else {
				out[e] = EnvBucket{}
			}
		}
		return out
	}
	st := Stats{
		Now:  now.Format(time.RFC3339),
		From: from.Format(time.RFC3339),
		To:   now.Format(time.RFC3339),
		Envs: envs, Days: make([]Day, dayN), Slots: make([]Slot, slotN),
	}
	for i := 0; i < dayN; i++ {
		d := first.AddDate(0, 0, i)
		a := &dayAcc[i]
		st.Days[i] = Day{
			Date: d.Format("2006-01-02"), StartMs: d.UnixMilli(),
			Deploys: a.deploys, Failed: a.failed, RolledBack: a.rolled,
			RecoverMinutes: median(a.recover), HealthyMinutes: median(a.healthy),
			ByEnv: envBuckets(dayEnv[i]),
		}
	}
	for i := 0; i < slotN; i++ {
		s := first.Add(time.Duration(i*SlotHours) * time.Hour)
		a := &slotAcc[i]
		st.Slots[i] = Slot{
			StartMs: s.UnixMilli(), EndMs: s.Add(SlotHours * time.Hour).UnixMilli(),
			Deploys: a.deploys, Failed: a.failed, RolledBack: a.rolled,
			HealthyMinutes: median(a.healthy), ByEnv: envBuckets(slotEnv[i]),
		}
	}
	return st
}
