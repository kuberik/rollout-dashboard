/**
 * r1 "Deployments feed" view-model (rollouts-improve alt, 2026-12-04). Pure composition over rolloutsList / changesList / classifyChanges: no fact is
 * invented. It answers four things the drawing needs:
 *   feed     ONE row per change, three groups: Needs attention (failing, then waiting, then held) / In flight / Landed (last 10)
 *   track    where the change is on its app's own environments (done / here / next), from the row's places
 *   tiles    the Fleet strip: Failing / In flight / Waiting / Held / Landed 24h, each a count and 24 hourly bars of when its members ENTERED the
 *            state (the same size at 10 or 1,000 rows: a count and 24 bars)
 *   caps     every list is capped; a fold hides three or more rows, never one or two
 * The banner's lead failure is a row of Needs attention here (this page has no banner: the feed's first row is the fire).
 */
import { rolloutsList, failingRow, type StrandRow } from '../rollouts-page';
import { changesList, type ChangeRow } from '../rollouts/change-rows';
import { classifyChanges } from '../changes-page';
import { rollouts, ago } from '../data';
import { TIERS } from '../change-view';
import type { HomeState } from '../data';

export type R1Stop = { tier: string; kind: 'done' | 'here' | 'next'; /** how many places of this tier the change is at (regions): "×6" */ n: number };
export type R1Track = { stops: R1Stop[] };

const tierRank = (t: string) => TIERS.indexOf(t as never);
const ordered = (ts: readonly string[]): string[] => [...new Set(ts)].filter((t) => tierRank(t) >= 0).sort((a, b) => tierRank(a) - tierRank(b));

/** the stops of a change: tiers below its lowest place are done, its places are `here`, tiers above are `next`.
 *  A WAITING / HELD change has not reached the guarded tier: that tier is `here` (the gate sits before it), and every tier below is done. */
export function trackFor(appTiers: readonly string[], places: readonly { tier: string }[], landed = false): R1Track {
	const placeTiers = ordered(places.map((p) => p.tier));
	const ts = ordered([...appTiers, ...placeTiers]);
	const lowest = placeTiers.length ? tierRank(placeTiers[0]) : Infinity;
	const stops = ts.map((tier): R1Stop => {
		const n = places.filter((p) => p.tier === tier).length;
		if (landed) return { tier, kind: 'done', n: 0 };
		if (placeTiers.includes(tier)) return { tier, kind: 'here', n };
		return { tier, kind: tierRank(tier) < lowest ? 'done' : 'next', n: 0 };
	});
	return { stops };
}

/** hourly buckets over the last `n` hours ending at `nowMs` (index n-1 = this hour); instants outside the window or unparsable are not counted */
export function hourBuckets(ats: readonly (string | null | undefined)[], nowMs: number, n = 24): number[] {
	const out = Array<number>(n).fill(0);
	const H = 3600_000;
	for (const a of ats) {
		const t = a ? Date.parse(a) : NaN;
		if (!Number.isFinite(t) || t > nowMs) continue;
		const back = Math.floor((nowMs - t) / H);
		if (back < n) out[n - 1 - back]++;
	}
	return out;
}

export type R1Row = { kind: 'change'; key: string; row: ChangeRow; group: 'failing' | 'waiting' | 'held' | 'moving'; app: string; track: R1Track }
	| { kind: 'landed'; key: string; app: string; href: string; title: string; ref: string | null; person: string | null; age: string; track: R1Track };
export type R1Tile = { key: 'failing' | 'moving' | 'waiting' | 'held' | 'landed'; word: string; count: number; bars: number[]; href: string };
export type R1Group = { key: 'attention' | 'moving' | 'landed'; word: string; rows: R1Row[]; tally: string[] };
export type R1Page = { tiles: R1Tile[]; groups: R1Group[]; counts: { failing: number; moving: number; waiting: number; held: number; landed: number }; empty: boolean };

/** the list's cap: a fold of one or two rows saves nothing, so it only appears when it hides three or more */
export const CAP = 10;
export const foldOf = <T,>(rows: readonly T[], cap = CAP): { shown: T[]; more: number } => (rows.length > cap + 2 ? { shown: rows.slice(0, cap), more: rows.length - cap } : { shown: [...rows], more: 0 });

const sinceOf = (r: ChangeRow): string | null => r.row.since ?? null;

export function r1Page(hs: HomeState, nowMs: number): R1Page {
	const P = rolloutsList(hs);
	/* the banner's lead failure is the feed's first row (no banner on this page) */
	const lead: StrandRow | null = P.banner ? failingRow(P.banner.row, hs) : null;
	const groups = P.groups.map((g) => (g.key === 'failing' && lead ? { ...g, rows: [lead, ...g.rows] } : g));
	if (lead && !groups.some((g) => g.key === 'failing')) groups.unshift({ key: 'failing', word: 'Also failing', rows: [lead] });
	const C = changesList({ ...P, groups });

	const R = rollouts(hs);
	const tiersByApp = new Map<string, string[]>();
	const addTiers = (app: string, ts: readonly string[]) => { const g = tiersByApp.get(app); if (g) g.push(...ts); else tiersByApp.set(app, [...ts]); };
	for (const r of R.rows) addTiers(r.app, [r.tier]);
	for (const r of R.restAll ?? R.rest) addTiers(r.app, r.tiers);
	const row = (g: 'failing' | 'waiting' | 'held' | 'moving') => (r: ChangeRow): R1Row => ({ kind: 'change', key: r.key, row: r, group: g, app: r.app, track: trackFor(tiersByApp.get(r.app) ?? [], r.places) });
	const by = (k: string): ChangeRow[] => C.cgroups.find((x) => x.key === k)?.rows ?? [];
	const failing = by('failing'), waiting = by('waiting'), held = by('held'), moving = by('moving');

	const { mineP, teamP } = classifyChanges(hs);
	const landedAll = [...mineP, ...teamP].filter((p) => p.state === 'landed')
		.sort((a, b) => Date.parse(b.ride.since ?? b.c.mergedAt ?? '') - Date.parse(a.ride.since ?? a.c.mergedAt ?? ''));
	const day = 24 * 3600_000;
	const landed24 = landedAll.filter((p) => { const t = Date.parse(p.ride.since ?? ''); return Number.isFinite(t) && nowMs - t < day && t <= nowMs; });
	const landedRows: R1Row[] = landedAll.slice(0, CAP).map((p) => {
		const app = p.c.apps[0] ?? p.c.repo.split('/').pop() ?? p.c.repo;
		return { kind: 'landed', key: `landed|${p.c.key}`, app, href: p.c.changeHref ?? p.c.href, title: p.c.title, ref: p.ref || null, person: p.c.person ?? null, age: ago(p.ride.since ?? p.c.mergedAt), track: trackFor(tiersByApp.get(app) ?? p.c.tiers ?? [], [], true) };
	});

	const attention: R1Row[] = [...failing.map(row('failing')), ...waiting.map(row('waiting')), ...held.map(row('held'))];
	const tally = [failing.length && `${failing.length} failing`, waiting.length && `${waiting.length} waiting`, held.length && `${held.length} held`].filter(Boolean) as string[];
	const counts = { failing: failing.length, moving: moving.length, waiting: waiting.length, held: held.length, landed: landed24.length };
	const bars = (rs: ChangeRow[]) => hourBuckets(rs.map(sinceOf), nowMs);
	const tiles: R1Tile[] = [
		{ key: 'failing', word: 'Failing', count: counts.failing, bars: bars(failing), href: '#attention' },
		{ key: 'moving', word: 'In flight', count: counts.moving, bars: bars(moving), href: '#in-flight' },
		{ key: 'waiting', word: 'Waiting', count: counts.waiting, bars: bars(waiting), href: '#attention' },
		{ key: 'held', word: 'Held', count: counts.held, bars: bars(held), href: '#attention' },
		{ key: 'landed', word: 'Landed 24h', count: counts.landed, bars: hourBuckets(landed24.map((p) => p.ride.since), nowMs), href: '#landed' }
	];
	return {
		tiles, counts,
		groups: [
			{ key: 'attention' as const, word: 'Needs attention', rows: attention, tally },
			{ key: 'moving' as const, word: 'In flight', rows: moving.map(row('moving')), tally: [] },
			{ key: 'landed' as const, word: 'Landed', rows: landedRows, tally: [] }
		].filter((g) => g.rows.length),
		empty: !attention.length && !moving.length && !landedRows.length
	};
}
