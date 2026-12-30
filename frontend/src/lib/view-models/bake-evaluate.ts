/**
 * BAKE EVALUATE — a TypeScript mirror of rollout-controller `pkg/bake` (`Evaluate`, `Length`).
 *
 * A bake stores no state anywhere: a bake is the time since the check last turned Healthy about what it observes, read off ONE
 * HealthCheck's own status (`healthySince`, `lastChangeTime`, `lastEvaluatedTime`, `lastErrorTime`) against the attempt's cutoff. A Pending
 * reading is waited for and nothing is subtracted; the provider restarts `healthySince` when what the check observes changes. The Rollout
 * reconciler, the Kruise step gate and this file all ask the same question; the dashboard asks it to draw meters and deadlines
 * without the controller writing anything for it.
 *
 * It is a faithful port, not a reimplementation: same branches in the same order, strict comparisons everywhere, a missing time is
 * never filled in with `now`. The cases live in `testdata/bake-cases.json`, generated from the Go table tests; `bake-evaluate.test.ts`
 * runs them against this file and rollout-dashboard's `pkg/kubernetes/bake_cases_test.go` runs the SAME file against the Go
 * `Evaluate`, so a drift on either side fails a suite.
 *
 * Differences from Go, all cosmetic: times are epoch ms (a Go Duration is ns, so a scaled length is floored to a whole ms), and the
 * `*Ms` suffixes say so. Everything else (rules, reasons, `Remaining` semantics) is the Go function's.
 */

/** one check's status, times as epoch ms (null/absent: unset) */
export type CheckStatusMs = {
	status?: string | null;
	lastChangeTime?: number | null;
	lastEvaluatedTime?: number | null;
	lastErrorTime?: number | null;
	healthySince?: number | null;
	/** `status.observed.count`: how many objects the check observed (null/absent: the provider does not say) */
	observedCount?: number | null;
	/** `status.observed.filledAt`: when the observed set went from empty to filled (the deadline counts from the later of it and the cutoff) */
	observedFilledAt?: number | null;
	/** `status.message`: the reset is a Pending whose message starts with `RESET_MESSAGE_PREFIX` */
	message?: string | null;
	/** `status.observedRollouts`: for which (deployment, attempt) of each Rollout the check was last reset */
	observedRollouts?: ObservedRolloutMs[] | null;
};

export type ObservedRolloutMs = { namespace: string; name: string; deploymentId: number; attempt: number };

/** who judges a check (a Rollout) and its current try: `history[0].id` and `history[0].attempt` (attempt counts the tries of THAT deployment) */
export type ReaderMs = { namespace: string; name: string; deploymentId: number; attempt: number };

/** the generic HealthCheck reconciler's reset is a Pending status whose message starts with this (pkg/bake.IsReset) */
export const RESET_MESSAGE_PREFIX = 'Re-check for ';

export function isReset(st: CheckStatusMs): boolean {
	return st.status === 'Pending' && (st.message ?? '').startsWith(RESET_MESSAGE_PREFIX);
}

/** pkg/bake.Reader.Fresh: the check was reset for exactly the reader's current (deployment, attempt) and its status is a provider's verdict, not the reset */
export function readerFresh(st: CheckStatusMs, reader: ReaderMs | null | undefined): boolean {
	if (!reader || reader.attempt <= 0 || isReset(st)) return false;
	const e = (st.observedRollouts ?? []).find((o) => o.namespace === reader.namespace && o.name === reader.name);
	return !!e && e.deploymentId === reader.deploymentId && e.attempt === reader.attempt;
}

/** `spec.bake`, durations as ms */
export type BakeSpecMs = { time?: number | null; minTime?: number | null; timeout?: number | null };

export type BakeReason = 'Unhealthy' | 'TimedOut' | 'Pending' | 'Baking' | 'Baked' | 'NothingSelected';

export type BakeResult = {
	/** fresh, Healthy, and Healthy for the whole length */
	baked: boolean;
	/** an error after the cutoff, or not Baked by cutoff + timeout */
	failed: boolean;
	reason: BakeReason;
	/** until the next thing happens by the clock alone (end of the bake, the timeout deadline); 0 when only an event can change the result */
	remainingMs: number;
	/** the bake length after patch scaling and the minTime floor */
	lengthMs: number;
	/** the check observes nothing (a label selector that selects no object, read after the cutoff): nothing to bake, nothing that can fail; a Rollout skips it, the step gate does not count it for the current step */
	notApplicable: boolean;
};

/** the timeout of a check that has none while it is Unhealthy with a fresh reading (an ongoing alert keeps its old error time); pkg/bake.DefaultUnhealthyTimeout */
export const DEFAULT_UNHEALTHY_TIMEOUT_MS = 10 * 60_000;

/** time, scaled by percent (1 to 99) when set but never below a second, never below minTime; no spec or no time: 0 */
export function bakeLength(spec: BakeSpecMs | null | undefined, percent?: number | null): number {
	if (!spec || spec.time == null || spec.time <= 0) return 0;
	let d = spec.time;
	if (percent != null && percent > 0 && percent < 100) {
		d = Math.floor((d * percent) / 100);
		if (d < 1000) d = 1000;
	}
	if (spec.minTime != null && d < spec.minTime) d = spec.minTime;
	return d;
}

/**
 * Healthy time of the current attempt: `now - max(healthySince, cutoff)`. Nothing is subtracted for a Pending reading. Pure arithmetic;
 * the caller decides whether the check is allowed to count at all (`evaluateMs`).
 */
export function healthyMs(st: CheckStatusMs, cutoffMs: number, nowMs: number): number {
	const hs = st.healthySince ?? st.lastChangeTime ?? null; // a provider that does not write healthySince yet
	let start = cutoffMs;
	if (hs != null && hs > start) start = hs;
	return Math.max(0, nowMs - start);
}

export function evaluateMs(
	st: CheckStatusMs,
	spec: BakeSpecMs | null | undefined,
	cutoffMs: number,
	percent: number | null | undefined,
	nowMs: number,
	reader?: ReaderMs | null
): BakeResult {
	const lengthMs = bakeLength(spec, percent);
	const res: BakeResult = { baked: false, failed: false, reason: 'Pending', remainingMs: 0, lengthMs, notApplicable: false };

	// Unhealthy always fails, and the witness survives recovery: an error after the cutoff is a failure of this attempt.
	if (st.lastErrorTime != null && st.lastErrorTime > cutoffMs) return { ...res, failed: true, reason: 'Unhealthy' };

	// fresh: the reading was taken after the cutoff (lastEvaluatedTime, or lastChangeTime for a provider that does not write it)
	const reading = st.lastEvaluatedTime ?? st.lastChangeTime ?? null;
	// or the check was reset for this reader's own (deployment, attempt) and has answered since (pkg/bake.EvaluateFor)
	const fresh = (reading != null && reading > cutoffMs) || readerFresh(st, reader);
	// observes nothing (after the failure check, as in Go): not a bake, not a failure
	if (fresh && st.observedCount === 0 && st.status !== 'Healthy' && st.status !== 'Unhealthy') return { ...res, notApplicable: true, reason: 'NothingSelected' };
	const healthyNow = st.status === 'Healthy' && fresh;

	const timeout = spec?.timeout ?? 0;

	// one rule: the bake must finish in time. Not Baked after cutoff + timeout (absolute, from the attempt's start) fails TimedOut, whatever the check was
	// doing meanwhile. Without a timeout it waits, except an Unhealthy check read after the cutoff, which gets the default from the cutoff.
	let deadline = 0;
	let hasDeadline = false;
	if (timeout > 0) {
		// absolute (patch scaling shortens the length, never the timeout), and it runs while the check has something to look at:
		// from the later of the cutoff and the time its observed set went from empty to filled (a step check has no pods before its step)
		const from = st.observedFilledAt != null && st.observedFilledAt > cutoffMs ? st.observedFilledAt : cutoffMs;
		deadline = from + timeout;
		hasDeadline = true;
	} else if (!healthyNow && st.status === 'Unhealthy' && fresh) {
		deadline = cutoffMs + DEFAULT_UNHEALTHY_TIMEOUT_MS;
		hasDeadline = true;
	}

	if (!healthyNow) {
		if (hasDeadline && nowMs > deadline) return { ...res, failed: true, reason: 'TimedOut' };
		if (hasDeadline) res.remainingMs = deadline - nowMs;
		return res;
	}

	// Healthy now, fresh: when the bake ends, if the clock keeps running
	const hs = st.healthySince ?? st.lastChangeTime ?? null;
	let start = hs != null && hs > cutoffMs ? hs : cutoffMs;
	if (start > nowMs) start = nowMs;
	const bakedAt = start + lengthMs;
	// a bake that cannot end by the deadline is TimedOut once the deadline has passed, and stays so
	if (hasDeadline && bakedAt > deadline) {
		if (nowMs > deadline) return { ...res, failed: true, reason: 'TimedOut' };
		return { ...res, reason: 'Baking', remainingMs: deadline - nowMs };
	}
	if (nowMs >= bakedAt) return { ...res, baked: true, reason: 'Baked' };
	return { ...res, reason: 'Baking', remainingMs: bakedAt - nowMs };
}

// ---- the dashboard's own shapes (RFC3339 strings and Go duration strings) in, the same Result out ----

import type { HealthCheck, HealthCheckBakeSpec } from '../../types';
import { parseGoDuration } from '$lib/utils';

const t = (s: string | null | undefined): number | null => {
	if (!s) return null;
	const v = Date.parse(s);
	return Number.isFinite(v) ? v : null;
};

export function statusMs(hc: HealthCheck | null | undefined): CheckStatusMs {
	const s = hc?.status;
	return {
		status: s?.status ?? null,
		lastChangeTime: t(s?.lastChangeTime),
		lastEvaluatedTime: t(s?.lastEvaluatedTime),
		lastErrorTime: t(s?.lastErrorTime),
		healthySince: t(s?.healthySince),
		observedCount: s?.observed?.count ?? null,
		observedFilledAt: t(s?.observed?.filledAt),
		message: s?.message ?? null,
		observedRollouts: s?.observedRollouts ?? null
	};
}

export function specMs(b: HealthCheckBakeSpec | null | undefined): BakeSpecMs | null {
	if (!b) return null;
	const d = (x: string | undefined) => (x ? parseGoDuration(x) : null);
	return { time: d(b.time), minTime: d(b.minTime), timeout: d(b.timeout) };
}

/** `evaluateMs` over a HealthCheck as the API returns it */
export function evaluateCheck(hc: HealthCheck | null | undefined, cutoff: Date | number, percent: number | null | undefined, now: Date, reader?: ReaderMs | null): BakeResult {
	return evaluateMs(statusMs(hc), specMs(hc?.spec?.bake), +cutoff, percent, now.getTime(), reader);
}
