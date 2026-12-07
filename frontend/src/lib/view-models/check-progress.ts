/**
 * Progress of a timed check that is in flight (a bake, a step's own bake window): the 0..1 `StatusMark` draws as a pie, or null when the
 * duration is not known (the mark then turns instead, `StatusMark` `spin`). Pure, so the rule is unit-tested; the card only
 * picks the inputs.
 *
 * - bake: counted bake time / `spec.bakeTime` (`bakeElapsedMs` already leaves out held time).
 * A running TEST has no pie: it is in flight like a deploy (the blue turning arc), and its timeout is not a forecast.
 */
import { parseGoDuration } from '$lib/utils';
import { bakeElapsedMs, type BakeHoldFields } from '$lib/bake-hold';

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
