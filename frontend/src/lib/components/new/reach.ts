/**
 * CONTAINMENT: the ONE definition of "has this change reached this place" (Luka 2026-12-10: "we skipped one version on prod; the change page
 * should also indicate when a version including that change was shipped to anywhere, not just omit it because that exact build wasn't deployed").
 *
 * THE RULE. A change has reached a place when ANY build that CONTAINS the change was deployed there: the change's own build, or a newer build
 * on the same release line whose history includes the change's commit. How containment is known: the PR's `containedIn` (the merge commit plus
 * every commit on the base branch since, GitHub ancestry, `api/pulls.ts`). A build contains the change when its revision is in that set, it is on
 * the app's release line (a "Custom build" never counts) and the deploy did not fail. The time the change reached the place is the FIRST such
 * deploy there; the exact build need not have been deployed (a place that went from the build before the change straight to a newer one has
 * reached it at that newer deploy).
 *
 * LEFT. A place whose NEWEST deploy no longer contains the change (a rollback to an older build, or a Custom build) has left it; it reached it
 * before, and that stays in the history. A place that only ever ran older builds has not reached it.
 *
 * Pure: no store, no fixture. Every surface that asks "does build X carry change C" or "when did C reach place P" (the change page's places,
 * its History, the ledger's furthest environment and time, In flight / Landed) calls these two functions and nothing else.
 */

/** the PR's containment set: short revisions of every commit that carries the change (the merge commit included) */
export type Contained = ReadonlySet<string> | readonly string[];
const has = (c: Contained, rev: string): boolean => (Array.isArray(c) ? (c as readonly string[]).includes(rev) : (c as ReadonlySet<string>).has(rev));

/** does the build CONTAIN the change. `onLine` is false for a Custom build (off the app's release line); a failed deploy never carried it. */
export const containsBuild = (contained: Contained, rev: string, opts: { onLine?: boolean; failed?: boolean } = {}): boolean =>
	opts.onLine !== false && !opts.failed && rev !== '' && has(contained, rev);

/** one deploy of a place: the build's short revision, when it started (ms; null when the history has no instant), whether it failed, whether the build is on the release line */
export type Deploy = { rev: string; at: number | null; failed?: boolean; onLine?: boolean };

export type PlaceReach = {
	/** some deploy of a build that contains the change succeeded here */
	reached: boolean;
	/** when: the FIRST such deploy (null when not reached or the history has no instant) */
	at: number | null;
	/** the build that carried it there first */
	via: string | null;
	/** the position of that first deploy in the list given (-1 when not reached) */
	firstIdx: number;
	/** that build is not the change's own build: a newer one carried it (the exact build was skipped here) */
	skipped: boolean;
	/** the place's newest deploy contains the change, so the place runs it now */
	runs: boolean;
	/** it reached the place and the newest deploy no longer contains it (rolled back past it, or a Custom build) */
	left: boolean;
	/** when it left: the deploy that replaced the last containing one */
	leftAt: number | null;
};

/**
 * When did the change reach ONE place, from that place's deploys, OLDEST FIRST.
 * `own` is the change's own build (its merge commit's short revision): reaching the place by any other containing build is `skipped`.
 */
export function placeReach(deploysOldestFirst: readonly Deploy[], contained: Contained, own?: string | null): PlaceReach {
	const ds = deploysOldestFirst;
	const carries = (d: Deploy) => containsBuild(contained, d.rev, { onLine: d.onLine, failed: d.failed });
	const idx = ds.map((d, i) => (carries(d) ? i : -1)).filter((i) => i >= 0);
	const last = ds[ds.length - 1];
	const runs = !!last && carries(last);
	if (!idx.length) return { reached: false, at: null, via: null, firstIdx: -1, skipped: false, runs: false, left: false, leftAt: null };
	const first = ds[idx[0]];
	return {
		reached: true, at: first.at, via: first.rev, firstIdx: idx[0], skipped: !!own && first.rev !== own, runs, left: !runs,
		leftAt: runs ? null : (ds[idx[idx.length - 1] + 1]?.at ?? null)
	};
}
