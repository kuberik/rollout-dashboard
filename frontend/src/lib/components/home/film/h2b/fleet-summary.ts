/**
 * FLEET AT A GLANCE (exp/home-h2; Luka 2026-12-03: Fleet "just looks too busy and like a random dump of rollouts"). Pure model; the
 * three takes only draw. Truth sources, unchanged: `environmentsPipeline` (the Environments page's apps per stage) and homePage's
 * `fleet.trouble` (the same rows the old Fleet card listed).
 *   fleetStates   every app ONCE, on its worst state anywhere: failing / held / moving / healthy (h2b's four counts and bar)
 *   causeGroups   the trouble rows grouped by their one word ("Failing", "Held by Business hours", "Deploying"), worst group first (h2c)
 *   lookRows      at most `n` rows that truly need a look: live failures, then holds (h2a / h2b, under the summary)
 */
import { environmentsPipeline, byLook, type AppLine, type Pipeline } from '$lib/components/new/env/pipeline';
import type { FleetTrouble } from '$lib/components/new/home-page';
import type { HomeState } from '$lib/components/new/data';

export type FleetStates = { failing: number; held: number; moving: number; healthy: number; total: number };
/** every app once on its worst state (the one rule behind the four counts and, per label group, behind the grouped Fleet card) */
export function looksByApp(P: Pipeline): Map<string, AppLine['look']> {
	const by = new Map<string, AppLine>();
	for (const l of P.stages.flatMap((s) => s.cols.flatMap((c) => [...c.look, ...c.healthy])).sort(byLook)) if (!by.has(l.app)) by.set(l.app, l);
	return new Map([...by].map(([app, l]) => [app, l.look]));
}
export function fleetStates(P: Pipeline): FleetStates { return statesOfLooks(looksByApp(P)); }
/** the four counts of any set of apps' looks (the Home Rollouts card counts only the apps its own label scope keeps) */
export function statesOfLooks(looks: ReadonlyMap<string, AppLine['look']>): FleetStates {
	const ls = [...looks.values()];
	const n = (f: (l: string) => boolean) => ls.filter(f).length;
	return { failing: n((l) => l === 'failing'), held: n((l) => l === 'held'), moving: n((l) => l === 'moving'), healthy: n((l) => l === 'healthy'), total: ls.length };
}
export const fleetStatesOf = (hs: HomeState): FleetStates => fleetStates(environmentsPipeline(hs));

const MARK_RANK: Record<FleetTrouble['mark'], number> = { failed: 0, held: 1, approval: 1, deploying: 2, checking: 3 };
export type CauseGroup = { key: string; word: string; mark: FleetTrouble['mark']; recovered: boolean; rows: FleetTrouble[] };
/** one group per word; a recovered failure ("Failed") is its own group after the live ones; worst first, then the bigger group */
export function causeGroups(trouble: readonly FleetTrouble[]): CauseGroup[] {
	const g = new Map<string, CauseGroup>();
	for (const t of trouble) {
		const rec = t.mark === 'failed' && !!t.recovered;
		const key = `${t.mark}|${rec ? 'r' : ''}|${t.word}`;
		const cur = g.get(key) ?? { key, word: t.word, mark: t.mark, recovered: rec, rows: [] };
		if (!cur.rows.some((r) => r.app === t.app)) cur.rows.push(t);
		g.set(key, cur);
	}
	const rank = (x: CauseGroup) => MARK_RANK[x.mark] * 2 + (x.recovered ? 1 : 0);
	return [...g.values()].sort((a, b) => rank(a) - rank(b) || b.rows.length - a.rows.length);
}
/** the rows that truly need a look, at most `n`: live failures first, then what holds; moving rows never (they need no one) */
export function lookRows(trouble: readonly FleetTrouble[], n = 3): FleetTrouble[] {
	const adverse = trouble.filter((t) => t.mark === 'failed' || t.mark === 'held' || t.mark === 'approval');
	return [...adverse].sort((a, b) => MARK_RANK[a.mark] - MARK_RANK[b.mark] || Number(!!a.recovered) - Number(!!b.recovered)).slice(0, n);
}
