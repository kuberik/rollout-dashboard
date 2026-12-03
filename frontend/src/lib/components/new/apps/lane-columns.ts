/**
 * THE LANE COLUMNS (/apps ?opt=f3c, round 8; coordinator: "label the env lanes once per card header ... each row then shows only a mark per
 * lane, aligned under its label"). Role: turn a card's apps' lanes (promotion-lanes `Lane`, the strip's own model) into ONE set of columns
 * for the card (its tiers in promotion order, and the prod regions when the card's prod sites share names) and one mark per app per column.
 * Why not the strip (PromotionLane/EnvRow): the strip names every place on every row; here the card head names them once. The marks are
 * the strip's own (WaveMark via `waveMark`), with the strip's state table (PromotionLane SITE_STATE), so a place reads the same in both.
 * Borrows: the Environments matrix (EnvsFilmMatrix: env chips over columns of marks).
 */
import type { Lane, LaneNode, NodeState, Tier } from '$lib/view-models/promotion-lanes';
import { TIER_ORDER } from '$lib/view-models/promotion-lanes';
import type { MarkSiteState } from '$lib/view-models/wave-mark';
import { splitEnvName } from '$lib/env-badge';

/** PromotionLane's SITE_STATE: the strip's node state -> mark state (paused draws as held, a calm place is done, never-released is hollow) */
export const MARK_STATE: Record<NodeState, MarkSiteState> = { failed: 'failed', stuck: 'stuck', deploying: 'deploying', checking: 'checking', paused: 'held', held: 'held', behind: 'done', newest: 'done', none: 'notaffected' };

/** a prod site's name, as the strip names it (PromotionLane `siteName`) */
export const siteNameOf = (n: LaneNode): string => (n.card.site && n.card.site !== 'default' ? n.card.site : n.tier === 'prod' ? (splitEnvName(n.env).place ?? n.env) : n.env);

/** one column: a tier, or one prod region when the card names its regions */
export type LaneCol = { key: string; tier: Tier; region: string | null };
/** one mark in a cell: a stage's place, or one prod wave (its sites as slices, WaveMark's own grammar), with its label for the title */
export type LaneMark = { sites: { state: MarkSiteState; recovered: boolean }[]; label: string; nodes: LaneNode[] };

/** at most this many prod regions get their own named column; more than that and prod is one column of dots (wave order) */
export const MAX_REGIONS = 4;

/**
 * The card's columns: every tier any of its apps has, in promotion order; prod splits into its regions when every app's prod sites are
 * named, there are 2..MAX_REGIONS distinct names, and so a region is one column down the card (else prod stays one column).
 */
export function laneColumns(lanes: readonly Lane[]): LaneCol[] {
	const tiers = TIER_ORDER.filter((t) => lanes.some((l) => (l.byTier[t]?.length ?? 0) > 0));
	const regions = [...new Set(lanes.flatMap((l) => (l.byTier.prod ?? []).map(siteNameOf)))];
	const split = regions.length >= 2 && regions.length <= MAX_REGIONS && lanes.every((l) => (l.byTier.prod ?? []).every((n) => regions.includes(siteNameOf(n))));
	const order = split ? orderRegions(lanes, regions) : [];
	return tiers.flatMap((t): LaneCol[] => (t === 'prod' && split ? order.map((r) => ({ key: `prod:${r}`, tier: 'prod' as Tier, region: r })) : [{ key: t, tier: t, region: null }]));
}

/** regions in wave order (the strip's topology order: wave, then leader, then name), never by state */
function orderRegions(lanes: readonly Lane[], regions: string[]): string[] {
	const wave = new Map<string, number>();
	for (const l of lanes) for (const n of l.byTier.prod ?? []) { const r = siteNameOf(n); wave.set(r, Math.min(wave.get(r) ?? 99, n.card.wave ?? 1)); }
	return [...regions].sort((a, b) => (wave.get(a) ?? 99) - (wave.get(b) ?? 99) || a.localeCompare(b));
}

const site = (n: LaneNode, recovered: (n: LaneNode) => boolean) => ({ state: MARK_STATE[n.state], recovered: n.state === 'failed' && recovered(n) });
const topo = (a: LaneNode, b: LaneNode) => (a.card.wave ?? 1) - (b.card.wave ?? 1) || Number(b.card.role === 'Leader') - Number(a.card.role === 'Leader') || siteNameOf(a).localeCompare(siteNameOf(b));

/**
 * One app's marks, a cell per column. A stage: one mark. Prod as one column: one mark per WAVE (the strip's grouping: a wave's sites are the
 * slices of one mark), waves in order. Prod split into regions: the region's place(s). An app with no place in a column: an empty cell.
 */
export function laneMarks(lane: Lane, cols: readonly LaneCol[], recovered: (n: LaneNode) => boolean = () => false): LaneMark[][] {
	return cols.map((c) => {
		const ns = [...(lane.byTier[c.tier] ?? [])].sort(topo);
		if (c.region) { const r = ns.filter((n) => siteNameOf(n) === c.region); return r.length ? [{ sites: r.map((n) => site(n, recovered)), label: c.region, nodes: r }] : []; }
		if (c.tier !== 'prod') return ns.length ? [{ sites: [site(ns[0], recovered)], label: c.tier, nodes: [ns[0]] }] : [];
		const waves = [...new Set(ns.map((n) => n.card.wave ?? 1))];
		const multi = waves.length > 1;
		return waves.map((w) => { const g = ns.filter((n) => (n.card.wave ?? 1) === w); return { sites: g.map((n) => site(n, recovered)), label: multi ? `prod wave ${w}` : 'prod', nodes: g }; });
	});
}
