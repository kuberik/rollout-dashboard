package auth

import (
	"errors"
	"os"
	"strconv"
	"sync/atomic"
)

// Writes without sign-in.
//
// Without sign-in every request runs as the dashboard's service account, so
// anyone who can reach the dashboard would act with that account's rights.
// Reads stay open (that is what an unauthenticated dashboard is for); every
// mutating action is refused unless the operator opts in with
// ALLOW_ANONYMOUS_WRITES=true (chart value dashboard.allowAnonymous).

// AnonymousWritesEnv names the opt-in environment variable.
const AnonymousWritesEnv = "ALLOW_ANONYMOUS_WRITES"

// ErrAnonymousWritesDisabled means the request would change the cluster as
// the service account while sign-in is off and anonymous writes are not
// allowed.
var ErrAnonymousWritesDisabled = errors.New("the dashboard is read-only: sign-in is not configured and anonymous writes are off (set ALLOW_ANONYMOUS_WRITES=true, chart value dashboard.allowAnonymous, to allow them)")

var anonymousWrites atomic.Bool

// AnonymousWritesAllowed reports whether a request without a signed-in user
// may change the cluster as the service account. Only meaningful while
// sign-in is off: with sign-in every write runs as the verified user.
func AnonymousWritesAllowed() bool { return anonymousWrites.Load() }

// SetAnonymousWritesAllowed is for startup and tests.
func SetAnonymousWritesAllowed(on bool) { anonymousWrites.Store(on) }

// AnonymousWritesFromEnv reads ALLOW_ANONYMOUS_WRITES. Unset or anything
// strconv.ParseBool does not read as true means off.
func AnonymousWritesFromEnv() bool {
	on, err := strconv.ParseBool(os.Getenv(AnonymousWritesEnv))
	return err == nil && on
}

// ReadOnly reports whether this request may not write: sign-in is off, no
// identity is attached and anonymous writes are not allowed.
func ReadOnly(id *Identity) bool {
	return id == nil && !Enabled() && !AnonymousWritesAllowed()
}
