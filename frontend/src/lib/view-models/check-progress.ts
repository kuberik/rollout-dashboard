/**
 * Progress of a check that is in flight (a running test, a bake): the 0..1 `StatusMark` draws as a pie, or null when the
 * duration is not known (the mark then turns instead, `StatusMark` `spin`). Pure, so the rule is unit-tested; the card only
 * picks the inputs.
 *
 * - bake: counted bake time / `spec.bakeTime` (`bakeElapsedMs` already leaves out held time).
 * - test: the run's start (the latest condition transition: the one that put it in Running) to the job's
 *   `spec.jobTemplate.activeDeadlineSeconds`. That is a TIMEOUT, not a forecast, so the pie fills toward the limit and a
 *   test that finishes early simply flips to the done mark. No deadline or no start = unknown = the turning arc.
 */
import { parseGoDuration } from '$lib/utils';
import { bakeElapsedMs, type BakeHoldFields } from '$lib/bake-hold';
import type { RolloutTest } from '../../types';

/** elapsed / total clamped to 0..1; null when there is no positive total or no finite elapsed */
export function fraction(elapsedMs: number, totalMs: number): number | null {
	if (!(totalMs > 0) || !Number.isFinite(elapsedMs)) return null;
	return Math.max(0, Math.min(1, elapsedMs / totalMs));
}

/** the pie of a bake in progress, null when the rollout carries no bake time */
export function bakeFraction(
	entry: (BakeHoldFields & { bakeStartTime?: string | null }) | null | undefined,
	bakeTime: string | null | undefined,
	now: Date
): number | null {
	if (!bakeTime) return null;
	return fraction(bakeElapsedMs(entry, now), parseGoDuration(bakeTime));
}

/** when this test's current run started: the latest condition transition, null if it has none */
export function testStartMs(test: RolloutTest): number | null {
	let best: number | null = null;
	for (const c of test.status?.conditions ?? []) {
		const t = Date.parse(c.lastTransitionTime);
		if (Number.isFinite(t) && (best == null || t > best)) best = t;
	}
	return best;
}

/** the pie of one running test, null (unknown) without a start or an activeDeadlineSeconds */
export function testFraction(test: RolloutTest, now: Date): number | null {
	const start = testStartMs(test);
	const deadline = test.spec?.jobTemplate?.activeDeadlineSeconds;
	if (start == null || !deadline || deadline <= 0) return null;
	return fraction(now.getTime() - start, deadline * 1000);
}

/** a step of several tests: the furthest pie among the running ones with a known duration, null when none is known */
export function runningTestsFraction(tests: RolloutTest[], now: Date): number | null {
	let best: number | null = null;
	for (const t of tests) {
		if (t.status?.phase !== 'Running') continue;
		const f = testFraction(t, now);
		if (f != null && (best == null || f > best)) best = f;
	}
	return best;
}
