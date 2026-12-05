/**
 * r3 "Needs you / Moving / Settled" view-model (exp/rollouts-improve alt, 2026-12-04). Pure composition, nothing invented:
 *   needs    homeFilm(hs).needs, the very asks Home draws (the Spotlight is askUrgency(needs)[0]); so /rollouts and Home count the same asks
 *   moving   the in-flight change rows (changesList over rolloutsList), minus any that is an ask, each with its app's film track
 *   settled  waiting + held change rows (minus asks), then one quiet row per app at rest, laggards first
 * Every list is capped so the page is the same size at 10 or 1,000 rollouts; a fold never hides a single row.
 */
import { inScope } from '../derivation-scope';
import { rolloutsList, type RestRow } from '../rollouts-page';
import { rollouts, type HomeState } from '../data';
import { TIERS } from '../change-view';
import { changesList, checkWords, type ChangeRow, type AppRest } from '../rollouts/change-rows';
import { homeFilm, trackOf, type HomeFilm, type Track } from '$lib/components/home/film/home-film';

export const MOVING_CAP = 8;
export const SETTLED_CAP = 6;
export const REST_CAP = 8;

export type MovingRow = { row: ChangeRow; track: Track };
export type Capped<T> = { shown: T[]; more: number; total: number };
export type R3 = {
	film: HomeFilm;
	moving: Capped<MovingRow>;
	/** failing changes that are not asks (another person's failure): their own card between Needs you and Moving */
	failing: Capped<MovingRow>;
	/** waiting (approval) first, then held; asks are not here */
	parked: Capped<MovingRow>;
	rest: Capped<AppRest>;
	counts: { needs: number; failing: number; moving: number; parked: number; rest: number };
	empty: boolean;
	/** every place at rest (Recent deploys draws the newest) */
	places: RestRow[];
};

/** a fold never hides one row: cap, unless the list is cap + 1 */
export function capped<T>(all: T[], cap: number): Capped<T> {
	const shown = all.length > cap + 1 ? all.slice(0, cap) : all;
	return { shown, more: all.length - shown.length, total: all.length };
}

const tierRank = (t: string) => TIERS.indexOf(t as never);

/** never a raw check name (Luka 2026-12-04): a failed ask's cause and phrase in the product's short words */
function plain(F: HomeFilm): HomeFilm {
	return { ...F, needs: F.needs.map((n) => {
		if (!n.failed) return n;
		const words = n.cause ? checkWords(n.cause, n.app) : null;
		const msg = n.failPhrase?.includes(': ') ? n.failPhrase.split(': ').slice(1).join(': ') : null;
		return { ...n, cause: words, failPhrase: msg ? msg[0].toUpperCase() + msg.slice(1) : n.failPhrase && n.cause && n.failPhrase.startsWith(n.cause) ? words : n.failPhrase };
	}) };
}

export function r3Model(hs: HomeState): R3 {
	return inScope(() => {
		const film = homeFilm(hs);
		const P = rolloutsList(hs);
		const C = changesList(P);
		const askKeys = new Set(film.needs.flatMap((n) => [n.key, n.href]));
		const isAsk = (r: ChangeRow) => r.places.some((p) => askKeys.has(p.key) || askKeys.has(p.href)) || askKeys.has(r.key) || askKeys.has(r.href);
		const tiersByApp = new Map<string, string[]>();
		for (const r of rollouts(hs).rows) {
			const ts = tiersByApp.get(r.app) ?? [];
			if (!ts.includes(r.tier)) ts.push(r.tier);
			tiersByApp.set(r.app, ts);
		}
		const own = (app: string) => (tiersByApp.get(app) ?? []).filter((t) => tierRank(t) >= 0).sort((a, b) => tierRank(a) - tierRank(b));
		const rowsOf = (k: string) => C.cgroups.find((g) => g.key === k)?.rows.filter((r) => !isAsk(r)) ?? [];
		const moving = rowsOf('moving').map((row) => ({ row, track: trackOf(own(row.app), row.tier, row.mark) }));
		/* a failure that is not an ask (none today: every live failure is one) still deserves a place, first in the parked list */
		const failingAll = rowsOf('failing').map((row) => ({ row, track: trackOf(own(row.app), row.tier, row.mark) }));
		const parkedAll = [...rowsOf('waiting'), ...rowsOf('held')].map((row) => ({ row, track: trackOf(own(row.app), row.tier, row.mark) }));
		const f = capped(failingAll, SETTLED_CAP), m = capped(moving, MOVING_CAP), p = capped(parkedAll, SETTLED_CAP), r = capped(C.restByApp, REST_CAP);
		return { film: plain(film), moving: m, failing: f, parked: p, rest: r, counts: { needs: film.needs.length, failing: failingAll.length, moving: moving.length, parked: parkedAll.length, rest: C.restByApp.length }, empty: P.empty, places: P.rest };
	});
}
