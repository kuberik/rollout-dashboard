/**
 * The bake clock is never stopped: a Pending check is waited for, and a real change in what a check observes restarts it on the
 * check itself (`healthySince`). The history entry carries no hold bookkeeping: `bakeHoldStartTime` and `bakeHeldDuration` are
 * not written any more, and what an older controller left on an entry is ignored here.
 *
 * Every "how far into the bake are we" goes through `bakeElapsedMs`.
 */
export type BakeHoldFields = {
	/** @deprecated written by older controllers; ignored */
	bakeHoldStartTime?: string | null;
	/** @deprecated written by older controllers; ignored */
	bakeHeldDuration?: string | null;
};

/** Bake time that has counted: `now - start`, never negative. NaN start gives 0. */
export function bakeElapsedMs(
	e: (BakeHoldFields & { bakeStartTime?: string | null }) | null | undefined,
	now: Date
): number {
	if (!e?.bakeStartTime) return 0;
	const start = Date.parse(e.bakeStartTime);
	if (!Number.isFinite(start)) return 0;
	return Math.max(0, now.getTime() - start);
}
