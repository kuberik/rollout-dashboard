/**
 * ?side=a|b (Luka 2026-12-04 13:28, "this sidebar needs stylistic improvement" / "too plain"): the change page's side column draws its facts.
 * ONE model for both options, read from the SAME stages the strip draws (stagesOf) and the SAME instants the Summary durations read (howFacts),
 * so the drawing and the numbers cannot disagree.
 */
import type { Stages } from '../stages/stages-model';
import { SITE_MARK } from '../stages/stages-model';
import type { MarkSiteState } from '$lib/view-models/wave-mark';
import type { TierKey } from '../data';

/** a wave group of more than this many places draws ONE mixed mark plus its count (the same size at 10 or 1,000 places, FILM-BAR §5c) */
export const MAX_WAVE_DOTS = 8;

export type SideSite = { state: MarkSiteState; name: string; app: string };
export type SideWave = { wave: number | null; sites: SideSite[] };
export type SideTier = {
	tier: TierKey;
	label: string;
	waves: SideWave[];
	/** places of the tier that run the change (deployed, checking, deploying) of its places */
	run: number;
	of: number;
	/** the tier's worst site state, its one node mark */
	worst: MarkSiteState;
	reached: boolean;
};

const WORST: MarkSiteState[] = ['failed', 'stuck', 'rolledBack', 'approval-yours', 'approval', 'held', 'paused', 'deploying', 'checking', 'done', 'notreached', 'notaffected'];
const RUNS = new Set<MarkSiteState>(['done', 'checking', 'deploying']);

export function worstOf(states: MarkSiteState[]): MarkSiteState {
	for (const w of WORST) if (states.includes(w)) return w;
	return 'notreached';
}

/** the change's tiers in strip order, each with its waves and one site per place across every app of the change */
/** `rolledBack`: the places the controller rolled back (whereOf's own list, the banner's source): their dot is the rolled-back mark.
 *  A place that does not run it (not affected, or a newer build replaced it) is drawn too, as the ring, so the dots always number the Summary's "of" */
export function sideTiers(stg: Stages, rolledBack: { app: string; tier: TierKey }[] = []): SideTier[] {
	const rb = new Set(rolledBack.map((r) => `${r.app}|${r.tier}`));
	const out: SideTier[] = [];
	stg.columns.forEach((col, i) => {
		let t = out.find((x) => x.tier === col.tier);
		if (!t) out.push((t = { tier: col.tier, label: col.label, waves: [], run: 0, of: 0, worst: 'notreached', reached: false }));
		const sites: SideSite[] = [];
		for (const l of stg.lanes)
			for (const p of l.cells[i]?.places ?? []) {
				const base: MarkSiteState = p.state === 'approval' && p.yours ? 'approval-yours' : SITE_MARK[p.state];
				sites.push({ state: rb.has(`${p.app}|${p.tier}`) && !RUNS.has(base) ? 'rolledBack' : base, name: p.name, app: p.app });
			}
		if (!sites.length) return;
		t.waves.push({ wave: col.wave, sites });
	});
	const tiers = out.filter((t) => t.waves.length);
	for (const t of tiers) {
		const all = t.waves.flatMap((w) => w.sites.map((s) => s.state));
		t.of = all.length;
		t.run = all.filter((s) => RUNS.has(s)).length;
		t.worst = worstOf(all);
		t.reached = all.some((s) => s !== 'notreached');
	}
	return tiers;
}

/** the timing pipeline: Merged → first deploy → prod, durations on the joins (the second join is first deploy → prod, so the two add up to the lead time) */
export type SideTiming = {
	toFirst: string | null;
	firstToProd: string | null;
	/** merge → prod, the lead time (howFacts' own string) */
	lead: string | null;
	/** the prod node's mark: done when reached, failed when its prod deploy failed, notreached otherwise; notaffected when it never goes to prod */
	prodState: MarkSiteState;
	firstState: MarkSiteState;
	/** the words on a join not travelled yet */
	pendingFirst: string;
	pendingProd: string;
	/** the word the lead time carries when prod failed ("failed") */
	prodWord: string | null;
};
