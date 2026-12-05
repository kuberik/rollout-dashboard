/**
 * THE "YOUR CHANGES" MODEL (identity r3, Luka ruling 2026-12-04): Home's Your changes and /changes' Your changes are ONE list.
 *   membership  only the changes the viewer wrote (changes-page.ts `yourChangesP`); a change someone else wrote never appears here,
 *               even when it waits on the viewer's approval (Needs you / Attention carry it, with its author)
 *   in flight   in-flight.ts `isInFlight`: not an ask Needs you carries, not resting at its stop (what Home lists and counts)
 *   at rest     healthy at the stop it reached, short of its last env (counted, listed behind one fold on /changes; Home omits them)
 * Home (home-film.ts) and /changes (ChangesPlumb via `yourPlumb`) read this, never a copy, so the two pages list the same keys.
 */
import { changesWhy } from './changes-why';
import { isInFlight } from './in-flight';
import { plumbOf, type Plumb, type PlumbKeep, type PlumbRow } from './changes-plumb';
import type { HomeState } from './data';

export type YourChanges = { inFlight: Set<string>; rest: Set<string> };

export function yourChanges(hs: HomeState, keep: PlumbKeep = () => true): YourChanges {
	const W = changesWhy(hs, keep).mine;
	const all = [...W.live, ...W.rest];
	return { inFlight: new Set(all.filter(isInFlight).map((r) => r.key)), rest: new Set(all.filter((r) => r.rest && !r.ask).map((r) => r.key)) };
}

/** the plumb line narrowed to Your changes in flight (Home's rows), plus the resting ones apart */
export type YourPlumb = Plumb & { rest: PlumbRow[] };
export function yourPlumb(hs: HomeState, keep: PlumbKeep = () => true): YourPlumb {
	const P = plumbOf(hs, keep);
	const Y = yourChanges(hs, keep);
	const stops = P.stops.map((s) => ({ ...s, rows: s.rows.filter((r) => Y.inFlight.has(r.key)) }));
	const rest = P.stops.flatMap((s) => s.rows.filter((r) => Y.rest.has(r.key)));
	return { ...P, stops, total: stops.reduce((n, s) => n + s.rows.length, 0), rest };
}
