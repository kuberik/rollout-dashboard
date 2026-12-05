/**
 * CHANGES · LANDED, "Earlier" rows (changes-improve r2b, item 1). ROLE: the viewer's landed changes older than 24 h, drawn under the
 * "N today" rows of the Landed card so the card ends level with In flight beside it (it used to be ~560px blank at 1440).
 * Same source as Landed (`classifyChanges(...).mineP` landed rows); the rows `plumbOf().landed` already holds for today are left out.
 * The bound is computed from row counts (56px rows), never measured, never a scroll box, never more than EARLIER_MAX.
 */
import { ago, type HomeState } from './data';
import { inScope } from './derivation-scope';
import { classifyChanges } from './changes-page';
import { withinDay, type PlumbLanded, type PlumbKeep } from './changes-plumb';

export const ROW_PX = 56;
export const EARLIER_MAX = 12;
/** the card chrome in px: the 47px Card header, the list's 4+4 padding, the "Earlier" / "At rest" divider (8 margin + 12 + 20 line + 4 + 1 border) */
export const HEAD_PX = 47;
export const LIST_PAD_PX = 8;
export const DIVIDER_PX = 45;
/** the At rest fold row: 8 margin + 1 border + 12 + 20 line + 12 padding (its focus ring sits inside it, so it keeps 12 below) */
export const REST_FOLD_PX = 53;
/** a live stop's header (12 + 4 padding, 24 line) and an empty stop's (4 + 20), the 4px between stops, the route's 4 + 8 padding, the rest list's 4 bottom */
export const STOP_HEAD_PX = 40;
export const EMPTY_STOP_PX = 24;
export const STOP_GAP_PX = 4;
export const ROUTE_PAD_PX = 12;
export const REST_TAIL_PX = 4;

/** the viewer's landed changes older than 24 h, newest first (same source and row shape as Landed's today rows) */
export function earlierLanded(hs: HomeState, keep: PlumbKeep = () => true): PlumbLanded[] {
	return inScope(() => {
		const seen = new Set<string>();
		return classifyChanges(hs).mineP
			.filter((p) => p.state === 'landed' && keep({ repo: p.c.repo, ref: p.ref, title: p.c.title }))
			.map((p) => { const t = p.ride.since ?? p.c.since ?? p.c.mergedAt; return { p, t, at: Date.parse(t) }; })
			.filter((x) => !withinDay(x.t))
			.sort((a, b) => (Number.isFinite(b.at) ? b.at : 0) - (Number.isFinite(a.at) ? a.at : 0))
			.filter((x) => (seen.has(x.p.c.key) ? false : (seen.add(x.p.c.key), true)))
			.map(({ p, t, at }) => ({ key: p.c.key, repo: p.c.repo, ref: p.ref, title: p.c.title, href: p.c.changeHref ?? p.c.href, age: ago(t), at: Number.isFinite(at) ? at : 0 }));
	});
}

/** the In flight card's height in px from its row counts: live rows per stop (empty stops are one short line) and the at-rest rows */
export function inFlightHeight(stopRows: readonly number[], restRows: number, restOpen = true): number {
	const stops = stopRows.reduce((h, n) => h + (n ? STOP_HEAD_PX + n * ROW_PX : EMPTY_STOP_PX), 0) + Math.max(0, stopRows.length - 1) * STOP_GAP_PX;
	return HEAD_PX + ROUTE_PAD_PX + stops + (restRows ? REST_FOLD_PX + (restOpen ? restRows * ROW_PX + REST_TAIL_PX : 0) : 0);
}

/**
 * How many earlier rows fit so Landed ends level with In flight (both columns side by side): as many as fit the In flight card's height after the
 * today rows and the divider, at most `available` and EARLIER_MAX. 0 when In flight is shorter than the today rows (each card ends at its own content).
 * `fixed` (a stacked layout, no neighbour to match) shows at most that many instead.
 */
export function earlierBound(opts: { todayRows: number; stopRows: readonly number[]; restRows: number; restOpen?: boolean; available: number; fixed?: number }): number {
	const cap = Math.min(EARLIER_MAX, Math.max(0, opts.available));
	if (opts.fixed !== undefined) return Math.min(cap, opts.fixed);
	const room = inFlightHeight(opts.stopRows, opts.restRows, opts.restOpen ?? true) - (HEAD_PX + LIST_PAD_PX + opts.todayRows * ROW_PX + DIVIDER_PX);
	return Math.min(cap, Math.max(0, Math.floor(room / ROW_PX)));
}
