import { parseGoDuration } from '$lib/utils';
import { bakeElapsedMs, type BakeHoldFields } from '$lib/bake-hold';

/**
 * Bake progress. `hold` is the history entry (or just its legacy hold fields, ignored): nothing is subtracted from the clock.
 */
export function computeBakeProgress(
	bakeStartTime: string | undefined,
	bakeTime: string | undefined,
	now: Date,
	hold?: BakeHoldFields | null
): { elapsedMs: number; totalMs: number; fraction: number } | null {
	if (!bakeStartTime || !bakeTime) return null;
	const totalMs = parseGoDuration(bakeTime);
	if (!totalMs || totalMs <= 0) return null;
	if (Number.isNaN(new Date(bakeStartTime).getTime())) return null;
	const elapsedMs = bakeElapsedMs({ ...hold, bakeStartTime }, now);
	const fraction = Math.min(1, elapsedMs / totalMs);
	return { elapsedMs, totalMs, fraction };
}
