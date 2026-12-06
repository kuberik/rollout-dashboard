/**
 * DEPENDENCY MAP LAYOUT (ported from the film restyle r3, opt1/layered.ts, 2026-11-29): a layered (Sugiyama) drawing modelled on the landing film's Grow chapter
 * (film5.js depMap()). Pure: no DOM, no Svelte, so the map, the ?play=deps scene and the tests share one placement.
 *
 *   1. tiers      (computed consumers-first, mirrored at the end: Luka 2026-12-06 wants providers LEFT, consumers right, like everything else
 *                 on the page.) Consumers left, providers right while the engine runs. A provider
 *                 sits one tier right of its furthest consumer; a service nothing consumes is pulled right to sit just left of its
 *                 nearest provider, so a front door does not float at the far left.
 *   2. order      long wires get one invisible waypoint per tier they cross; then barycentre sweeps (down and up, 24 passes) plus
 *                 adjacent-swap transposition minimise crossings. The best order seen wins.
 *   3. rows       each tier is placed by weighted isotonic regression (pool-adjacent-violators): every card wants the mean height of its
 *                 neighbours, cards keep one row gap, the focal service is anchored, and each tier is drawn toward the centre line, so
 *                 the focal sits in the middle with its direct dependencies beside it.
 *   4. grid       every card's top-left corner lands on the 24px dotted ground. Columns are the widest card of the tier plus one even
 *                 gap, so tiers sit at even gaps whatever the name lengths.
 *   5. wires      orthogonal with 10px rounded elbows, as the film draws them. A wire leaves the consumer's GATE (its right edge,
 *                 middle: the contract it checks), runs through its waypoints and turns in its own channel inside each gap; it enters
 *                 the provider at a port spread along the provider's left edge, ordered by where it comes from. Channels are ordered
 *                 so two wires that do not swap order never cross (lower source turns first when going down, upper when going up).
 *
 * The focal service is the ?q= match (a held one first), else the blocker that holds the most consumers; a tap re-focuses on the tapped
 * service (Map.svelte animates the move). v2 (2026-11-29): separate estates are stacked, not interleaved; 'tb' draws top-down for phones
 * in fixed columns with wires in the gutters; fold.ts folds calm branches into clusters before this runs.
 */
import type { Bounds } from './camera';

export type Pt = { x: number; y: number };
export type LPlaced = { id: string; x: number; y: number; w: number; h: number; tier: number };
export type Route = { id: string; consumer: string; provider: string; /** consumer gate -> provider port, elbows unrounded */ pts: Pt[]; d: string; /** the drawn curve, sampled (provider -> consumer order NOT applied: gate first) */ line: Pt[] };
export type LayeredLayout = {
	nodes: Map<string, LPlaced>;
	bounds: Bounds;
	tiers: string[][];
	routes: Map<string, Route>;
	gates: Map<string, Pt>;
	focal: string | null;
	grid: number;
	/** waypoint ids of the wires that pass a layer (internal, for the tb refinement) */
	ways?: string[];
	/**
	 * every card's top on the cross axis (y left to right, x top-down) and every waypoint's place on it, in the drawing's own
	 * coordinates. A later layout hands it back as `pinCross` to keep those places (stable.ts).
	 */
	cross?: Map<string, number>;
};
export type LayeredOpts = {
	nodeH?: number;
	widthOf?: (id: string) => number;
	focal?: string | null;
	grid?: number;
	colGap?: number;
	rowGap?: number;
	elbow?: number;
	/**
	 * Hold the drawing still while a fold opens (stable.ts): the cross-axis top of EVERY card (y left to right, x top-down), in the
	 * drawing's coordinates. The order inside a layer follows the pins, a pinned waypoint (a wire that passes a layer, by its id) keeps
	 * its place, and the engine only draws the wires. Ignored unless it covers every card.
	 */
	pinCross?: ReadonlyMap<string, number>;
	/** left to right: the least width of each layer's column (by layer, providers first), so a column keeps its width however its cards are folded */
	minColW?: readonly number[];
	/** fixed layers (fold.ts passes the whole estate's, so a service keeps its layer when its neighbours fold); default tiersOf() */
	tiers?: ReadonlyMap<string, number>;
	/**
	 * 'lr' (default): providers left, consumers right. 'tb' (phones): providers on top, consumers below, every card one width
	 * (`cardW`), tiers `tierGap` apart; a tier with more than `perRow` cards wraps onto the next row (its own tier, so the wires
	 * that pass it get waypoints like any long wire).
	 */
	orient?: 'lr' | 'tb';
	cardW?: number;
	perRow?: number;
	tierGap?: number;
	/** internal: fixed column widths per tier (separate estates share one set of columns) */
	colWidths?: number[];
	/** tb: the gutter between the fixed columns, where passing wires run (default two grid steps) */
	gutter?: number;
	/** internal: fixed cross-axis columns (set by the tb wrapper) */
	slots?: { n: number; gutter: number };
	/** tb phones (r3): a card whose full name does not fit one column takes two (never a cut name, never a third of the density lost) */
	spanOf?: (id: string) => 1 | 2;
	/** r3-deps-centre (lr): centre each separate estate on the widest one instead of keeping them flush in shared columns */
	centre?: boolean;
	/** phones (r3): every estate shares one set of rows (packRows), so a separate small estate fills a row instead of standing alone */
	whole?: boolean;
	/** extra seeded-shuffle starts for the crossing minimiser (default none: on the folded 39-service estate they found no fewer crossings) */
	restarts?: number;
	/** the gap between a waypoint and a card in a tier (default a grid step plus half a card) */
	wayPad?: number;
	/** internal (tb): spread the wires entering / leaving each card along its edge instead of one centre point */
	/** internal: the crossing minimiser's answer, shared by the passes of one tb layout (the ordering does not depend on the ports) */
	memo?: { ties?: Map<string, string[][]>; layers?: string[][] };
	spreadIn?: boolean;
	spreadOut?: boolean;
	/** internal (tb): passing wires (waypoint ids) that cross their layer in the inner card gap instead of the outer one the ordering left them in */
	moveIn?: ReadonlySet<string>;
};
type E = { id: string; provider: string; consumer: string };

export const GRID = 24;

const snapUp = (v: number, g: number) => Math.ceil(v / g - 1e-9) * g;
const snap = (v: number, g: number) => Math.round(v / g) * g;

/**
 * PHONE ROWS (film Grow, phone depMap PH_POS; exp/overview-film-deps r3). The film's phone packs the estate into a dense grid of
 * `per` columns shaped to the tall window: every dependency (provider) on a row above its dependents, rows full from the top (row 0 = the foundations; the short row, if any, is the last). Tiers by depth leave
 * half-empty rows (a tier of 4 on 3 columns is 2 + 2) and a lone card where a tier holds one. This is a width-bounded layering
 * (Coffman-Graham's greedy, by height): row by row from the foundations, the services whose providers all sit on rows above are ready; the ones with the
 * longest chain of dependents below them go first (they set the drawing's height), then the ones whose consumer sits on the row just above (short
 * wires), then the estate's own order (the foot of a held wire before its equals). The whole estate shares the rows, so a separate small estate fills a gap instead of standing
 * alone. Then no card is left alone on a row: a lone card takes a ready neighbour from the row above (one that consumes nothing on
 * the lone card's row and is consumed by nothing between them), or moves up beside that row when the rule allows.
 */
export function packRows(ids: readonly string[], edges: readonly (Omit<E, 'id'> & { held?: boolean })[], per: number, unitOf: (id: string) => number = () => 1): Map<string, number> {
	const known = new Set(ids);
	const real = edges.filter((e) => known.has(e.provider) && known.has(e.consumer) && e.provider !== e.consumer);
	// rows run providers first (row 0 = the foundations, dense rows on top, the short row last): the walk below is written consumers
	// first, so it runs on the reversed wires and "provider"/"consumer" inside this function name the REVERSED roles
	const es = real.map((e) => ({ ...e, provider: e.consumer, consumer: e.provider }));
	const provs = new Map<string, string[]>(ids.map((id) => [id, []]));
	const cons = new Map<string, string[]>(ids.map((id) => [id, []]));
	for (const e of es) (provs.get(e.consumer)!.push(e.provider), cons.get(e.provider)!.push(e.consumer));
	// the provider at a held wire's foot comes as early as its height allows: the held wire is the page's story, kept short and in view
	const heldFoot = new Set(real.filter((e) => e.held).map((e) => e.provider));
	// height: the longest chain of providers below a service (a cycle is broken where the walk meets it)
	const hgt = new Map<string, number>();
	const busy = new Set<string>();
	const h = (id: string): number => {
		if (hgt.has(id)) return hgt.get(id)!;
		if (busy.has(id)) return 0;
		busy.add(id);
		let v = 0;
		for (const p of provs.get(id)!) v = Math.max(v, h(p) + 1);
		busy.delete(id);
		hgt.set(id, v);
		return v;
	};
	ids.forEach(h);
	const order = new Map(ids.map((id, i) => [id, i]));
	const row = new Map<string, number>();
	let r = 0;
	while (row.size < ids.length) {
		const ready = ids.filter((id) => !row.has(id) && cons.get(id)!.every((c) => row.has(c) && row.get(c)! < r));
		// a cycle (never in the product) would leave nothing ready: take the first unplaced one
		const pool = ready.length ? ready : [ids.find((id) => !row.has(id))!];
		const near = (id: string) => (cons.get(id)!.some((c) => row.get(c) === r - 1) ? 0 : 1);
		const held = (id: string) => (heldFoot.has(id) ? 0 : 1);
		pool.sort((a, b) => h(b) - h(a) || held(a) - held(b) || near(a) - near(b) || order.get(a)! - order.get(b)!);
		// fill the row's columns (a wide card takes two); a card too wide for what is left waits for the next row
		let room = per;
		for (const id of pool) if (unitOf(id) <= room) ((room -= unitOf(id)), row.set(id, r));
		r++;
	}
	// no card alone on a row
	const at = (k: number) => ids.filter((id) => row.get(id) === k);
	const units = (k: number) => at(k).reduce((a, id) => a + unitOf(id), 0);
	const rows = () => Math.max(-1, ...row.values()) + 1;
	for (let k = 0; k < rows(); k++) {
		const here = at(k);
		if (here.length !== 1 || ids.length < 2) continue;
		const lone = here[0];
		const tied = (id: string) => provs.get(lone)!.includes(id) || cons.get(lone)!.includes(id);
		// a neighbour comes to it from the nearest row that can spare one (keeps two), when every rule still holds on row k:
		// its consumers above k, its providers below k
		const donors = ids
			.filter((id) => row.get(id) !== k && at(row.get(id)!).length > 2 && units(k) + unitOf(id) <= per && !tied(id))
			.filter((id) => cons.get(id)!.every((c) => row.get(c)! < k) && provs.get(id)!.every((p) => row.get(p)! > k))
			.sort((a, b) => Math.abs(row.get(a)! - k) - Math.abs(row.get(b)! - k) || h(a) - h(b) || order.get(b)! - order.get(a)!);
		if (donors.length) {
			row.set(donors[0], k);
			continue;
		}
		// or the lone card joins the nearest row with room where it may sit (below its consumers, above its providers)
		const homes = [...Array(rows()).keys()]
			.filter((j) => j !== k && at(j).length >= 1 && units(j) + unitOf(lone) <= per)
			.filter((j) => cons.get(lone)!.every((c) => row.get(c)! < j) && provs.get(lone)!.every((p) => row.get(p)! > j))
			.sort((a, b) => Math.abs(a - k) - Math.abs(b - k));
		if (homes.length) row.set(lone, homes[0]);
	}
	// close the gaps a move left (a row emptied)
	const used = [...new Set(row.values())].sort((a, b) => a - b);
	return new Map(ids.map((id) => [id, used.indexOf(row.get(id)!)]));
}

export function tiersOf(ids: readonly string[], edges: readonly E[]): Map<string, number> {
	const provs = new Map<string, string[]>();
	const cons = new Map<string, string[]>();
	for (const id of ids) (provs.set(id, []), cons.set(id, []));
	for (const e of edges) {
		if (!provs.has(e.consumer) || !provs.has(e.provider) || e.consumer === e.provider) continue;
		provs.get(e.consumer)!.push(e.provider);
		cons.get(e.provider)!.push(e.consumer);
	}
	// longest path from the consumers (a cycle, which the product never has, is broken where the walk meets it)
	const rank = new Map<string, number>();
	const busy = new Set<string>();
	const r = (id: string): number => {
		if (rank.has(id)) return rank.get(id)!;
		if (busy.has(id)) return 0;
		busy.add(id);
		let v = 0;
		for (const c of cons.get(id)!) v = Math.max(v, r(c) + 1);
		busy.delete(id);
		rank.set(id, v);
		return v;
	};
	ids.forEach(r);
	// pull a service nothing consumes right, next to its nearest provider (shorter wires, no lonely far-left front door)
	for (let pass = 0; pass < 2; pass++)
		for (const id of ids) {
			if (cons.get(id)!.length || !provs.get(id)!.length) continue;
			rank.set(id, Math.min(...provs.get(id)!.map((p) => rank.get(p)!)) - 1);
		}
	// then shorten wires: a service may sit anywhere between its furthest consumer and its nearest provider; move it to the median of
	// its neighbours' tiers inside that range (less total wire length = fewer waypoints = fewer crossings), a few passes
	for (let pass = 0; pass < 6; pass++) {
		let moved = false;
		for (const id of ids) {
			const cs = cons.get(id)!.map((c) => rank.get(c)!);
			const ps = provs.get(id)!.map((p) => rank.get(p)!);
			const lo = cs.length ? Math.max(...cs) + 1 : -Infinity;
			const hi = ps.length ? Math.min(...ps) - 1 : Infinity;
			if (!Number.isFinite(lo) && !Number.isFinite(hi)) continue;
			// the tier that minimises the summed tier distance to every neighbour, inside [lo, hi]
			const nb = [...cs.map((c) => c + 1), ...ps.map((p) => p - 1)].sort((a, b) => a - b);
			const med = nb[Math.floor((nb.length - 1) / 2)];
			const want = Math.max(lo, Math.min(hi, med));
			if (want !== rank.get(id)) ((rank.set(id, want)), (moved = true));
		}
		if (!moved) break;
	}
	const lo = Math.min(...ids.map((id) => rank.get(id)!));
	for (const id of ids) rank.set(id, rank.get(id)! - lo);
	return rank;
}

/** crossings between two adjacent tiers' orders, for segments (upper index, lower index) */
function crossPair(segs: [number, number][]): number {
	let n = 0;
	for (let i = 0; i < segs.length; i++)
		for (let j = i + 1; j < segs.length; j++) {
			const [a, b] = segs[i];
			const [c, d] = segs[j];
			if ((a - c) * (b - d) < 0) n++;
		}
	return n;
}

/** pool-adjacent-violators: minimise sum w (y - want)^2 with y[i+1] - y[i] >= sep[i] (sep has length n - 1) */
export function placeOrdered(want: number[], w: number[], sep: number[]): number[] {
	const n = want.length;
	const off: number[] = [0];
	for (let i = 1; i < n; i++) off.push(off[i - 1] + sep[i - 1]);
	type Block = { s: number; e: number; sw: number; swz: number };
	const st: Block[] = [];
	for (let i = 0; i < n; i++) {
		st.push({ s: i, e: i, sw: w[i], swz: w[i] * (want[i] - off[i]) });
		while (st.length > 1) {
			const b = st[st.length - 1];
			const a = st[st.length - 2];
			if (a.swz / a.sw <= b.swz / b.sw) break;
			st.splice(st.length - 2, 2, { s: a.s, e: b.e, sw: a.sw + b.sw, swz: a.swz + b.swz });
		}
	}
	const y = new Array<number>(n);
	for (const b of st) for (let i = b.s; i <= b.e; i++) y[i] = b.swz / b.sw + off[i];
	return y;
}

type M = { nodes: readonly { id: string }[]; edges: readonly E[] };

/**
 * Separate estates (no wire between them) are drawn as separate drawings, stacked: left to right the second sits under the first with
 * its tiers in the same columns; top-down it sits below. The estate with the focal (else the biggest) comes first. A wire never runs
 * between them, so they never cross each other and never interleave in one column.
 */
/**
 * THE DRAWING READS LEFT TO RIGHT (phones: top to bottom), PROVIDERS FIRST (Luka 2026-12-06): foundations on the left (top), the services
 * that depend on them to their right (below). `o.tiers` is in that order (0 = a service that depends on nothing). The layout engine
 * below (tiers, ordering, rows, wires) is written consumers-first, so it runs on the reversed layers and the result is mirrored across
 * the layer axis: every card, wire, gate point and layer. A wire still runs consumer gate -> provider port; mirrored, the gate sits on the
 * consumer's near edge (left, top on a phone) and the port on the provider's far edge (right, bottom on a phone).
 */
export function layeredLayout(m: M, o: LayeredOpts = {}): LayeredLayout {
	let tiers = o.tiers;
	if (tiers && tiers.size) {
		const top = Math.max(...tiers.values());
		tiers = new Map([...tiers].map(([id, v]) => [id, top - v]));
	}
	// the layout works consumers first: the layers (and the column minimums with them) run the other way round
	const minColW = o.minColW && tiers && tiers.size ? [...o.minColW].reverse() : undefined;
	const l = consumersFirst(m, { ...o, tiers, minColW });
	return mirror(l, o.orient === 'tb' ? 'y' : 'x', o.elbow ?? 10);
}

function mirror(l: LayeredLayout, axis: 'x' | 'y', elbow: number): LayeredLayout {
	if (!l.nodes.size) return l;
	const b = l.bounds;
	const T = l.tiers.length;
	const f = (p: Pt): Pt => (axis === 'x' ? { x: 2 * b.x + b.w - p.x, y: p.y } : { x: p.x, y: 2 * b.y + b.h - p.y });
	const nodes = new Map<string, LPlaced>();
	for (const [id, q] of l.nodes) {
		const o = f({ x: axis === 'x' ? q.x + q.w : q.x, y: axis === 'y' ? q.y + q.h : q.y });
		nodes.set(id, { ...q, x: o.x, y: o.y, tier: T - 1 - q.tier });
	}
	const routes = new Map<string, Route>();
	for (const [id, r] of l.routes) {
		const pts = r.pts.map(f);
		routes.set(id, { ...r, pts, d: roundedPath(pts, elbow), line: r.line.map(f) });
	}
	const gates = new Map<string, Pt>([...l.gates].map(([id, p]) => [id, f(p)]));
	return { ...l, nodes, routes, gates, tiers: [...l.tiers].reverse() };
}

function consumersFirst(m: M, o: LayeredOpts = {}): LayeredLayout {
	const ids = m.nodes.map((n) => n.id);
	const comp = new Map<string, number>();
	const adj = new Map<string, string[]>(ids.map((id) => [id, []]));
	for (const e of m.edges) if (adj.has(e.provider) && adj.has(e.consumer)) (adj.get(e.provider)!.push(e.consumer), adj.get(e.consumer)!.push(e.provider));
	let k = 0;
	for (const s0 of ids) {
		if (comp.has(s0)) continue;
		const q = [s0];
		comp.set(s0, k);
		while (q.length) for (const u of adj.get(q.pop()!)!) if (!comp.has(u)) (comp.set(u, k), q.push(u));
		k++;
	}
	if (k < 2 || o.whole) return oneLayout(m, o);
	const G = o.grid ?? GRID;
	const groups = [...Array(k).keys()].map((c) => ids.filter((id) => comp.get(id) === c));
	const focalC = o.focal ? comp.get(o.focal) : undefined;
	groups.sort((a, b) => Number(comp.get(b[0]) === focalC) - Number(comp.get(a[0]) === focalC) || b.length - a.length);
	const tb = o.orient === 'tb';
	// left to right: one set of columns for every estate (the widest card of each tier across all of them)
	const allTiers = o.tiers ?? tiersOf(ids, m.edges);
	const colW = tb ? undefined : (() => {
		const T = Math.max(...ids.map((id) => allTiers.get(id)!)) + 1;
		const w = Array.from({ length: T }, () => 0);
		for (const id of ids) w[allTiers.get(id)!] = Math.max(w[allTiers.get(id)!], o.widthOf?.(id) ?? 240);
		o.minColW?.forEach((v, t) => t < T && (w[t] = Math.max(w[t], v)));
		return w.map((v) => Math.ceil(v / G - 1e-9) * G);
	})();
	const out: LayeredLayout = { nodes: new Map(), bounds: { x: 0, y: 0, w: 0, h: 0 }, tiers: [], routes: new Map(), gates: new Map(), focal: o.focal ?? null, grid: G, cross: new Map() };
	let at = 0;
	const gap = 4 * G;
	const placed: { l: LayeredLayout; dy: number; dx: number }[] = [];
	for (const g of groups) {
		const set = new Set(g);
		const sub = { nodes: m.nodes.filter((n) => set.has(n.id)), edges: m.edges.filter((e) => set.has(e.provider) && set.has(e.consumer)) };
		const so: LayeredOpts = { ...o, focal: o.focal && set.has(o.focal) ? o.focal : null, colWidths: colW };
		if (!tb) so.tiers = new Map(g.map((id) => [id, allTiers.get(id)!]));
		else if (o.tiers) {
			// top-down: each estate's own tiers, closed up
			const used = [...new Set(g.map((id) => o.tiers!.get(id)!))].sort((a, b) => a - b);
			so.tiers = new Map(g.map((id) => [id, used.indexOf(o.tiers!.get(id)!)]));
		}
		const l = oneLayout(sub, so);
		if (!l.nodes.size) continue;
		// pinned (stable.ts): the pins ARE the drawing's coordinates, so an estate stays where it is
		const held = !!o.pinCross && sub.nodes.every((n) => o.pinCross!.has(n.id));
		placed.push({ l, dx: tb ? -l.bounds.x : 0, dy: held ? 0 : at - l.bounds.y });
		at += l.bounds.h + gap;
	}
	// r3-deps-centre (lr): every estate is centred on the widest one, snapped to the dotted ground. Stacked flush in shared columns, a
	// small estate that uses only the right-hand tiers left an empty quadrant above the big one (R2-FILM-7: ~600x350px at 1440).
	if (o.centre && !tb && placed.length > 1) {
		const lo = Math.min(...placed.map((q) => q.l.bounds.x));
		const hi = Math.max(...placed.map((q) => q.l.bounds.x + q.l.bounds.w));
		for (const q of placed) q.dx = snap((lo + hi) / 2 - (q.l.bounds.x + q.l.bounds.w / 2), G);
	}
	for (const { l, dx, dy } of placed) {
		const mv = (p: Pt): Pt => ({ x: p.x + dx, y: p.y + dy });
		for (const [id, p] of l.nodes) out.nodes.set(id, { ...p, x: p.x + dx, y: p.y + dy });
		for (const [id, r] of l.routes) {
			const pts = r.pts.map(mv);
			out.routes.set(id, { ...r, pts, d: roundedPath(pts, o.elbow ?? 10), line: r.line.map(mv) });
		}
		for (const [id, p] of l.gates) out.gates.set(id, mv(p));
		for (const [id, v] of l.cross ?? []) out.cross!.set(id, v + (tb ? dx : dy));
		l.tiers.forEach((t, i) => (out.tiers[i] = [...(out.tiers[i] ?? []), ...t]));
	}
	const ps = [...out.nodes.values()];
	const x0 = Math.min(...ps.map((p) => p.x));
	const y0 = Math.min(...ps.map((p) => p.y));
	out.bounds = { x: x0, y: y0, w: Math.max(...ps.map((p) => p.x + p.w)) - x0, h: Math.max(...ps.map((p) => p.y + p.h)) - y0 };
	if (tb && o.perRow) {
		// the fixed columns span the same band in every estate (wires use the outer gutters)
		const span = o.perRow * ((o.cardW ?? 240) + (o.gutter ?? 2 * G)) + (o.gutter ?? 2 * G) / 2;
		out.bounds = { ...out.bounds, x: 0, w: span };
	}
	return out;
}

function oneLayout(m: M, o: LayeredOpts): LayeredLayout {
	if (o.orient !== 'tb' || !m.nodes.length) return lrLayout(m, o);
	// top-down: lay out left to right with the axes swapped (a card's cross size is its width, its tier size its height), then transpose
	const G = o.grid ?? GRID;
	const H = o.nodeH ?? 64;
	const W = o.cardW ?? 240;
	const ids = m.nodes.map((n) => n.id);
	const known = new Set(ids);
	const edges = m.edges.filter((e) => known.has(e.provider) && known.has(e.consumer) && e.provider !== e.consumer);
	let tiers = o.tiers ? new Map(o.tiers) : tiersOf(ids, edges);
	if (o.perRow) tiers = wrapTiers(ids, edges, tiers, o.perRow);
	const base = {
		...o,
		tiers,
		nodeH: W,
		widthOf: () => H,
		colGap: o.tierGap ?? 4 * G,
		rowGap: o.rowGap ?? G,
		wayPad: o.wayPad ?? G,
		slots: o.perRow ? { n: o.perRow, gutter: o.gutter ?? 2 * G } : undefined
	};
	const cross = (x: LayeredLayout) =>  wireCrossings([...x.routes.values()].map((r) => ({ a: r.provider, b: r.consumer, line: r.line })));
	// Each card's wires leave and enter along its edge, not at one centre point; the wires that pass a row run in the gutters between
	// the rows and cross it in the inner column gap rather than down the screen edge. Both only where they draw no more crossings than
	// the single-point layout (greedy: one passing wire at a time, then the ports).
	const memo = {};
	let l = lrLayout(m, { ...base, memo });
	if (o.perRow) {
		const floor = cross(l);
		let best = floor;
		let moved = new Set<string>();
		const ways = l.ways ?? [];
		// all of them at once (one more layout; the ordering is shared), kept when it draws no more crossings
		if (ways.length) {
			const all = lrLayout(m, { ...base, memo, moveIn: new Set(ways) });
			// R3-AD2-2: phones (spans set) always run passing wires through the inner gaps, off the screen edge
			if (cross(all) <= best || o.spanOf) ((best = cross(all)), (moved = new Set(ways)), (l = all));
		}
		for (const [sin, sout] of [[true, true], [true, false]] as const) {
			const x = lrLayout(m, { ...base, memo, moveIn: moved, spreadIn: sin, spreadOut: sout });
			if (cross(x) <= floor) {
				l = x;
				break;
			}
		}
	}
	const tp = (p: Pt): Pt => ({ x: p.y, y: p.x });
	const R = o.elbow ?? 10;
	const nodes = new Map<string, LPlaced>();
	for (const [id, p] of l.nodes) nodes.set(id, { id, x: p.y, y: p.x, w: p.h, h: H, tier: p.tier });
	const routes = new Map<string, Route>();
	for (const [id, r] of l.routes) {
		const pts = r.pts.map(tp);
		routes.set(id, { ...r, pts, d: roundedPath(pts, R), line: sampled(pts, R) });
	}
	const gates = new Map<string, Pt>();
	for (const [id, g] of l.gates) gates.set(id, tp(g));
	const b = l.bounds;
	return { ...l, nodes, routes, gates, bounds: { x: b.y, y: b.x, w: b.h, h: b.w } };
}

/**
 * Wrap a layer wider than `per` cards onto extra rows (phones). The cards that mostly face their consumers (above) take the first row,
 * the ones that mostly face their providers (below) the last, so the wires that cross a wrapped row are as few as possible.
 */
export function wrapTiers(ids: readonly string[], edges: readonly E[], tiers: ReadonlyMap<string, number>, per: number): Map<string, number> {
	const T = Math.max(-1, ...ids.map((id) => tiers.get(id)!)) + 1;
	const pull = new Map<string, number>();
	for (const id of ids) {
		const nb = edges.flatMap((e) => (e.consumer === id ? [tiers.get(e.provider)!] : e.provider === id ? [tiers.get(e.consumer)!] : []));
		pull.set(id, nb.length ? nb.reduce((a, b) => a + b, 0) / nb.length - tiers.get(id)! : 0);
	}
	const out = new Map<string, number>();
	let at = 0;
	for (let t = 0; t < T; t++) {
		const l = ids.filter((id) => tiers.get(id) === t).sort((a, b) => pull.get(a)! - pull.get(b)! || a.localeCompare(b));
		const rows = Math.max(1, Math.ceil(l.length / per));
		// even rows (5 on 2 rows = 3 + 2, never 4 + 1)
		const size = Math.ceil(l.length / rows);
		l.forEach((id, i) => out.set(id, at + Math.floor(i / size)));
		at += rows;
	}
	return out;
}

function lrLayout(m: M, o: LayeredOpts = {}): LayeredLayout {
	const G = o.grid ?? GRID;
	const H = o.nodeH ?? 64;
	const colGap = o.colGap ?? 6 * G;
	const rowGap = o.rowGap ?? G;
	const R = o.elbow ?? 10;
	const wOf = (id: string) => o.widthOf?.(id) ?? 240;
	/** a card's cross size: one slot, or two slots and the gutter between them (tb phones) */
	const spanOf = (id: string) => (o.slots && o.spanOf ? o.spanOf(id) : 1);
	const xH = (id: string) => (spanOf(id) === 2 ? 2 * H + (o.slots?.gutter ?? 0) : H);
	const ids = m.nodes.map((n) => n.id);
	const known = new Set(ids);
	const edges = m.edges.filter((e) => known.has(e.provider) && known.has(e.consumer) && e.provider !== e.consumer);
	const empty: LayeredLayout = { nodes: new Map(), bounds: { x: 0, y: 0, w: 0, h: 0 }, tiers: [], routes: new Map(), gates: new Map(), focal: null, grid: G };
	if (!ids.length) return empty;
	const focal = o.focal && known.has(o.focal) ? o.focal : null;
	const tier = o.tiers ? new Map(o.tiers) : tiersOf(ids, edges);
	const T = Math.max(...ids.map((id) => tier.get(id)!)) + 1;

	// ---- 2. waypoints, then order -------------------------------------------------------------------------------------------------
	// chain[e.id] = consumer, waypoint ids..., provider (one per tier, left to right)
	const isWay = new Set<string>();
	const tierOf = new Map(tier);
	const chain = new Map<string, string[]>();
	for (const e of edges) {
		const a = tier.get(e.consumer)!;
		const b = tier.get(e.provider)!;
		const c = [e.consumer];
		for (let t = a + 1; t < b; t++) {
			const w = `\u0000${e.id}\u0000${t}`;
			isWay.add(w);
			tierOf.set(w, t);
			c.push(w);
		}
		c.push(e.provider);
		chain.set(e.id, c);
	}
	// adjacency between consecutive tiers
	const right = new Map<string, string[]>();
	const left = new Map<string, string[]>();
	for (const v of tierOf.keys()) (right.set(v, []), left.set(v, []));
	for (const c of chain.values())
		for (let i = 0; i + 1 < c.length; i++) (right.get(c[i])!.push(c[i + 1]), left.get(c[i + 1])!.push(c[i]));

	// initial orders: walks from several starts (breadth-first from the focal and from every front door, depth-first), so connected
	// services start near each other; the sweeps run from each and the best order seen wins
	const walk = (starts: string[], dfs: boolean): string[][] => {
		const out: string[][] = Array.from({ length: T }, () => []);
		const seen = new Set<string>();
		for (const s of [...starts, ...ids]) {
			if (seen.has(s)) continue;
			const q = [s];
			seen.add(s);
			while (q.length) {
				const v = dfs ? q.pop()! : q.shift()!;
				out[tierOf.get(v)!].push(v);
				for (const u of [...right.get(v)!, ...left.get(v)!]) if (!seen.has(u)) (seen.add(u), q.push(u));
			}
		}
		return out;
	};
	const fronts = ids.filter((id) => !left.get(id)!.length);
	const seeds = [walk([focal ?? ids[0]], false), walk(fronts, false), walk(fronts, true), walk([...fronts].reverse(), false), walk([...ids].reverse(), true)];
	// a few more starts from seeded shuffles (deterministic: the same map draws the same way every time); cheap on a folded map
	let rnd = 0x9e3779b9 ^ ids.length;
	const next = () => ((rnd = (Math.imul(rnd ^ (rnd >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) | 0), (rnd >>> 0) / 4294967296);
	const extra = o.restarts ?? 0;
	for (let i = 0; i < extra; i++) {
		const shuffled = [...ids];
		for (let j = shuffled.length - 1; j > 0; j--) {
			const k = Math.floor(next() * (j + 1));
			[shuffled[j], shuffled[k]] = [shuffled[k], shuffled[j]];
		}
		seeds.push(walk(shuffled, i % 2 === 0));
	}
	let layers: string[][] = seeds[0];
	const pos = new Map<string, number>();
	const index = () => layers.forEach((l) => l.forEach((v, i) => pos.set(v, i)));
	const crossBetween = (t: number) => {
		const segs: [number, number][] = [];
		for (const v of layers[t]) for (const u of right.get(v)!) segs.push([pos.get(v)!, pos.get(u)!]);
		return crossPair(segs);
	};
	const crossings = () => {
		let n = 0;
		for (let t = 0; t + 1 < T; t++) n += crossBetween(t);
		return n;
	};
	/** one barycentre pass, tier by tier, against the tier before (down) or after (up) */
	const sweep = (down: boolean) => {
		const ts = down ? [...Array(T).keys()].slice(1) : [...Array(T).keys()].reverse().slice(1);
		for (const t of ts) {
			const nb = down ? left : right;
			const bc = new Map<string, number>();
			for (const v of layers[t]) {
				const ps = nb.get(v)!.map((u) => pos.get(u)!);
				bc.set(v, ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : pos.get(v)!);
			}
			layers[t].sort((a, b) => bc.get(a)! - bc.get(b)! || pos.get(a)! - pos.get(b)!);
			layers[t].forEach((v, i) => pos.set(v, i));
		}
	};
	/** swap neighbours while a swap lowers the crossings around their tier */
	const around = (t: number) => (t > 0 ? crossBetween(t - 1) : 0) + (t + 1 < T ? crossBetween(t) : 0);
	const transpose = () => {
		for (let guard = 0, better = true; better && guard < 20; guard++) {
			better = false;
			for (let t = 0; t < T; t++) {
				const l = layers[t];
				for (let i = 0; i + 1 < l.length; i++) {
					const before = around(t);
					[l[i], l[i + 1]] = [l[i + 1], l[i]];
					pos.set(l[i], i);
					pos.set(l[i + 1], i + 1);
					if (around(t) < before) better = true;
					else {
						[l[i], l[i + 1]] = [l[i + 1], l[i]];
						pos.set(l[i], i);
						pos.set(l[i + 1], i + 1);
					}
				}
			}
		}
	};
	// every order that reaches the fewest crossings is kept; the rows step picks the one that centres the focal best
	let bestX = Infinity;
	let ties = new Map<string, string[][]>();
	const offer = () => {
		const x = crossings();
		if (x > bestX) return;
		if (x < bestX) ((bestX = x), (ties = new Map()));
		const key = layers.map((l) => l.join(',')).join('|');
		if (ties.size < 48 && !ties.has(key)) ties.set(key, layers.map((l) => [...l]));
	};
	if (o.memo?.ties && o.memo.layers) ((ties = o.memo.ties), (layers = o.memo.layers.map((l) => [...l])), index());
	else {
		for (const seed of seeds)
			for (const first of [true, false]) {
				layers = seed.map((l) => [...l]);
				index();
				offer();
				for (let it = 0; it < 24; it++) {
					sweep(it % 2 === (first ? 0 : 1));
					transpose();
					offer();
				}
			}
		// the focal moved toward the middle of its tier, kept when that costs no crossing
		if (focal) {
			for (const cand of [...ties.values()]) {
				const t = tierOf.get(focal)!;
				const n = cand[t].length;
				for (let i = 0; i < n; i++) {
					layers = cand.map((l) => [...l]);
					layers[t] = layers[t].filter((v) => v !== focal);
					layers[t].splice(i, 0, focal);
					index();
					offer();
				}
			}
		}
	if (o.memo) ((o.memo.ties = ties), (o.memo.layers = layers.map((l) => [...l])));
	}

	// ---- 3. rows ------------------------------------------------------------------------------------------------------------------
	const hOf = (v: string) => (isWay.has(v) ? 0 : H);
	const wayPad = o.wayPad ?? G + H / 2;
	const gapOf = (a: string, b: string) => (isWay.has(a) || isWay.has(b) ? (isWay.has(a) && isWay.has(b) ? G / 2 : wayPad) : rowGap);
	/** everything on a wire that touches the focal: its direct neighbours and the waypoints between */
	const near1 = new Set<string>();
	if (focal) for (const e of edges) if (e.consumer === focal || e.provider === focal) for (const v of chain.get(e.id)!) if (v !== focal) near1.add(v);
	const rows = (layers: string[][]) => {
	const cy = new Map<string, number>();
	// start: every tier stacked and centred on 0
	for (const l of layers) {
		let y = 0;
		const ys: number[] = [];
		l.forEach((v, i) => {
			if (i) y += hOf(l[i - 1]) / 2 + gapOf(l[i - 1], v) + hOf(v) / 2;
			ys.push(y);
		});
		const mid = ys.length ? (ys[0] + ys[ys.length - 1]) / 2 : 0;
		l.forEach((v, i) => cy.set(v, ys[i] - mid));
	}
	const placeTier = (t: number, sides: ('l' | 'r')[]) => {
		const l = layers[t];
		if (!l.length) return;
		const want: number[] = [];
		const w: number[] = [];
		for (const v of l) {
			let nb = sides.flatMap((s) => (s === 'l' ? left : right).get(v)!);
			// the focal's own wires (its direct dependencies and consumers, and the waypoints between) follow the focal first
			const near = near1.has(v) ? nb.filter((u) => u === focal || near1.has(u)) : [];
			if (near.length) nb = near;
			const ys = nb.map((u) => cy.get(u)!);
			// the MEDIAN neighbour, not the mean: a card lines up exactly with one of its wires, so that wire runs straight (the mean
			// lands between two and bends both); a waypoint between two waypoints weighs most, so a long wire is one straight run
			const sorted = [...ys].sort((a, b) => a - b);
			const lo = sorted[Math.floor((sorted.length - 1) / 2)];
			const hi = sorted[Math.floor(sorted.length / 2)];
			// of two middle neighbours, the one nearer where the card already is (no drift up or down)
			want.push(sorted.length ? (Math.abs(lo - cy.get(v)!) <= Math.abs(hi - cy.get(v)!) ? lo : hi) : cy.get(v)!);
			const longRun = isWay.has(v) && nb.every((u) => isWay.has(u));
			w.push(v === focal ? 1000 : near.length ? 24 : longRun ? 8 : isWay.has(v) ? 2 : 1);
		}
		const sep = l.slice(1).map((v, i) => hOf(l[i]) / 2 + gapOf(l[i], v) + hOf(v) / 2);
		// the focal is anchored on the centre line; every other tier is drawn (weakly) toward it so the drawing balances around the focal
		const fi = focal ? l.indexOf(focal) : -1;
		if (fi >= 0) want[fi] = 0;
		let ys = placeOrdered(want, w, sep);
		// every tier without the focal leans (weakly) toward the centre line, so the drawing balances around the focal
		if (fi < 0) {
			const mid = (ys[0] + ys[ys.length - 1]) / 2;
			ys = ys.map((y) => y - 0.6 * mid);
		}
		l.forEach((v, i) => cy.set(v, ys[i]));
	};
	const ft = focal ? tierOf.get(focal)! : Math.floor(T / 2);
	for (let it = 0; it < 10; it++) {
		// outward from the focal's tier, then back in with both neighbours
		placeTier(ft, ['l', 'r']);
		for (let t = ft + 1; t < T; t++) placeTier(t, ['l']);
		for (let t = ft - 1; t >= 0; t--) placeTier(t, ['r']);
		for (let t = 0; t < T; t++) if (t !== ft) placeTier(t, ['l', 'r']);
	}
	return cy;
	};
	// pick the tied order whose rows centre the focal best (with no focal: the shortest drawing)
	let cy = new Map<string, number>();
	let score = Infinity;
	for (const cand of ties.values()) {
		const c = rows(cand);
		const ys = ids.map((v) => c.get(v)!);
		const top = Math.min(...ys) - H / 2;
		const bot = Math.max(...ys) + H / 2;
		const sc = focal ? Math.abs(c.get(focal)! - (top + bot) / 2) * 4 + (bot - top) : bot - top;
		if (sc < score - 0.01) ((score = sc), (cy = c), (layers = cand));
	}
	index();

	// ---- 3b. pins: a fold opened in place (stable.ts) ------------------------------------------------------------------------------
	// Every card has a given place on the cross axis. The order inside each layer follows those places; a waypoint of a wire that was
	// already drawn keeps its place too, any other waypoint sits on the straight line between the two ends of its wire.
	const pin = o.pinCross && ids.every((id) => o.pinCross!.has(id)) ? o.pinCross : undefined;
	const pinned = new Set<string>();
	if (pin) {
		const ctr = new Map<string, number>();
		for (const id of ids) ctr.set(id, pin.get(id)! + xH(id) / 2);
		for (const c of chain.values())
			for (let i = 1; i + 1 < c.length; i++) {
				const w = c[i];
				if (!o.slots && pin.has(w)) (ctr.set(w, pin.get(w)!), pinned.add(w));
				else ctr.set(w, ctr.get(c[0])! + ((ctr.get(c[c.length - 1])! - ctr.get(c[0])!) * i) / (c.length - 1));
			}
		layers = layers.map((l) => l.map((v, i) => [v, i] as const).sort((a, b) => ctr.get(a[0])! - ctr.get(b[0])! || a[1] - b[1]).map(([v]) => v));
		index();
		for (const [v, y] of ctr) cy.set(v, y);
	}

	// ---- 4. grid ------------------------------------------------------------------------------------------------------------------
	const colW: number[] = layers.map((l, t) => o.colWidths?.[t] ?? snapUp(Math.max(0, o.minColW?.[t] ?? 0, ...l.filter((v) => !isWay.has(v)).map(wOf)), G));
	const colX: number[] = [];
	let x = 0;
	for (let t = 0; t < T; t++) {
		colX.push(x);
		x += (colW[t] || G) + colGap;
	}
	const top = new Map<string, number>();
	const fShift = focal && !pin ? snap(cy.get(focal)! - H / 2, G) - (cy.get(focal)! - H / 2) : 0;
	for (const l of layers) {
		let prev = -Infinity;
		let prevV: string | null = null;
		if (pin && !o.slots) {
			// the cards and the waypoints that were drawn stay put; the other waypoints sit where their wire passes, between them
			const fixed = (v: string) => !isWay.has(v) || pinned.has(v);
			for (const v of l) if (fixed(v)) top.set(v, isWay.has(v) ? cy.get(v)! : pin.get(v)!);
			for (let i = 0; i < l.length; ) {
				if (fixed(l[i])) {
					i++;
					continue;
				}
				let j = i;
				while (j < l.length && !fixed(l[j])) j++;
				const before = i ? l[i - 1] : null;
				const after = j < l.length ? l[j] : null;
				const lo = before ? top.get(before)! + hOf(before) + gapOf(before, l[i]) : -Infinity;
				const hi = after ? top.get(after)! - gapOf(l[j - 1], after) : Infinity;
				const run = l.slice(i, j);
				const span = (run.length - 1) * (G / 2);
				const centre = run.reduce((a, v) => a + cy.get(v)!, 0) / run.length;
				const start = Math.max(lo, Math.min(hi - span, snap(centre - span / 2, G / 2)));
				run.forEach((v, k) => top.set(v, hi - lo >= span ? start + k * (G / 2) : (lo + hi) / 2));
				i = j;
			}
			continue;
		}
		for (const v of l) {
			const want = cy.get(v)! - hOf(v) / 2 + fShift;
			const min = prevV === null ? -Infinity : prev + hOf(prevV) + gapOf(prevV, v);
			// waypoints keep the half grid (a wire may run between two dot rows); cards land on the dots
			const g = isWay.has(v) ? G / 2 : G;
			const y = Math.max(snap(want, g), snapUp(min, g));
			top.set(v, y);
			prev = y;
			prevV = v;
		}
	}
	/** held wires (their edges carry `held`) and their waypoints */
	const heldIds = new Set((m.edges as readonly { id: string; held?: boolean }[]).filter((e) => e.held).map((e) => e.id));
	const heldWays = new Set([...chain].filter(([id]) => heldIds.has(id)).flatMap(([, c]) => c.filter((v) => isWay.has(v))));
	// slots (top-down phones): every card takes one of `n` fixed columns and every wire that passes a tier runs in a gutter between them
	const slots = o.slots && Math.max(...layers.map((l) => l.filter((v) => !isWay.has(v)).reduce((a, v) => a + spanOf(v), 0))) <= o.slots.n ? o.slots : null;
	if (slots) {
		const { n: C, gutter: g } = slots;
		/** R3-AD3-1: passing-wire lanes an inner gap holds on a phone (2px apart, 2px off each card) */
		const LANES = Math.max(1, Math.floor((g - 4) / 2) + 1);
		const P = H + g;
		// the outer gutters are half width (they carry the wires that run down the sides), so the cards take as much of the width as they can
		// 3/4 of a gutter at each side (it was 1/2): the wires that only pass by run here, and they need room to spread into lanes
		const OUT = g * 0.75;
		const span = C * P + g / 2;
		const sTop = (s: number) => OUT + s * P;
		// a row's cards take column positions in half steps (a lone card may sit centred between two columns), one column apart
		const combos = (sp: number[]): number[][] => {
			const out: number[][] = [];
			const rec = (from: number, acc: number[]) => {
				if (acc.length === sp.length) return void out.push(acc);
				const w = sp[acc.length];
				// R3-AD2-1: with spans (the phone grid) a row fills from the first column, never leaving a hole between two cards
				if (o.spanOf) return void (from <= C - w + 1e-9 && rec(from + w, [...acc, from]));
				for (let s = from; s <= C - w + 1e-9; s += 0.5) rec(s + w, [...acc, s]);
			};
			rec(0, []);
			return out;
		};
		const mid = new Map<string, number>();
		const order = [...Array(T).keys()];
		for (const pass of [order, [...order].reverse(), order]) {
			for (const t of pass) {
				const l = layers[t];
				const target = (v: string) => {
					const ys = [...left.get(v)!, ...right.get(v)!].filter((u) => mid.has(u)).map((u) => mid.get(u)!);
					return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : span / 2;
				};
				const cards = l.filter((v) => !isWay.has(v));
				const want = cards.map(target);
				let best: number[] = [];
				let cost = Infinity;
				for (const c of pin ? [] : combos(cards.map(spanOf))) {
					const centre = c.length ? c.reduce((a, s, i) => a + sTop(s) + xH(cards[i]) / 2, 0) / c.length : span / 2;
					const k = c.reduce((a, s, i) => a + (sTop(s) + xH(cards[i]) / 2 - want[i]) ** 2, 0) + Math.abs(centre - span / 2);
					if (k < cost - 1e-6) ((cost = k), (best = c));
				}
				// pinned: the cards stand where they stood (their tops, not columns)
				const at = pin ? cards.map((v) => pin.get(v)!) : best.map(sTop);
				cards.forEach((v, i) => (top.set(v, at[i]), mid.set(v, at[i] + xH(v) / 2)));
				// waypoints: in the gap between the cards they sit between in the order (outer gaps run along the edge columns)
				const inG = new Map<number, string[]>();
				const gapA = (k: number) => (k > 0 ? at[k - 1] + xH(cards[k - 1]) : 0);
				const gapB = (k: number) => (k < cards.length ? at[k] : span);
				{
					let ci = -1;
					for (const v of l) {
						if (!isWay.has(v)) ci++;
						else if (o.moveIn?.has(v) && cards.length >= 2 && (ci + 1 === 0 || ci + 1 === cards.length) && (!o.spanOf || (inG.get(ci + 1 === 0 ? 1 : cards.length - 1)?.length ?? 0) < LANES)) {
							const k = ci + 1 === 0 ? 1 : cards.length - 1;
							inG.set(k, [...(inG.get(k) ?? []), v]);
						} else inG.set(ci + 1, [...(inG.get(ci + 1) ?? []), v]);
					}
					for (const ws of inG.values()) {
						ws.sort((x, y) => target(x) - target(y) || (x < y ? -1 : 1));
						// R3-AD3-1 (phones): a held wire takes the gap's middle lane, never hugging a card it does not connect to
						const hi = o.spanOf && ws.length >= 3 ? ws.findIndex((w) => heldWays.has(w)) : -1;
						if (hi >= 0) {
							const mid = Math.floor(ws.length / 2);
							[ws[hi], ws[mid]] = [ws[mid], ws[hi]];
						}
					}
				}
				for (const [k, ws] of inG) {
					const a = gapA(k);
					const b = gapB(k);
					const room = Math.min(b - a, g);
					// R3-AD3-1 (phones): lanes 2px apart and 2px off the cards: at most LANES fit an inner gap; the rest keep the outer gutter
					const step = o.spanOf ? Math.min(8, (room - 4) / Math.max(1, ws.length - 1)) : Math.max(2.5, Math.min(8, (room - 8) / Math.max(1, ws.length)));
					// hug the card side of a wide gap so the wire stays in a gutter line (outer gaps: the outer gutter; inner: the middle)
					const c = k === 0 ? Math.min((a + b) / 2, b - g / 4) : k === cards.length ? Math.max((a + b) / 2, a + g / 4) : (a + b) / 2;
					// R3-AD4-1 (phones): a held wire sits on the gap's true centre (4px off each card in an 8px gap); the others 2px either side
					const hj = o.spanOf && k > 0 && k < cards.length ? ws.findIndex((w) => heldWays.has(w)) : -1;
					ws.forEach((v, j) => {
						const y = hj >= 0 ? (j === hj ? c : c + Math.sign(j - hj) * Math.min(2, step) * (Math.abs(j - hj) > 1 ? 1.5 : 1)) : c + (j - (ws.length - 1) / 2) * step;
						top.set(v, y);
						mid.set(v, y);
					});
				}
			}
		}
	}
	// normalise so the drawing starts at (0, 0) on the grid
	const y0 = slots || pin ? 0 : Math.min(...ids.map((v) => top.get(v)!), ...[...isWay].map((v) => top.get(v)!));
	const shiftY = -Math.floor(y0 / G) * G;
	const nodes = new Map<string, LPlaced>();
	for (const id of ids) nodes.set(id, { id, x: colX[tier.get(id)!], y: top.get(id)! + shiftY, w: wOf(id), h: xH(id), tier: tier.get(id)! });
	const cross = new Map<string, number>();
	for (const id of ids) cross.set(id, top.get(id)! + shiftY);
	for (const w of isWay) cross.set(w, top.get(w)! + shiftY);
	const midOf = (v: string) => (isWay.has(v) ? top.get(v)! + shiftY : nodes.get(v)!.y + nodes.get(v)!.h / 2);

	// ---- 5. wires -----------------------------------------------------------------------------------------------------------------
	const gates = new Map<string, Pt>();
	for (const e of edges) {
		const c = nodes.get(e.consumer)!;
		gates.set(e.consumer, { x: c.x + c.w, y: c.y + c.h / 2 });
	}
	// ports: incoming wires spread on the provider's left edge, ordered by the height they arrive from
	/** the i-th of n ports spread evenly along a card edge (a lone wire keeps the middle) */
	const spread = (top: number, i: number, n: number, h = H) => {
		const pad = Math.min(R + 4, h / 4);
		return top + pad + ((i + 0.5) * (h - 2 * pad)) / n;
	};
	const portY = new Map<string, number>();
	const ins = new Map<string, E[]>();
	for (const e of edges) ins.set(e.provider, [...(ins.get(e.provider) ?? []), e]);
	for (const [p, list] of ins) {
		const before = (e: E) => midOf(chain.get(e.id)![chain.get(e.id)!.length - 2]);
		list.sort((a, b) => before(a) - before(b) || a.id.localeCompare(b.id));
		// every wire into a provider ends at one port, its left edge middle (a bus, like the consumer's gate): a wire that arrives level
		// stays dead straight, and the others join it on the last run
		const pn = nodes.get(p)!;
		list.forEach((e, i) => portY.set(e.id, o.spreadIn ? spread(pn.y, i, list.length, pn.h) : pn.y + pn.h / 2));
	}
	// tb: a consumer's wires leave its gate edge at evenly spread points, the one that heads up leaving highest, so the wires do not
	// cross at the card; the gate mark stays at the middle
	const outY = new Map<string, number>();
	const outs = new Map<string, E[]>();
	for (const e of edges) outs.set(e.consumer, [...(outs.get(e.consumer) ?? []), e]);
	for (const [c, list] of outs) {
		const cn = nodes.get(c)!;
		const next = (e: E) => midOf(chain.get(e.id)![1]);
		list.sort((a, b) => next(a) - next(b) || a.id.localeCompare(b.id));
		list.forEach((e, i) => outY.set(e.id, o.spreadOut ? spread(cn.y, i, list.length, cn.h) : cn.y + cn.h / 2));
	}
	// per gap, channels. A wire's LAST run (into its provider) shares one channel with every wire into that provider, so they join as
	// one bus into the port; any other run shares a channel with its source's other wires (the consumer's gate fans out like a bus).
	// Channels are ordered so wires that keep their order never cross: going down, the lower wire turns first; going up, the upper.
	type Seg = { eid: string; t: number; key: string; src: string; ya: number; yb: number };
	const segs: Seg[] = [];
	for (const e of edges) {
		const c = chain.get(e.id)!;
		for (let i = 0; i + 1 < c.length; i++) {
			const last = i + 2 === c.length;
			const ya = i === 0 ? outY.get(e.id)! : midOf(c[i]);
			const yb = last ? portY.get(e.id)! : midOf(c[i + 1]);
			segs.push({ eid: e.id, t: tierOf.get(c[i])!, key: last ? `>${c[i + 1]}` : `<${c[i]}`, src: `<${c[i]}`, ya, yb });
		}
	}
	const route = (bus: boolean[]) => {
	const chanX = new Map<string, number>();
	for (let t = 0; t + 1 < T; t++) {
		const here = segs.filter((s) => s.t === t && Math.abs(s.ya - s.yb) > 0.5);
		const groups = new Map<string, Seg[]>();
		for (const s of here) { const k = bus[t] ? s.key : s.src; groups.set(k, [...(groups.get(k) ?? []), s]); }
		const gs = [...groups.values()].map((list) => ({ list, y: list.reduce((a, s) => a + (s.ya + s.yb) / 2, 0) / list.length, dir: Math.sign(list.reduce((a, s) => a + (s.yb - s.ya), 0)) || 1 }));
		const downs = gs.filter((g) => g.dir > 0).sort((a, b) => b.y - a.y);
		const ups = gs.filter((g) => g.dir < 0).sort((a, b) => a.y - b.y);
		const all = [...downs, ...ups];
		const x0 = colX[t] + colW[t];
		const span = colGap - 2 * (R + 8);
		const xs = all.map((_, i) => x0 + R + 8 + (all.length === 1 ? span / 2 : (span * i) / (all.length - 1)));
		// R3-AD4-1 (phones): a held wire turns on the gap's midline between the two rows' cards (~60px from each), never beside a card
		if (o.slots && o.spanOf) {
			const cardsT = layers[t].filter((v) => !isWay.has(v));
			const midline = (colX[t] + (cardsT.length ? Math.max(...cardsT.map(wOf)) : 0) + colX[t + 1]) / 2;
			// every held group takes the channels nearest the midline (in their own order); the rest keep theirs (in theirs)
			const held = all.filter((g) => g.list.some((s) => heldIds.has(s.eid)));
			if (held.length) {
				const rest = all.filter((g) => !held.includes(g));
				const byNear = xs.map((x, i) => i).sort((i, j) => Math.abs(xs[i] - midline) - Math.abs(xs[j] - midline));
				const hIdx = byNear.slice(0, held.length).sort((i, j) => i - j);
				const rIdx = xs.map((_, i) => i).filter((i) => !hIdx.includes(i));
				hIdx.forEach((i, j) => (all[i] = held[j]));
				rIdx.forEach((i, j) => (all[i] = rest[j]));
				// the held channels centre on the midline, a lane apart when there are several
				const lane = held.length > 1 ? Math.min(12, span / Math.max(1, xs.length - 1)) : 0;
				hIdx.forEach((i, j) => (xs[i] = midline + (j - (held.length - 1) / 2) * lane));
			}
		}
		all.forEach((g, i) => {
			for (const s of g.list) chanX.set(`${s.eid}|${t}`, Math.round(xs[i] * 2) / 2);
		});
	}
	const routes = new Map<string, Route>();
	for (const e of edges) {
		const c = chain.get(e.id)!;
		const g = gates.get(e.consumer)!;
		const pts: Pt[] = [{ x: g.x, y: outY.get(e.id)! }];
		const push = (p: Pt) => {
			const l = pts[pts.length - 1];
			if (Math.abs(l.x - p.x) < 0.01 && Math.abs(l.y - p.y) < 0.01) return;
			pts.push(p);
		};
		for (let i = 0; i + 1 < c.length; i++) {
			const t = tierOf.get(c[i])!;
			const ya = i === 0 ? outY.get(e.id)! : midOf(c[i]);
			const yb = i + 2 === c.length ? portY.get(e.id)! : midOf(c[i + 1]);
			// leave the tier's column at its right boundary (a waypoint crosses the whole column straight)
			push({ x: colX[t] + colW[t], y: ya });
			if (Math.abs(ya - yb) > 0.5) {
				const xm = chanX.get(`${e.id}|${t}`)!;
				push({ x: xm, y: ya });
				push({ x: xm, y: yb });
			}
			const nx = colX[t + 1];
			push({ x: nx, y: yb });
			if (i + 2 < c.length) push({ x: colX[t + 1] + colW[t + 1], y: yb });
		}
		// the provider's port is its own left edge (cards are left-aligned in a column)
		const p = nodes.get(e.provider)!;
		const last = pts[pts.length - 1];
		if (last.x !== p.x) push({ x: p.x, y: last.y });
		const clean = simplify(pts);
		routes.set(e.id, { id: e.id, consumer: e.consumer, provider: e.provider, pts: clean, d: roundedPath(clean, R), line: sampled(clean, R) });
	}
	return routes;
	};
	// per gap, the channel plan (buses into providers, or fans out of sources) that draws fewer crossings wins; a tie goes to the
	// buses (fewer channels, a calmer gap). Greedy, gap by gap, from the left.
	const count = (rs: Map<string, Route>) => wireCrossings([...rs.values()].map((r) => ({ a: r.provider, b: r.consumer, line: r.line })));
	const plan = Array.from({ length: Math.max(0, T - 1) }, () => false);
	let routes = route(plan);
	let bestN = count(routes);
	for (let t = 0; t < plan.length; t++) {
		plan[t] = true;
		const r = route(plan);
		const n = count(r);
		if (n <= bestN) ((bestN = n), (routes = r));
		else plan[t] = false;
	}

	const xs = [...nodes.values()];
	const bx0 = Math.min(...xs.map((p) => p.x));
	const by0 = Math.min(...xs.map((p) => p.y));
	const bounds: Bounds = slots
		? { x: bx0, y: 0, w: Math.max(...xs.map((p) => p.x + p.w)) - bx0, h: slots.n * (H + slots.gutter) + slots.gutter / 2 }
		: { x: bx0, y: by0, w: Math.max(...xs.map((p) => p.x + p.w)) - bx0, h: Math.max(...xs.map((p) => p.y + p.h)) - by0 };
	const tiers = layers.map((l) => l.filter((v) => !isWay.has(v)));
	return { nodes, bounds, tiers, routes, gates, focal, grid: G, ways: [...isWay], cross };
}

/** drop collinear middle points */
function simplify(p: Pt[]): Pt[] {
	const out: Pt[] = [p[0]];
	for (let i = 1; i < p.length - 1; i++) {
		const a = out[out.length - 1];
		const b = p[i];
		const c = p[i + 1];
		if ((Math.abs(a.x - b.x) < 0.01 && Math.abs(b.x - c.x) < 0.01) || (Math.abs(a.y - b.y) < 0.01 && Math.abs(b.y - c.y) < 0.01)) continue;
		out.push(b);
	}
	if (p.length > 1) out.push(p[p.length - 1]);
	return out;
}

const f2 = (v: number) => +v.toFixed(2);
function corner(a: Pt, b: Pt, c: Pt, r: number) {
	const l1 = Math.hypot(b.x - a.x, b.y - a.y);
	const l2 = Math.hypot(c.x - b.x, c.y - b.y);
	const rr = Math.min(r, l1 / 2, l2 / 2);
	return {
		p1: { x: b.x - ((b.x - a.x) / l1) * rr, y: b.y - ((b.y - a.y) / l1) * rr },
		p2: { x: b.x + ((c.x - b.x) / l2) * rr, y: b.y + ((c.y - b.y) / l2) * rr }
	};
}
/** the film's dOf(): straight runs, quadratic rounded elbows */
export function roundedPath(p: Pt[], r = 10): string {
	let d = `M${f2(p[0].x)} ${f2(p[0].y)}`;
	for (let i = 1; i < p.length - 1; i++) {
		const { p1, p2 } = corner(p[i - 1], p[i], p[i + 1], r);
		d += `L${f2(p1.x)} ${f2(p1.y)}Q${f2(p[i].x)} ${f2(p[i].y)} ${f2(p2.x)} ${f2(p2.y)}`;
	}
	const z = p[p.length - 1];
	return d + `L${f2(z.x)} ${f2(z.y)}`;
}
/** the same curve as a dense polyline (packets ride it; tests count crossings on it) */
export function sampled(p: Pt[], r = 10): Pt[] {
	const out: Pt[] = [p[0]];
	for (let i = 1; i < p.length - 1; i++) {
		const { p1, p2 } = corner(p[i - 1], p[i], p[i + 1], r);
		out.push(p1);
		for (let k = 1; k <= 6; k++) {
			const t = k / 6;
			const u = 1 - t;
			out.push({ x: u * u * p1.x + 2 * u * t * p[i].x + t * t * p2.x, y: u * u * p1.y + 2 * u * t * p[i].y + t * t * p2.y });
		}
	}
	if (p.length > 1) out.push(p[p.length - 1]);
	return out;
}
/** point at `t` (0..1, by length) along a polyline */
export function along(line: Pt[], t: number): Pt {
	if (line.length < 2) return line[0] ?? { x: 0, y: 0 };
	const seg: number[] = [];
	let total = 0;
	for (let i = 1; i < line.length; i++) {
		const l = Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
		seg.push(l);
		total += l;
	}
	let at = Math.max(0, Math.min(1, t)) * total;
	for (let i = 0; i < seg.length; i++) {
		if (at <= seg[i] || i === seg.length - 1) {
			const q = seg[i] ? at / seg[i] : 0;
			return { x: line[i].x + (line[i + 1].x - line[i].x) * q, y: line[i].y + (line[i + 1].y - line[i].y) * q };
		}
		at -= seg[i];
	}
	return line[line.length - 1];
}

/** proper crossings between two polylines (touching at an end or running along each other does not count) */
function segX(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
	const o = (p: Pt, q: Pt, r: Pt) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
	const d1 = o(c, d, a);
	const d2 = o(c, d, b);
	const d3 = o(a, b, c);
	const d4 = o(a, b, d);
	const eps = 1e-6;
	return ((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) && ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps));
}
/** how many times the drawn wires cross; wires that share a service meet there and are not counted against each other */
export function wireCrossings(wires: { a: string; b: string; line: Pt[] }[]): number {
	let n = 0;
	for (let i = 0; i < wires.length; i++)
		for (let j = i + 1; j < wires.length; j++) {
			const u = wires[i];
			const v = wires[j];
			if (u.a === v.a || u.a === v.b || u.b === v.a || u.b === v.b) continue;
			for (let p = 1; p < u.line.length; p++) for (let q = 1; q < v.line.length; q++) if (segX(u.line[p - 1], u.line[p], v.line[q - 1], v.line[q])) n++;
		}
	return n;
}
