/**
 * ONE reactive memo per page-level derivation, shared by every consumer (perf, ci3-perf).
 *
 * Why: `classifyChanges(hs)` and `changesPage(hs)` are pure over the fleet source, but each `$derived(plumbOf(...))` / `$derived(changesPage(...))`
 * in the Changes components ran its own copy (derivation-scope.ts only dedupes inside ONE call), so the ~0.7 s classification ran four times on
 * the stress fleet. A module-level `$derived` is created outside any component (unowned) and is read by every consumer: it re-runs once when
 * anything it read changes, and each consumer subscribes to it, so reactivity is exactly what it was.
 *
 * The three HomeStates are created eagerly: a derived created inside another derived would be owned by it and destroyed when it re-runs.
 * Outside a tracking context (unit tests, plain callers) there is nothing to share a subscription with, so `raw` runs as before, never a stale value.
 */
import type { HomeState } from '$lib/components/home/sketch/home-data';

export function sharedByState<T>(raw: (hs: HomeState) => T): (hs: HomeState) => T {
	/* the server build evaluates `$derived.by` where it is declared, i.e. while the importing module is still loading (a circular import then
	   reads a binding that is not initialised yet); the client build is lazy. `ready` keeps the declaration inert in both: the server never reads these
	   (`$effect.tracking()` is false there) and the client first reads them at render, after the flag is up. */
	let ready = false;
	const incident = $derived.by(() => (ready ? raw('incident') : (undefined as T)));
	const calm = $derived.by(() => (ready ? raw('calm') : (undefined as T)));
	const quiet = $derived.by(() => (ready ? raw('quiet') : (undefined as T)));
	ready = true;
	return (hs) => ($effect.tracking() ? (hs === 'calm' ? calm : hs === 'quiet' ? quiet : incident) : raw(hs));
}
