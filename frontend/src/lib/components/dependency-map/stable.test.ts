/**
 * Opening a "+N services" group keeps the map still (stable.ts): the members take the card's place, only what stands below it in its
 * layer (and the estates under it) moves down, and closing returns every card to its place.
 */
import { describe, it, expect } from 'vitest';
import { layeredLayout, packRows, GRID as LGRID } from './layered';
import { foldModel, isCluster, FOLD_MIN } from './fold';
import { buildDepsModel, topBlocker, DEPS_WORDS, type DepsModel } from './model';
import { cardWidth, NODE_H, NODE_H_PHONE, ROW_PITCH_PHONE, NODE_W, GRID } from './geo';
import { openCross, openRows, tapService } from './stable';
import { DEPS_LARGE_SERVICES, DEPS_LARGE_EDGES } from '$lib/demo/deps-large-fixtures';
import type { GraphEdge, GraphNode, RolloutGraph } from '$lib/view-models/dependency-graph';

const HELD = new Set(['till-api', 'refunds-api', 'insights-web', 'helpdesk-web', 'metrics-hub']);
const ENVS = ['dev', 'staging', 'prod'];
function graphOf(names: readonly string[], deps: readonly { provider: string; consumer: string }[]): RolloutGraph {
	const nodes: GraphNode[] = names.flatMap((name) => ENVS.map((env, i) => ({ id: `/${name}-${env}/${name}`, cluster: '', namespace: `${name}-${env}`, name, env, envRank: i, unresolved: false, build: '1.2.0', candidateCount: 0, waiting: false, blocked: false, holds: [] })));
	const edges: GraphEdge[] = deps.flatMap((d) =>
		ENVS.map((env) => {
			const h = HELD.has(d.consumer) && env === 'prod' && deps.find((e) => e.consumer === d.consumer)!.provider === d.provider;
			return { key: `${d.consumer}>${d.provider}@${env}`, from: `/${d.provider}-${env}/${d.provider}`, to: `/${d.consumer}-${env}/${d.consumer}`, writer: 'contract', gate: 'g', state: h ? 'blocked' : 'open', contract: d.provider.replace(/-.*$/, ''), requiredVersion: h ? '^2.0.0' : null, providedVersion: '1.2.0', edgeKind: null, message: '', cyclic: false, held: h ? ['1.3.0'] : [] } as GraphEdge;
		})
	);
	return { nodes, edges, envs: ENVS, blockedEdges: edges.filter((e) => e.state === 'blocked'), hasCycle: false, unlinkedRollouts: 0 };
}
const FULL = buildDepsModel({ graph: graphOf(DEPS_LARGE_SERVICES, DEPS_LARGE_EDGES) });
const widthOf = (m: DepsModel) => (id: string) => (isCluster(id) ? NODE_W : cardWidth(m.nodes.find((n) => n.id === id)?.name ?? id, 6, DEPS_WORDS));
const PITCH = Math.ceil((NODE_H + 2 * GRID) / GRID) * GRID;
const focal = topBlocker(FULL);
const fold = (expanded: string[] = []) => foldModel(FULL, { focal, expanded, min: FOLD_MIN, group: 'estate', layers: 'depth' });

/** the folded map's widest card of each layer, so a column keeps its width however its cards are folded (what DependencyMap passes) */
const minColW = (() => {
	const f0 = fold();
	const out: number[] = [];
	for (const n of [...FULL.nodes, ...f0.model.nodes]) {
		const t = f0.tiers.get(f0.into.get(n.id) ?? n.id);
		if (t !== undefined) out[t] = Math.max(out[t] ?? 0, widthOf(FULL)(n.id));
	}
	return out.map((v) => v ?? 0);
})();
const lay = (f: ReturnType<typeof fold>, pin?: ReadonlyMap<string, number>) =>
	layeredLayout(f.model, { nodeH: NODE_H, widthOf: widthOf(FULL), focal, tiers: f.tiers, pinCross: pin, minColW, rowGap: 2 * GRID, colGap: 7 * GRID, restarts: 6, gutter: 2 * GRID });

describe('opening a group in place (left to right)', () => {
	const f0 = fold();
	const base = lay(f0);
	const cl = [...f0.clusters.values()].sort((a, b) => b.members.length - a.members.length);
	const open = (c = cl[0]) => {
		const f1 = fold(c.members);
		return { f1, l: lay(f1, openCross(base, f0, new Set(c.members), { h: NODE_H, pitch: PITCH })), c };
	};

	it('there are groups to open, and the base layout is what a fresh layout of the folded map draws', () => {
		expect(cl.length).toBeGreaterThan(1);
		expect(lay(f0).nodes.get(cl[0].id)).toEqual(base.nodes.get(cl[0].id));
	});
	it('every card outside the group\'s own layer (and the estates under it) stays exactly where it was', () => {
		for (const c of cl.slice(0, 3)) {
			const { l } = open(c);
			const layer = base.nodes.get(c.id)!.tier;
			const above = [...base.nodes.values()].filter((q) => q.id !== c.id && q.tier !== layer);
			// a card of another layer moves only when its estate stands under the opened one's
			const here = [...base.nodes.values()].filter((q) => q.tier === layer && q.id !== c.id);
			expect(above.length).toBeGreaterThan(0);
			// FULL is one connected estate: a card of another layer never moves at all
			for (const q of above) expect(l.nodes.get(q.id)!.y, `${q.id} (other layer)`).toBe(q.y);
			const moved = above.filter((q) => l.nodes.get(q.id)!.y !== q.y || l.nodes.get(q.id)!.x !== q.x);
			// x never moves for any card outside the group's layer: the columns are fixed
			for (const q of above) expect(l.nodes.get(q.id)!.x, q.id).toBe(q.x);
			for (const q of [...here, ...above]) expect(l.nodes.get(q.id)!.x, q.id).toBe(q.x);
			// whatever moved is on or below the opened group's own y, and only down
			const yc = base.nodes.get(c.id)!.y;
			for (const q of moved) {
				expect(l.nodes.get(q.id)!.y, q.id).toBeGreaterThan(q.y);
				expect(q.y).toBeGreaterThanOrEqual(yc - 1e-6 - 0);
			}
		}
	});
	it('the members appear in the group\'s layer, the first where the card stood, and no cards overlap', () => {
		for (const c of cl.slice(0, 3)) {
			const { l } = open(c);
			const q0 = base.nodes.get(c.id)!;
			const layer = q0.tier;
			c.members.forEach((m, i) => {
				const q = l.nodes.get(m)!;
				expect(q.tier).toBe(layer);
				expect(q.x).toBe(q0.x);
				expect(q.y).toBe(q0.y + i * PITCH);
				expect(q.y % LGRID).toBe(0);
			});
			const ps = [...l.nodes.values()];
			for (let i = 0; i < ps.length; i++)
				for (let j = i + 1; j < ps.length; j++) {
					const a = ps[i];
					const b = ps[j];
					expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} / ${b.id}`).toBe(true);
				}
		}
	});
	it('a card below the group in its layer moves down by exactly what the members add', () => {
		const { l, c } = open();
		const q0 = base.nodes.get(c.id)!;
		const below = [...base.nodes.values()].filter((q) => q.tier === q0.tier && q.y > q0.y && !isCluster(q.id));
		for (const q of below) expect(l.nodes.get(q.id)!.y - q.y).toBe((c.members.length - 1) * PITCH);
	});
	it('closing it again is the folded layout itself: every card back in its place', () => {
		const { l } = open();
		expect(l.nodes.size).toBeGreaterThan(base.nodes.size);
		const again = lay(fold());
		for (const [id, q] of base.nodes) expect(again.nodes.get(id)).toEqual(q);
	});
	it('two groups open at once: still nothing moves sideways, and no overlaps', () => {
		const a = cl[0];
		const b = cl.find((c) => c.id !== a.id && base.nodes.get(c.id)!.tier !== base.nodes.get(a.id)!.tier) ?? cl[1];
		const open2 = new Set([...a.members, ...b.members]);
		const f1 = fold([...open2]);
		const l = lay(f1, openCross(base, f0, open2, { h: NODE_H, pitch: PITCH }));
		for (const [id, q] of base.nodes) if (!isCluster(id)) expect(l.nodes.get(id)!.x, id).toBe(q.x);
		const ps = [...l.nodes.values()];
		for (let i = 0; i < ps.length; i++)
			for (let j = i + 1; j < ps.length; j++) {
				const p = ps[i];
				const r = ps[j];
				expect(p.x + p.w <= r.x || r.x + r.w <= p.x || p.y + p.h <= r.y || r.y + r.h <= p.y, `${p.id} / ${r.id}`).toBe(true);
			}
	});
	it('every wire is still drawn, provider left of consumer', () => {
		const { f1, l } = open();
		for (const e of f1.model.edges) {
			expect(l.routes.has(e.id), e.id).toBe(true);
			expect(l.nodes.get(e.provider)!.x).toBeLessThan(l.nodes.get(e.consumer)!.x);
		}
	});
});

describe('opening a group in place (phones, top-down)', () => {
	const cols = 3;
	const cardW = Math.floor((390 - 16 - (cols + 0.5) * 8) / cols);
	const g = { cols, cardW, gutter: 8 };
	const f0 = fold();
	const rows0 = packRows(f0.model.nodes.map((n) => n.id), f0.model.edges, cols);
	const lay2 = (f: ReturnType<typeof fold>, rows: ReadonlyMap<string, number>, pin?: ReadonlyMap<string, number>) =>
		layeredLayout(f.model, { nodeH: NODE_H_PHONE, widthOf: widthOf(FULL), focal, tiers: rows, pinCross: pin, whole: true, tierGap: ROW_PITCH_PHONE - Math.ceil(NODE_H_PHONE / GRID) * GRID, orient: 'tb', rowGap: GRID, colGap: 7 * GRID, restarts: 6, cardW, perRow: cols, gutter: 8 });
	const base = lay2(f0, rows0);
	it('members fill the group\'s row, the rest go on rows under it, every card above and beside stays put', () => {
		const c = [...f0.clusters.values()].sort((a, b) => b.members.length - a.members.length)[0];
		const f1 = fold(c.members);
		const r = openRows({ rows: rows0, cross: base.cross!, span: (id) => ((base.nodes.get(id)?.w ?? 0) > cardW + 1 ? 2 : 1) }, f0, new Set(c.members), g, () => 1);
		const l = lay2(f1, r.rows, r.cross);
		const row0 = rows0.get(c.id)!;
		for (const [id, q] of base.nodes) {
			if (id === c.id) continue;
			const n = l.nodes.get(id)!;
			expect(n.x, id).toBe(q.x);
			if ((rows0.get(id) ?? 0) < row0) expect(n.y, id).toBe(q.y);
			else if (rows0.get(id) === row0) expect(n.y, id).toBe(q.y);
			else expect(n.y, id).toBeGreaterThanOrEqual(q.y);
		}
		for (const m of c.members) expect(r.rows.get(m)!).toBeGreaterThanOrEqual(row0);
		for (const e of f1.model.edges) expect(l.nodes.get(e.provider)!.y, e.id).toBeLessThan(l.nodes.get(e.consumer)!.y);
		// closing: the folded layout again
		const again = lay2(fold(), rows0);
		for (const [id, q] of base.nodes) expect(again.nodes.get(id)).toEqual(q);
	});
});

describe('a tap on a service while a group is open', () => {
	it('keeps the group open and the layout as it was', () => {
		const f0 = fold();
		const base = lay(f0);
		const c = [...f0.clusters.values()][0];
		const state = { refocus: null as string | null, expanded: c.members };
		const next = tapService(state, f0.model.nodes.find((n) => !isCluster(n.id) && n.id !== focal)!.id);
		expect(next.expanded).toEqual(c.members);
		expect(next.refocus).toBe(state.refocus);
		const draw = (e: readonly string[]) => lay(fold([...e]), openCross(base, f0, new Set(e), { h: NODE_H, pitch: PITCH }));
		const a = draw(state.expanded);
		const b = draw(next.expanded);
		for (const [id, q] of a.nodes) expect(b.nodes.get(id)).toEqual(q);
		expect(b.nodes.size).toBe(a.nodes.size);
		// with nothing open the tap still makes the service the focal
		expect(tapService({ refocus: null, expanded: [] }, 'x')).toEqual({ refocus: 'x', expanded: [] });
	});
});
