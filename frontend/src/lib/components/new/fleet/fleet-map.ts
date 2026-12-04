/**
 * FLEET MAP layout (v1). Pure: where each cluster tile sits on the env line, which other envs it reaches, how rows pack.
 * A cluster is drawn ONCE, under its main env (the env with most places; ties go to the earlier tier). Each other env it hosts
 * gets a connector. A cluster with no places has no env to claim, so it is `unplaced` (drawn on its own row, no connector).
 */
import type { Fleet, FleetCluster } from './fleet-model';

export type Placement = {
	cluster: FleetCluster;
	/** column of the main env, or -1 when the cluster hosts nothing */
	main: number;
	/** every env column the cluster hosts, ascending */
	cols: number[];
	/** grid row among the cluster rows (0-based) */
	row: number;
};
export type MapLayout = { tiers: string[]; placements: Placement[]; rows: number };

export function layoutMap(fleet: Fleet): MapLayout {
	const tiers = fleet.envs.map((e) => e.tier);
	const idx = new Map(tiers.map((t, i) => [t, i]));
	const raw = fleet.clusters.map((cluster) => {
		const cols = cluster.envs.map((e) => idx.get(e.tier)).filter((i): i is number => i !== undefined).sort((a, b) => a - b);
		let main = -1;
		let best = -1;
		for (const e of cluster.envs) {
			const i = idx.get(e.tier);
			if (i === undefined) continue;
			if (e.places > best || (e.places === best && i < main)) { best = e.places; main = i; }
		}
		return { cluster, main, cols, row: 0 };
	});
	/* greedy packing: a cluster takes the first row whose columns [min..max] of its span are free */
	const taken: boolean[][] = [];
	const order = [...raw].sort((a, b) => (a.main < 0 ? 1 : 0) - (b.main < 0 ? 1 : 0) || b.cols.length - a.cols.length || a.main - b.main);
	for (const p of order) {
		const lo = p.main < 0 ? 0 : p.cols[0]!, hi = p.main < 0 ? tiers.length - 1 : p.cols[p.cols.length - 1]!;
		let r = 0;
		for (;; r++) {
			const row = (taken[r] ??= []);
			let free = true;
			for (let c = lo; c <= hi; c++) if (row[c]) free = false;
			if (free) { for (let c = lo; c <= hi; c++) row[c] = true; break; }
		}
		p.row = r;
	}
	return { tiers, placements: raw, rows: taken.length };
}

/** one neutral word per cluster; what needs a person comes first (the model orders `attention`) */
export function stateWord(c: FleetCluster): string {
	return c.attention[0]?.word ?? 'Healthy';
}
export type MarkState = 'passed' | 'failed' | 'stuck' | 'paused' | 'behind';
export function stateMark(c: FleetCluster): MarkState {
	const k = c.attention[0]?.kind;
	return k === 'unreachable' ? 'failed' : k === 'slow' ? 'stuck' : k === 'flux-suspended' ? 'paused' : k === 'controller-behind' ? 'behind' : 'passed';
}

/** "47m", "3h", "2d" since an ISO time; null when unknown */
export function ageWord(iso: string | null, now: Date): string | null {
	if (!iso) return null;
	const ms = now.getTime() - new Date(iso).getTime();
	if (!Number.isFinite(ms)) return null;
	const m = Math.max(1, Math.round(ms / 60000));
	return m < 60 ? `${m}m` : m < 2880 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}

/** regions folded past `n` to a count */
export function foldRegions(regions: readonly string[], n: number, open: boolean): { shown: string[]; more: number } {
	if (open || regions.length <= n) return { shown: [...regions], more: 0 };
	return { shown: regions.slice(0, n), more: regions.length - n };
}

export const mapRollup = (f: Fleet): string => {
	const need = f.clusters.filter((c) => c.attention.length).length;
	return `${f.totals.clusters} ${f.totals.clusters === 1 ? 'cluster' : 'clusters'} · ${need ? `${need} needs you` : 'all current'}`;
};
