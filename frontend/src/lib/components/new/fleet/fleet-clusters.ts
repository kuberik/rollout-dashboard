/**
 * FLEET v2 view-model (cluster-led). Pure: turns the Fleet model into what FleetClusters.svelte draws.
 * Problem clusters first, healthy ones compact. Every number comes from fleet-model.ts; nothing is invented here.
 */
import { formatTimeAgoCompact } from '$lib/utils';
import { clusterWord, clusterTone, type Fleet, type FleetCluster } from './fleet-model';

const WORST_RANK = { failing: 0, held: 1, moving: 2, waiting: 3, ok: 4 } as const;
const REACH_RANK = { unreachable: 0, slow: 1, ok: 2 } as const;

/** a cluster needs a person: something is wrong with the machine, or its rollouts fail or are held */
/** the machine needs a person (app failures are counts, never the cluster's state) */
export const needsYou = (c: FleetCluster): boolean => c.attention.length > 0;

export function splitClusters(f: Fleet): { problem: FleetCluster[]; healthy: FleetCluster[] } {
	const problem = f.clusters
		.filter(needsYou)
		.sort((a, b) => REACH_RANK[a.reach] - REACH_RANK[b.reach] || WORST_RANK[a.worst] - WORST_RANK[b.worst]);
	return { problem, healthy: f.clusters.filter((c) => !needsYou(c)) };
}

/** the neutral header rollup: one word, plus how long when the cluster has gone quiet ("Unreachable · 47m") */
export function rollupWord(c: FleetCluster, now: Date): string {
	const word = clusterWord(c);
	const since = (c.reach !== 'ok' || c.stale) && c.lastSeen ? formatTimeAgoCompact(c.lastSeen, now) : '';
	const more = c.attention.length > 1 ? ` +${c.attention.length - 1}` : '';
	return since ? `${word} · ${since}` : `${word}${more}`;
}

export type VersionPair = { from: string; to: string } | { only: string };
/** kuberik "0.9.2 → 0.10.0" when behind, else the one version; null when the facts route gave nothing */
export function kuberikVersions(c: FleetCluster): VersionPair | null {
	const f = c.facts;
	if (!f) return null;
	return f.kuberik !== f.kuberikLatest ? { from: f.kuberik, to: f.kuberikLatest } : { only: f.kuberik };
}

/** one quiet mono line for the healthy list ("k8s v1.31.4 · flux v2.4.0 · kuberik 0.10.0"); '' when no facts */
export function versionLine(c: FleetCluster): string {
	const f = c.facts;
	return f ? `k8s ${f.k8s} · flux ${f.flux} · kuberik ${f.kuberik}` : '';
}

/** bars for the 7-day sparkline: total height 0..100 (of the busiest day), failed share 0..100 of that bar */
export function deployBars(c: Pick<FleetCluster, 'deploys7d' | 'failures7d'>): { h: number; fail: number; n: number }[] {
	const max = Math.max(1, ...c.deploys7d);
	return c.deploys7d.map((n, i) => ({
		n,
		h: n === 0 ? 14 : Math.max(24, Math.round((n / max) * 100)),
		fail: n ? Math.min(100, Math.round(((c.failures7d[i] ?? 0) / n) * 100)) : 0
	}));
}
export const deployTotal = (c: Pick<FleetCluster, 'deploys7d'>): number => c.deploys7d.reduce((a, b) => a + b, 0);
export const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;

/** share of the 7-day deploys that failed, one decimal when under 10 ("3.5"), else whole; 0 when none */
export function failPct(c: Pick<FleetCluster, 'deploys7d' | 'failures7d'>): number {
	const n = deployTotal(c);
	if (!n) return 0;
	const v = (c.failures7d.reduce((a, b) => a + b, 0) / n) * 100;
	return v < 10 ? Math.round(v * 10) / 10 : Math.round(v);
}

/** the rollup mark: bad = failed mark, held = held mark, ok = none */
export const clusterMarkState = (c: FleetCluster): 'failed' | 'held' | null => ({ bad: 'failed', held: 'held', ok: null } as const)[clusterTone(c)];
/** neutral app counts for the footer ("2 failing · 1 held"); '' when none */
export const appCounts = (c: FleetCluster): string => [c.counts.failing && `${c.counts.failing} failing`, c.counts.held && `${c.counts.held} held`].filter(Boolean).join(' · ');
