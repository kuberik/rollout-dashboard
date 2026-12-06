/**
 * The dependency map's pure half (film Grow chapter, exp/overview-film-deps): the layered layout and fold ported from the film restyle
 * r3, the service model folded from main's RolloutGraph, and the geometry that keeps names whole and text over the 11px floor.
 */
import { describe, it, expect } from 'vitest';
import { layeredLayout, packRows, wireCrossings, GRID as LGRID } from './layered';
import { foldModel, pinnedOf, isCluster, FOLD_MIN } from './fold';
import { buildDepsModel, narrow, topBlocker, wordOf, DEPS_WORDS, type DepsModel } from './model';
import { cardWidth, cardWidthPhone, nameEm, NODE_H, NODE_H_PHONE, ROW_PITCH_PHONE, NODE_W, MIN_K, T, GRID } from './geo';
import { DEPS_CALM_SERVICES, DEPS_CALM_EDGES } from '$lib/demo/deps-calm-fixtures';
import { fitView, zoomAt, boundsOf } from './camera';
import { heldRollouts, type GraphEdge, type GraphNode, type RolloutGraph } from '$lib/view-models/dependency-graph';
import { DEPS_LARGE_SERVICES, DEPS_LARGE_EDGES } from '$lib/demo/deps-large-fixtures';

const HELD = new Set(['till-api', 'refunds-api', 'insights-web', 'helpdesk-web', 'metrics-hub']);
const ENVS = ['dev', 'staging', 'prod'];

/** a RolloutGraph the way buildRolloutGraph shapes it: one node per (service, env), one contract edge per (consumer, provider, env) */
function graphOf(names: readonly string[], deps: readonly { provider: string; consumer: string }[], held: (c: string, p: string, env: string) => boolean): RolloutGraph {
	const nodes: GraphNode[] = names.flatMap((name) =>
		ENVS.map((env, i) => ({ id: `/${name}-${env}/${name}`, cluster: '', namespace: `${name}-${env}`, name, env, envRank: i, unresolved: false, build: '1.2.0', candidateCount: 0, waiting: false, blocked: false, holds: [] }))
	);
	const firstOf = new Map<string, string>();
	for (const d of deps) if (!firstOf.has(d.consumer)) firstOf.set(d.consumer, d.provider);
	const edges: GraphEdge[] = deps.flatMap((d) =>
		ENVS.map((env) => {
			const h = held(d.consumer, d.provider, env);
			return {
				key: `${d.consumer}>${d.provider}@${env}`,
				from: `/${d.provider}-${env}/${d.provider}`,
				to: `/${d.consumer}-${env}/${d.consumer}`,
				writer: 'contract',
				gate: 'g',
				state: h ? 'blocked' : 'open',
				contract: d.provider.replace(/-.*$/, ''),
				requiredVersion: h ? '^2.0.0' : null,
				providedVersion: '1.2.0',
				edgeKind: null,
				message: '',
				cyclic: false,
				held: h ? ['1.3.0'] : []
			} as GraphEdge;
		})
	);
	return { nodes, edges, envs: ENVS, blockedEdges: edges.filter((e) => e.state === 'blocked'), hasCycle: false, unlinkedRollouts: 0 };
}

const LARGE = graphOf(DEPS_LARGE_SERVICES, DEPS_LARGE_EDGES, (c, p, env) => HELD.has(c) && env === 'prod' && DEPS_LARGE_EDGES.find((e) => e.consumer === c)!.provider === p);
const FULL = buildDepsModel({ graph: LARGE });
const widthOf = (m: DepsModel) => (id: string) => (isCluster(id) ? NODE_W : cardWidth(m.nodes.find((n) => n.id === id)?.name ?? id, 6, DEPS_WORDS));
const draw = (m: DepsModel, o: { focal?: string | null; expanded?: string[]; phone?: boolean; cols?: number } = {}) => {
	const focal = o.focal === undefined ? topBlocker(m) : o.focal;
	const big = m.nodes.length >= FOLD_MIN;
	const f = foldModel(m, { focal, expanded: o.expanded, min: big ? FOLD_MIN : Infinity, group: 'estate', layers: 'depth' });
	const w = widthOf(m);
	// phone: DependencyMap's r3 path (390 wide: 3 columns of 115, 8px gutters, rows packed, 175 apart)
	const cols = o.cols ?? 3;
	const cardW = o.phone ? Math.floor((390 - 16 - (cols + 0.5) * 8) / cols) : Math.ceil(Math.max(...f.model.nodes.map((n) => w(n.id))) / (2 * GRID)) * 2 * GRID;
	const tiers = o.phone ? packRows(f.model.nodes.map((n) => n.id), f.model.edges, cols) : big ? f.tiers : undefined;
	const l = layeredLayout(f.model, { nodeH: o.phone ? NODE_H_PHONE : NODE_H, widthOf: w, focal, tiers, whole: o.phone, tierGap: o.phone ? ROW_PITCH_PHONE - Math.ceil(NODE_H_PHONE / GRID) * GRID : undefined, orient: o.phone ? 'tb' : 'lr', rowGap: 2 * GRID, colGap: 7 * GRID, restarts: 6, cardW, perRow: o.phone ? cols : undefined, gutter: o.phone ? 8 : 2 * GRID });
	return { f, l, focal };
};

describe('dependency map model (folded from the RolloutGraph)', () => {
	it('one node per service, one edge per consumer -> provider, every place a cell', () => {
		expect(FULL.nodes).toHaveLength(DEPS_LARGE_SERVICES.length);
		expect(FULL.edges).toHaveLength(DEPS_LARGE_EDGES.length);
		for (const n of FULL.nodes) expect(n.cells.map((c) => c.env)).toEqual(ENVS);
	});
	it('the held count is heldRollouts(graph): the banner and the map count one list', () => {
		expect(FULL.heldRollouts).toBe(heldRollouts(LARGE).length);
		expect(FULL.heldRollouts).toBe(HELD.size);
		expect(FULL.nodes.filter((n) => n.word === 'Held').map((n) => n.name).sort()).toEqual([...HELD].sort());
	});
	it('a held edge carries the range its build asks; needOf (the Gates tab reading) wins over the edge range', () => {
		const held = FULL.edges.filter((e) => e.held);
		expect(held).toHaveLength(HELD.size);
		for (const e of held) expect(e.need).toBe('^2.0.0');
		const m = buildDepsModel({ graph: LARGE, needOf: () => '~3.1.0' });
		for (const e of m.edges.filter((x) => x.held)) expect(e.need).toBe('~3.1.0');
		for (const e of m.edges.filter((x) => !x.held)) expect(e.need).toBeNull();
	});
	it('a satisfied edge carries the range the consumer deployed (requires[contract]) only when every place agrees; held edges none', () => {
		const g = graphOf(['a', 'b', 'c'], [{ provider: 'a', consumer: 'b' }, { provider: 'a', consumer: 'c' }, { provider: 'b', consumer: 'c' }], (c, p, env) => c === 'c' && p === 'b' && env === 'prod');
		for (const e of g.edges) e.state = e.state === 'blocked' ? 'blocked' : 'clear';
		// b asks ^1.0.0 everywhere; c asks ^1.0.0 of a in dev/staging but ~1.2.0 in prod (disagree -> no pill)
		const m = buildDepsModel({ graph: g, rangeOf: (e) => (e.to.includes('/b-') ? '^1.0.0' : e.to.includes('prod') ? '~1.2.0' : '^1.0.0') });
		const by = (id: string) => m.edges.find((e) => e.id === id)!;
		expect(by('a>b').range).toBe('^1.0.0');
		expect(by('a>c').range).toBeNull();
		expect(by('b>c').held).toBe(true);
		expect(by('b>c').range).toBeNull();
		// no rangeOf (no requires on the deployed release): no pill
		expect(buildDepsModel({ graph: g }).edges.every((e) => !e.range)).toBe(true);
	});
	it('promotion edges stay inside a node: only contract edges are wires', () => {
		const g = graphOf(['a', 'b'], [{ provider: 'a', consumer: 'b' }], () => false);
		g.edges.push({ ...g.edges[0], key: 'p', from: '/b-dev/b', to: '/b-staging/b', writer: 'promotion', state: 'blocked', contract: null });
		g.blockedEdges = g.edges.filter((e) => e.state === 'blocked');
		const m = buildDepsModel({ graph: g });
		expect(m.edges.map((e) => e.id)).toEqual(['a>b']);
		// a rollout held by promotion is still held: never Deployed
		expect(m.nodes.find((n) => n.id === 'b')!.word).toBe('Held');
	});
	it('the word: worst place wins; failed beats held beats moving', () => {
		const c = (mark: 'ok' | 'checking' | 'deploying' | 'failed' | 'wait', held = false, build: string | null = '1.0.0') => ({ env: 'dev', build, mark, held });
		expect(wordOf([c('ok'), c('ok')])).toBe('Deployed');
		expect(wordOf([c('ok'), c('ok', true)])).toBe('Held');
		expect(wordOf([c('deploying'), c('ok', true)])).toBe('Held');
		expect(wordOf([c('failed'), c('ok', true)])).toBe('Failed');
		expect(wordOf([c('checking')])).toBe('Checking');
		expect(wordOf([c('wait', false, null)])).toBe('Waiting');
	});
	it('?q= keeps the matches and one hop', () => {
		const m = narrow(FULL, 'basket');
		expect(m.nodes.some((n) => n.id === 'basket-api')).toBe(true);
		for (const e of m.edges) expect(m.nodes.some((n) => n.id === e.provider) && m.nodes.some((n) => n.id === e.consumer)).toBe(true);
		expect(m.nodes.length).toBeLessThan(FULL.nodes.length);
	});
});

describe('layered layout and fold (ported from the film restyle r3)', () => {
	it('every provider sits left of each of its consumers; every wire is routed, consumer near edge to provider far edge', () => {
		const { f, l } = draw(FULL);
		for (const e of f.model.edges) {
			const c = l.nodes.get(e.consumer)!;
			const p = l.nodes.get(e.provider)!;
			expect(p.x + p.w).toBeLessThan(c.x);
			const pts = l.routes.get(e.id)!.pts;
			expect(pts.length).toBeGreaterThanOrEqual(2);
			// the wire leaves the consumer's LEFT edge (its gate) and arrives at the provider's RIGHT edge (its port)
			expect(pts[0].x).toBe(c.x);
			expect(pts[pts.length - 1].x).toBe(p.x + p.w);
			expect(pts[0].x).toBeGreaterThan(pts[pts.length - 1].x);
		}
	});
	it('no two cards overlap; card corners on the dotted grid', () => {
		for (const phone of [false, true]) {
			const { l } = draw(FULL, { phone });
			const ps = [...l.nodes.values()];
			for (let i = 0; i < ps.length; i++)
				for (let j = i + 1; j < ps.length; j++) {
					const a = ps[i];
					const b = ps[j];
					const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
					expect(apart, `${a.id} / ${b.id}`).toBe(true);
				}
			if (!phone) for (const p of ps) expect(p.y % LGRID).toBe(0);
		}
	});
	it('a big estate folds; a held wire end, the focal and its neighbours never fold', () => {
		const { f, focal } = draw(FULL);
		expect(f.clusters.size).toBeGreaterThan(0);
		const pinned = pinnedOf(FULL, focal);
		for (const id of pinned) expect(f.into.has(id), id).toBe(false);
		for (const e of FULL.edges.filter((x) => x.held)) expect(f.model.edges.some((x) => x.id === e.id && x.held)).toBe(true);
		for (const c of f.clusters.values()) expect(c.members.length).toBeGreaterThanOrEqual(2);
	});
	it('opening a cluster draws its services and keeps every other card', () => {
		const a = draw(FULL);
		const c = [...a.f.clusters.values()][0];
		const b = draw(FULL, { expanded: c.members });
		for (const m of c.members) expect(b.l.nodes.has(m)).toBe(true);
		for (const id of a.l.nodes.keys()) if (!isCluster(id)) expect(b.l.nodes.has(id), id).toBe(true);
		expect(b.l.nodes.has(c.id)).toBe(false);
	});
	it('the folded drawing has fewer crossings than the whole estate', () => {
		const n = (l: ReturnType<typeof draw>['l']) => wireCrossings([...l.routes.values()].map((r) => ({ a: r.provider, b: r.consumer, line: r.line })));
		const folded = draw(FULL).l;
		const whole = layeredLayout(FULL, { nodeH: NODE_H, widthOf: widthOf(FULL), focal: topBlocker(FULL), rowGap: 2 * GRID, colGap: 7 * GRID });
		expect(n(folded)).toBeLessThan(n(whole));
	});
	it('the top blocker is the provider holding the most consumers', () => {
		expect(topBlocker({ edges: [{ id: '1', provider: 'a', consumer: 'x', held: true }, { id: '2', provider: 'b', consumer: 'x', held: true }, { id: '3', provider: 'b', consumer: 'y', held: true }] })).toBe('b');
		expect(topBlocker({ edges: [{ id: '1', provider: 'a', consumer: 'x', held: false }] })).toBeNull();
	});
});

describe('geometry: names whole, text over the 11px floor', () => {
	it('every card holds its full name and both rows at world size', () => {
		for (const name of [...DEPS_LARGE_SERVICES, 'a-very-long-service-name-for-the-billing-estate']) {
			const w = cardWidth(name, 12, DEPS_WORDS);
			expect(w).toBeGreaterThanOrEqual(NODE_W);
			expect(w).toBeGreaterThanOrEqual(12 + T.glyph + 8 + nameEm(name) * T.name + 12);
			expect(cardWidthPhone(name, 9)).toBeGreaterThanOrEqual(T.phone.pad + T.phone.glyph + 6 + nameEm(name) * T.phone.name + T.phone.pad);
		}
	});
	it('the smallest world text drawn at the zoom floor is at least 11px on screen', () => {
		expect(T.small * MIN_K).toBeGreaterThanOrEqual(11);
		// the phone map is drawn 1:1 (r3): its 11px type stays 11px
		expect(T.phone.small).toBeGreaterThanOrEqual(11);
		expect(T.phone.name).toBeGreaterThanOrEqual(11);
	});
	it('the fit never draws under the floor nor over 1:1; zoom keeps the point under the cursor', () => {
		const tiny = fitView({ x: 0, y: 0, w: 200, h: 100 }, { w: 1200, h: 800 }, { minZoom: MIN_K, maxZoom: 1 });
		expect(tiny.k).toBe(1);
		const huge = fitView({ x: 0, y: 0, w: 9000, h: 6000 }, { w: 1200, h: 800 }, { minZoom: MIN_K, maxZoom: 1 });
		expect(huge.k).toBe(MIN_K);
		const z = zoomAt({ x: 10, y: 20, k: 1 }, { x: 100, y: 100 }, 1.25);
		expect((100 - z.x) / z.k).toBeCloseTo((100 - 10) / 1);
		expect(boundsOf(new Map([['a', { x: 10, y: 10, w: 5, h: 5 }], ['b', { x: 30, y: 0, w: 10, h: 10 }]]), ['a', 'b'])).toEqual({ x: 10, y: 0, w: 30, h: 15 });
	});
});

describe('phone grid (film Grow phone layout, r3)', () => {
	const CALM = buildDepsModel({ graph: graphOf(DEPS_CALM_SERVICES, DEPS_CALM_EDGES, (c, p, env) => env === 'prod' && DEPS_CALM_EDGES.some((e) => e.held && e.consumer === c && e.provider === p)) });
	const rowsOf = (l: ReturnType<typeof layeredLayout>) => {
		const rows = new Map<number, number>();
		for (const p of l.nodes.values()) rows.set(Math.round(p.y), (rows.get(Math.round(p.y)) ?? 0) + 1);
		return [...rows.entries()].sort((a, b) => a[0] - b[0]);
	};
	it('no card alone on a row, never more than the columns, dependencies above their dependents', () => {
		for (const [m, cols] of [[CALM, 3], [CALM, 2], [FULL, 3], [FULL, 2]] as const) {
			const { f, l } = draw(m, { phone: true, cols });
			const rows = rowsOf(l);
			// three columns: never one alone; two columns (a name too long for a third): an odd count leaves exactly one row of one
			const lone = rows.filter(([, n]) => n === 1).length;
			expect(rows.every(([, n]) => n <= cols), `${cols} cols: ${rows.map(([, n]) => n).join(',')}`).toBe(true);
			// the one shape the rule cannot meet: a single service every other one depends on must sit above them all, alone
			const sinks = f.model.nodes.filter((n) => !f.model.edges.some((e) => e.consumer === n.id));
			const forced = sinks.length === 1 && rows[0][1] === 1 ? 1 : 0;
			expect(lone, `${cols} cols: ${rows.map(([, n]) => n).join(',')}`).toBeLessThanOrEqual(cols === 2 ? forced + ((l.nodes.size - forced) % 2) : forced);
			if (m === CALM && cols === 3) expect(lone).toBe(0);
			for (const e of f.model.edges) expect(l.nodes.get(e.provider)!.y).toBeLessThan(l.nodes.get(e.consumer)!.y);
		}
	});
	it('the calm estate fills a dense 3-column grid, rows 175 apart (the film phone: 3 + 3 + 3 + 2 visible)', () => {
		const { l } = draw(CALM, { phone: true, cols: 3 });
		const rows = rowsOf(l);
		expect(rows.slice(0, 3).map(([, n]) => n)).toEqual([3, 3, 3]);
		const ys = rows.map(([y]) => y);
		expect(ys.slice(1).map((y, i) => y - ys[i])).toEqual(Array(ys.length - 1).fill(ROW_PITCH_PHONE));
		// every calm name fits the third column at 390 (DependencyMap only drops to 2 columns when one does not)
		for (const n of DEPS_CALM_SERVICES) expect(cardWidthPhone(n, 6)).toBeLessThanOrEqual(Math.floor((390 - 16 - 3.5 * 8) / 3));
	});
	it('packRows: a lone card on a row takes a neighbour from the row above; a separate estate fills a row', () => {
		const E = (consumer: string, provider: string) => ({ id: `${consumer}>${provider}`, consumer, provider });
		const sizes = (t: Map<string, number>) => [...new Set(t.values())].sort((a, b) => a - b).map((r) => [...t.values()].filter((v) => v === r).length);
		expect(sizes(packRows(['a', 'b', 'c', 'd'], [], 3))).toEqual([2, 2]);
		expect(sizes(packRows(['a', 'b', 'c', 'd', 'e', 'f', 'g'], [], 3))).toEqual([3, 2, 2]);
		// a one-card estate (z) sits beside a, not alone on a row of its own
		const u = packRows(['a', 'b', 'c', 'z'], [E('a', 'b'), E('a', 'c')], 3);
		expect(sizes(u)).toEqual([2, 2]);
		expect(u.get('b')!).toBeLessThan(u.get('a')!);
	});
});

