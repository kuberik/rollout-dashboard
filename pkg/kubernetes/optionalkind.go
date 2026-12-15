package kubernetes

import (
	"log"
	"sync"
	"time"
)

// optionalKindRecheck is how long a kind found absent stays assumed absent
// before the next list probes the cluster again, so installing OpenKruise
// later is picked up without a restart.
const optionalKindRecheck = 5 * time.Minute

// optionalKinds remembers which optional kinds (OpenKruise Rollout and
// RolloutTest) a cluster does not serve, so an absent CRD is not an error on
// every poll. Keyed by cluster host + kind; the state is shared across Client
// copies.
var optionalKinds = struct {
	sync.Mutex
	absentUntil map[string]time.Time
	now         func() time.Time
}{absentUntil: map[string]time.Time{}, now: time.Now}

// listOptional runs list for an optional kind. When the kind's CRD is absent
// it returns absent=true and a nil error: the caller returns an empty list.
// The absence is logged once, and list is skipped until the recheck interval
// passes. Any other error is returned unchanged.
func (c *Client) listOptional(kind string, list func() error) (absent bool, err error) {
	host := ""
	if c.config != nil {
		host = c.config.Host
	}
	key := host + "|" + kind

	optionalKinds.Lock()
	until, known := optionalKinds.absentUntil[key]
	now := optionalKinds.now()
	optionalKinds.Unlock()
	if known && now.Before(until) {
		return true, nil
	}

	err = list()
	optionalKinds.Lock()
	defer optionalKinds.Unlock()
	if err == nil {
		if known {
			log.Printf("%s is now installed; reading it again", kind)
		}
		delete(optionalKinds.absentUntil, key)
		return false, nil
	}
	if !IsCRDNotInstalled(err) {
		return false, err
	}
	if !known {
		log.Printf("%s is not installed on this cluster (%v); treating it as empty, rechecking every %s", kind, err, optionalKindRecheck)
	}
	optionalKinds.absentUntil[key] = optionalKinds.now().Add(optionalKindRecheck)
	return true, nil
}
