/**
 * DEPENDENCY MAP FOLDING (ported from the film restyle r3, opt1/fold.ts, 2026-11-29). Pure: no DOM, no Svelte.
 *
 * Role: a big estate is mostly calm services, and drawn one card each they are what makes the middle of the map busy (39 services: 37
 * wire crossings). Folding draws the calm part as one "+N services" cluster card per layer, so the wires that matter (held, failing, the
 * one the person is looking at) stand out. Rules:
 *   - never folded: a service at either end of a held wire, a failing service, the focal service and every service one wire away from it
 *     (its focal path), and every service the person expanded;
 *   - the rest folds into ONE cluster per layer (layers come from the whole estate, so a service keeps its layer whether its neighbours
 *     are folded or not, and expanding a cluster only moves cards along their layer);
 *   - a layer with one foldable service keeps it as a card (a "+1" card hides a name and saves nothing);
 *   - a small map (under FOLD_MIN services) never folds.
 * Wires into or out of folded services are redrawn to their cluster, one wire per pair (a cluster never wires to itself).
 */
import type { DepsEdge, DepsModel, DepsNode } from './model';
import { tiersOf } from './layered';

export const FOLD_MIN = 24;
export const CLUSTER_PREFIX = 'cluster:';
export const isCluster = (id: string) => id.startsWith(CLUSTER_PREFIX);

export type Cluster = { id: string; tier: number; members: string[] };
export type Folded = {
	/** the model the map draws: kept services, then one node per cluster (`cells` empty) */
	model: DepsModel;
	clusters: Map<string, Cluster>;
	/** service -> the cluster it is folded into */
	into: Map<string, string>;
	/** every drawn node's layer, from the whole estate (clusters on their members' layer); empty layers removed */
	tiers: Map<string, number>;
	/** services never folded because of what they are (held, failing, focal path), not because the person expanded them */
	pinned: Set<string>;
};

/** the services the fold must keep: held-wire ends, failing services, the focal and its neighbours */
export function pinnedOf(m: Pick<DepsModel, 'nodes' | 'edges'>, focal: string | null): Set<string> {
	const keep = new Set<string>();
	for (const n of m.nodes) if (n.failed) keep.add(n.id);
	for (const e of m.edges) if (e.held) (keep.add(e.provider), keep.add(e.consumer));
	if (focal && m.nodes.some((n) => n.id === focal)) {
		keep.add(focal);
		for (const e of m.edges) {
			if (e.consumer === focal) keep.add(e.provider);
			if (e.provider === focal) keep.add(e.consumer);
		}
	}
	return keep;
}

/** connected components of `ids` over `edges` (both ends inside `ids`): id -> component index */
function components(ids: readonly string[], edges: readonly DepsEdge[]): Map<string, number> {
	const inSet = new Set(ids);
	const adj = new Map<string, string[]>(ids.map((id) => [id, []]));
	for (const e of edges) if (inSet.has(e.provider) && inSet.has(e.consumer)) (adj.get(e.provider)!.push(e.consumer), adj.get(e.consumer)!.push(e.provider));
	const comp = new Map<string, number>();
	let k = 0;
	for (const s of ids) {
		if (comp.has(s)) continue;
		const q = [s];
		comp.set(s, k);
		while (q.length) for (const u of adj.get(q.pop()!)!) if (!comp.has(u)) (comp.set(u, k), q.push(u));
		k++;
	}
	return comp;
}

/**
 * Layers by DEPTH, providers first (the map reads left to right, top to bottom on a phone): every service that depends on nothing is
 * layer 0 (the estate's foundations), the ones that depend only on those are layer 1, and so on; a consumer sits one layer past its
 * deepest provider. Clusters then group
 * services of one kind of depth ("+6 services" of foundations), which is what a person folding the calm part of the estate expects.
 */
export function depthTiers(m: Pick<DepsModel, 'nodes' | 'edges'>): Map<string, number> {
	const provs = new Map<string, string[]>(m.nodes.map((n) => [n.id, []]));
	for (const e of m.edges) if (provs.has(e.consumer) && provs.has(e.provider) && e.consumer !== e.provider) provs.get(e.consumer)!.push(e.provider);
	const d = new Map<string, number>();
	const busy = new Set<string>();
	const depth = (id: string): number => {
		if (d.has(id)) return d.get(id)!;
		if (busy.has(id)) return 0;
		busy.add(id);
		const v = Math.max(-1, ...provs.get(id)!.map(depth)) + 1;
		busy.delete(id);
		d.set(id, v);
		return v;
	};
	m.nodes.forEach((n) => depth(n.id));
	return d;
}

export function foldModel(m: DepsModel, o: { focal?: string | null; expanded?: Iterable<string>; min?: number; group?: 'tier' | 'estate' | 'branch'; layers?: 'depth' | 'sugiyama' } = {}): Folded {
	const ids = m.nodes.map((n) => n.id);
	// layer 0 = the foundations (what depends on nothing); tiersOf counts from the consumers, so it is reversed to match
	const full = o.layers === 'depth' ? depthTiers(m) : (() => {
		const t = tiersOf(ids, m.edges);
		const top = Math.max(0, ...t.values());
		return new Map([...t].map(([id, v]) => [id, top - v]));
	})();
	const pinned = pinnedOf(m, o.focal ?? null);
	const open = new Set(o.expanded ?? []);
	const clusters = new Map<string, Cluster>();
	const into = new Map<string, string>();
	if (m.nodes.length >= (o.min ?? FOLD_MIN)) {
		const foldable = ids.filter((id) => !pinned.has(id) && !open.has(id));
		const group = o.group ?? 'estate';
		const comp = group === 'tier' ? null : components(group === 'estate' ? ids : foldable, m.edges);
		const byKey = new Map<string, string[]>();
		for (const id of foldable) {
			const k = `${full.get(id)}:${comp?.get(id) ?? 0}`;
			byKey.set(k, [...(byKey.get(k) ?? []), id]);
		}
		for (const [k, members] of [...byKey].sort((a, b) => parseInt(a[0]) - parseInt(b[0]))) {
			if (members.length < 2) continue;
			const t = parseInt(k);
			const id = `${CLUSTER_PREFIX}${k}`;
			clusters.set(id, { id, tier: t, members });
			for (const s of members) into.set(s, id);
		}
	}
	const at = (id: string) => into.get(id) ?? id;
	const nodes: DepsNode[] = m.nodes.filter((n) => !into.has(n.id));
	for (const c of clusters.values()) nodes.push({ id: c.id, name: `+${c.members.length} services`, depth: 0, cells: [], held: false, heldN: 0, failed: false });
	const seen = new Set<string>();
	const edges: DepsEdge[] = [];
	for (const e of m.edges) {
		const p = at(e.provider);
		const c = at(e.consumer);
		if (p === c) continue;
		const id = p === e.provider && c === e.consumer ? e.id : `${p}>${c}`;
		if (seen.has(`${c}>${p}`)) continue;
		seen.add(`${c}>${p}`);
		edges.push({ ...e, id, provider: p, consumer: c });
	}
	// layers: the whole estate's, with empty layers closed up
	const used = [...new Set(nodes.map((n) => (isCluster(n.id) ? clusters.get(n.id)!.tier : full.get(n.id)!)))].sort((a, b) => a - b);
	const tiers = new Map<string, number>();
	for (const n of nodes) tiers.set(n.id, used.indexOf(isCluster(n.id) ? clusters.get(n.id)!.tier : full.get(n.id)!));
	const order = m.order.filter((id) => !into.has(id));
	return { model: { ...m, nodes, edges, order }, clusters, into, tiers, pinned };
}
