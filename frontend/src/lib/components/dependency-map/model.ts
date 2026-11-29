/**
 * THE DEPENDENCY MAP'S SERVICE GRAPH (film Grow chapter, exp/overview-film-deps 2026-11-29). Pure: no Svelte, no fetch.
 *
 * Role: the map draws one card per SERVICE (a Rollout name), the way the landing film's Grow chapter does (film5.js depMap()), while
 * the product's own graph (`dependency-graph.ts`, a node per (service, environment), an edge per RolloutGate) stays the one source of
 * truth. This folds that graph: a node gathers a service's places, an edge gathers every CONTRACT gate between two services (promotion
 * gates stay inside a node: they are environments of one service, and the map draws services). Nothing here re-reads the API, so a
 * held link on the map is exactly a blocked edge of `RolloutGraph`, and the map's held count is `heldRollouts(graph)`, the banner's.
 *
 * The shape (`DepsModel`) is the one the ported layout (layered.ts) and fold (fold.ts) take.
 */
import type { GraphEdge, GraphNode, RolloutGraph } from '$lib/view-models/dependency-graph';
import { heldRollouts } from '$lib/view-models/dependency-graph';

export type CellMark = 'ok' | 'checking' | 'deploying' | 'failed' | 'wait';
export type DepsCell = {
	env: string;
	/** the build this place runs, in the product's display form */
	build: string | null;
	mark: CellMark;
	/** a dependency gate holds a newer build here (the rollout is one of `heldRollouts`) */
	held: boolean;
};
/** the one state word a card prints (closed set: the card reserves the widest) */
export const DEPS_WORDS = ['Deployed', 'Deploying', 'Checking', 'Held', 'Failed', 'Waiting'] as const;
export type DepsWord = (typeof DEPS_WORDS)[number];
export type DepsNode = {
	id: string;
	name: string;
	/** longest provider chain above it (0 = depends on nothing) */
	depth: number;
	cells: DepsCell[];
	held: boolean;
	/** how many of its rollouts are held (the unit the banner counts) */
	heldN: number;
	failed: boolean;
	/** the furthest place's build (the card's version) */
	version?: string;
	/** the worst place's state, in one word */
	word?: DepsWord;
};
export type DepsEdge = {
	id: string;
	provider: string;
	consumer: string;
	held: boolean;
	/** the contract name the gate checks (`payments`) */
	contract?: string | null;
	/** held only: the range the held build asks of the provider (`^6.0.0`), as the Gates tab names it */
	need?: string | null;
	/**
	 * satisfied only: the range the consumer's DEPLOYED release declares for this contract (`Rollout.status.history[0].version.requires
	 * [spec.contract]`), drawn as the film's green pill. Set only when every place of the pair agrees on one range; otherwise null (never
	 * half a relation).
	 */
	range?: string | null;
};
export type DepsModel = {
	/** every held rollout (`heldRollouts(graph)`), drawn or not: the map's rollup, the banner's number */
	heldRollouts?: number;
	nodes: DepsNode[];
	edges: DepsEdge[];
	envs: string[];
	/** node ids, deepest chain first (the layout's stable order) */
	order: string[];
};

const MARK_RANK: Record<CellMark, number> = { ok: 0, wait: 1, checking: 2, deploying: 3, failed: 4 };

/** the card's one word: the worst place wins; a service that runs nowhere yet is Waiting */
export function wordOf(cells: readonly DepsCell[]): DepsWord {
	if (cells.some((c) => c.mark === 'failed')) return 'Failed';
	if (cells.some((c) => c.held)) return 'Held';
	if (cells.some((c) => c.mark === 'deploying')) return 'Deploying';
	if (cells.some((c) => c.mark === 'checking')) return 'Checking';
	if (cells.length && cells.every((c) => c.mark === 'wait' && !c.build)) return 'Waiting';
	return 'Deployed';
}

export type MapInputs = {
	graph: Pick<RolloutGraph, 'nodes' | 'edges' | 'blockedEdges' | 'envs'>;
	/** a place's bake state (the page reads it off the rollout's newest history entry) */
	markOf?: (n: GraphNode) => CellMark;
	/** the range a held contract edge's own build asks (the page's `heldRequirement`, the Gates tab's reading) */
	needOf?: (e: GraphEdge) => string | null;
	/** an open contract edge: the range the consumer's deployed release declares for the contract (`requires[contract]`), or null */
	rangeOf?: (e: GraphEdge) => string | null;
};

export function buildDepsModel({ graph, markOf, needOf, rangeOf }: MapInputs): DepsModel {
	const held = new Set(heldRollouts(graph).map((n) => n.id));
	const byName = new Map<string, DepsNode>();
	const nameOf = new Map<string, string>();
	for (const g of graph.nodes) {
		nameOf.set(g.id, g.name);
		const n = byName.get(g.name) ?? { id: g.name, name: g.name, depth: 0, cells: [], held: false, heldN: 0, failed: false };
		const cell: DepsCell = { env: g.env, build: g.build, mark: markOf?.(g) ?? (g.build ? 'ok' : 'wait'), held: held.has(g.id) };
		if (cell.held) n.heldN++;
		// two rollouts of one name in one environment (two clusters, two regions): one cell, the worse mark wins
		const dup = n.cells.find((c) => c.env === g.env);
		if (!dup) n.cells.push(cell);
		else {
			if (MARK_RANK[cell.mark] > MARK_RANK[dup.mark]) dup.mark = cell.mark;
			if (cell.held) dup.held = true;
			if (!dup.build) dup.build = cell.build;
		}
		byName.set(g.name, n);
	}
	const edgeMap = new Map<string, DepsEdge>();
	/** per service pair: the ranges its open places declare (undefined = a place declares none) */
	const ranges = new Map<string, (string | null)[]>();
	for (const e of graph.edges) {
		if (e.writer !== 'contract') continue;
		const provider = nameOf.get(e.from);
		const consumer = nameOf.get(e.to);
		if (!provider || !consumer || provider === consumer) continue;
		const id = `${provider}>${consumer}`;
		const cur = edgeMap.get(id) ?? { id, provider, consumer, held: false, contract: e.contract, need: null };
		if (e.state === 'blocked') {
			cur.held = true;
			cur.need = cur.need ?? needOf?.(e) ?? e.requiredVersion ?? null;
		} else if (e.state === 'clear') ranges.set(id, [...(ranges.get(id) ?? []), e.providedVersion ? (rangeOf?.(e) ?? null) : null]);
		edgeMap.set(id, cur);
	}
	for (const [id, rs] of ranges) {
		const cur = edgeMap.get(id)!;
		const one = new Set(rs);
		cur.range = !cur.held && one.size === 1 ? ([...one][0] ?? null) : null;
	}
	const edges = [...edgeMap.values()];
	const into = new Map<string, string[]>();
	for (const e of edges) into.set(e.consumer, [...(into.get(e.consumer) ?? []), e.provider]);
	const memo = new Map<string, number>();
	const depthOf = (id: string, seen: Set<string>): number => {
		if (memo.has(id)) return memo.get(id)!;
		if (seen.has(id)) return 0;
		seen.add(id);
		const d = Math.max(-1, ...(into.get(id) ?? []).map((p) => depthOf(p, seen))) + 1;
		seen.delete(id);
		memo.set(id, d);
		return d;
	};
	const order = (e: string) => graph.envs.indexOf(e);
	// a service with no contract link is not on the map (promotion-only services are the Environments page's drawing)
	const wired = new Set(edges.flatMap((e) => [e.provider, e.consumer]));
	const nodes = [...byName.values()]
		.filter((n) => wired.has(n.id))
		.map((n) => {
			n.cells.sort((a, b) => order(a.env) - order(b.env));
			n.depth = depthOf(n.id, new Set());
			n.held = n.cells.some((c) => c.held);
			n.failed = n.cells.some((c) => c.mark === 'failed');
			n.version = [...n.cells].reverse().find((c) => c.build)?.build ?? '';
			n.word = wordOf(n.cells);
			return n;
		});
	nodes.sort((a, b) => b.depth - a.depth || a.name.localeCompare(b.name));
	const envs = graph.envs.filter((v) => nodes.some((n) => n.cells.some((c) => c.env === v)));
	return { nodes, edges, envs, order: nodes.map((n) => n.id), heldRollouts: held.size };
}

/** the default centre: the provider that holds the most consumers (the blocker the banner names first), else null */
export function topBlocker(m: Pick<DepsModel, 'edges'>): string | null {
	const holds = new Map<string, Set<string>>();
	for (const e of m.edges) if (e.held) holds.set(e.provider, (holds.get(e.provider) ?? new Set()).add(e.consumer));
	let best: string | null = null;
	for (const [id, c] of holds) if (!best || c.size > holds.get(best)!.size || (c.size === holds.get(best)!.size && id < best)) best = id;
	return best;
}

/** `?q=` narrowing: the services whose name holds `q`, plus one hop, so a search still shows the shape */
export function narrow(m: DepsModel, q: string): DepsModel {
	const s = q.trim().toLowerCase();
	if (!s) return m;
	const hit = new Set(m.nodes.filter((n) => n.name.toLowerCase().includes(s)).map((n) => n.id));
	const keep = new Set(hit);
	for (const e of m.edges) if (hit.has(e.provider) || hit.has(e.consumer)) (keep.add(e.provider), keep.add(e.consumer));
	return { ...m, nodes: m.nodes.filter((n) => keep.has(n.id)), edges: m.edges.filter((e) => keep.has(e.provider) && keep.has(e.consumer)), order: m.order.filter((id) => keep.has(id)) };
}
