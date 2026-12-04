/**
 * FLEET HEALTH (v3 view-model): everything FleetHealth.svelte draws, as plain data so it can be unit-tested.
 * Pure: takes the Fleet from fleet-model.ts and `now`. No fetching, no DOM.
 */
import { clusterTone, type ClusterTone, type Fleet, type FleetCluster, type FleetAttention, type Worst } from './fleet-model';
import { formatTimeAgoCompact } from '$lib/utils';

/** the StatusMark states this page draws (a subset of NodeState) */
export type HealthMark = 'failed' | 'stuck' | 'held' | 'deploying' | 'checking' | 'behind' | 'newest';

export const WORST_MARK: Record<Worst, HealthMark> = { failing: 'failed', held: 'held', moving: 'deploying', waiting: 'checking', ok: 'newest' };

const TONE_MARK: Record<ClusterTone, HealthMark> = { bad: 'failed', held: 'held', ok: 'newest' };
/** a cluster's mark comes from fleet-model's clusterTone (never from its apps' worst state) */
export function clusterMark(c: Pick<FleetCluster, 'attention'>): HealthMark {
	return TONE_MARK[clusterTone(c)];
}

export type NeedsRow = { key: string; cluster: string; href: string; word: string; since: string | null; mark: HealthMark };
const ORDER: FleetAttention['kind'][] = ['unreachable', 'slow', 'flux-suspended', 'controller-behind'];

/** one row per attention item, worst first; `since` only where the model knows a time (a stale cluster's last contact) */
export function needsRows(fleet: Fleet, now: Date): NeedsRow[] {
	const rows: (NeedsRow & { rank: number; i: number })[] = [];
	fleet.clusters.forEach((c, i) => {
		for (const a of c.attention) {
			const timed = (a.kind === 'unreachable' || a.kind === 'slow') && c.lastSeen;
			rows.push({
				key: `${c.name}:${a.kind}`,
				cluster: c.name,
				href: c.href,
				word: a.word,
				since: timed ? formatTimeAgoCompact(c.lastSeen!, now) : null,
				mark: clusterMark({ attention: [a] }),
				rank: ORDER.indexOf(a.kind),
				i
			});
		}
	});
	return rows.sort((a, b) => a.rank - b.rank || a.i - b.i).map(({ rank: _r, i: _i, ...r }) => r);
}

export type Summary = {
	/** "2 of 3" */
	up: string;
	allUp: boolean;
	envs: number;
	apps: number;
	/** mean deploys per day over the 7 bars */
	perDay: number;
	bars: number[];
	/** "0%", "2.4%" */
	failRate: string;
	/** null when no cluster reports controller facts: the cell is omitted, never invented */
	behind: number | null;
	/** the header rollup: one short phrase */
	rollup: string;
};

export function percent(rate: number): string {
	if (!rate) return '0%';
	const p = rate * 100;
	return `${p < 10 ? p.toFixed(1) : Math.round(p)}%`;
}

export function summary(fleet: Fleet): Summary {
	const t = fleet.totals;
	const allUp = t.up === t.clusters;
	const bars = t.deploysPerDay;
	const known = fleet.clusters.some((c) => c.facts);
	const needing = fleet.clusters.filter((c) => c.attention.length).length;
	return {
		up: `${t.up} of ${t.clusters}`,
		allUp,
		envs: t.envs,
		apps: t.apps,
		perDay: bars.length ? Math.round(bars.reduce((a, b) => a + b, 0) / bars.length) : 0,
		bars,
		failRate: percent(t.failRate7d),
		behind: known ? t.behind : null,
		rollup: needing ? `${t.up} of ${t.clusters} up · ${needing} need you` : 'All clusters up'
	};
}

/** bar heights as the film's sparkline draws them: empty days stay a 20% stub, others scale to the busiest day (min 30%) */
export function barHeights(bars: readonly number[]): number[] {
	const max = Math.max(1, ...bars);
	return bars.map((n) => (n === 0 ? 20 : Math.max(30, (n / max) * 100)));
}

/** "64 places" / "1 place" */
export const placesWord = (n: number) => `${n} ${n === 1 ? 'place' : 'places'}`;
export const regionsWord = (n: number) => `${n} ${n === 1 ? 'region' : 'regions'}`;

/** last contact for a cluster row: a stale cluster shows when it was last seen, a live one its fact, else null (omitted) */
export function lastContact(c: Pick<FleetCluster, 'lastSeen'>, now: Date): string | null {
	if (!c.lastSeen) return null;
	const age = now.getTime() - new Date(c.lastSeen).getTime();
	return age < 60_000 ? 'now' : `${formatTimeAgoCompact(c.lastSeen, now)} ago`;
}
