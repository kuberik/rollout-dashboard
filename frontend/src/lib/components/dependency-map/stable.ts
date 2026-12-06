/**
 * OPENING A FOLD IN PLACE. Pure: no DOM, no Svelte.
 *
 * Role: tapping a "+N services" card opens the group where it stands. The map used to be laid out again from nothing with the group
 * open, and the crossing minimiser then ordered every layer afresh, so one tap rearranged the whole map. Now the map is drawn once
 * with the groups folded (the base layout) and an open group is DERIVED from it:
 *   - the members take the card's place in its layer, one pitch apart, the first where the card was;
 *   - the cards that stood below it in that layer (and the wires that pass there) move down by the height the members add;
 *   - a separate estate drawn below that one moves down by what the estate grew; nothing else moves;
 *   - phones (top-down, rows of 2-3 cards): the members fill the free columns of the card's row, the rest go on rows inserted under
 *     it, and every row below moves down with those rows.
 * The result is handed to `layeredLayout` as `pinCross` (every card's place across the layer) so the engine only has to draw the
 * wires. Closing the group is the base layout itself: it returns every card to the place it left, because it never depended on
 * which groups were open.
 *
 * No existing component plays this role (the fold itself is fold.ts; this keeps the picture still while it changes), so it follows
 * the engine's own units: the 24px grid, and the card pitch the engine keeps between two cards of a layer.
 */
import type { Folded } from './fold';
import type { LayeredLayout } from './layered';

/** the groups of `f` whose members are all open */
function openedOf(f: Folded, open: ReadonlySet<string>) {
	return [...f.clusters.values()].filter((c) => c.members.length && c.members.every((m) => open.has(m)));
}

/** the separate estates of the folded map: node id -> estate index */
function estatesOf(f: Folded): Map<string, number> {
	const parent = new Map<string, string>(f.model.nodes.map((n) => [n.id, n.id]));
	const find = (a: string): string => (parent.get(a) === a ? a : (parent.set(a, find(parent.get(a)!)), parent.get(a)!));
	for (const e of f.model.edges) if (parent.has(e.provider) && parent.has(e.consumer)) parent.set(find(e.provider), find(e.consumer));
	const ix = new Map<string, number>();
	const out = new Map<string, number>();
	for (const n of f.model.nodes) {
		const r = find(n.id);
		if (!ix.has(r)) ix.set(r, ix.size);
		out.set(n.id, ix.get(r)!);
	}
	return out;
}

/**
 * Left to right. `base` is the layout with the groups folded, `f0` its fold, `open` the services opened out of their groups.
 * Returns every card's top (y) for the layout with those groups open, plus the waypoints of the wires that were already drawn.
 * `h` is a card's height, `pitch` the distance between two stacked cards (the engine's: card + row gap, on the grid).
 */
export function openCross(base: LayeredLayout, f0: Folded, open: ReadonlySet<string>, o: { h: number; pitch: number }): Map<string, number> {
	const cross = base.cross ?? new Map<string, number>();
	const opened = openedOf(f0, open);
	const T = base.tiers.length;
	const estateOf = estatesOf(f0);
	const edgeEstate = new Map(f0.model.edges.map((e) => [e.id, estateOf.get(e.consumer)!]));
	const isWay = (id: string) => id.startsWith('\u0000');
	const meta = (id: string): { est: number; tier: number; h: number } | null => {
		if (!isWay(id)) {
			const q = base.nodes.get(id);
			return q ? { est: estateOf.get(id)!, tier: q.tier, h: o.h } : null;
		}
		const [, eid, t] = id.split('\u0000');
		return edgeEstate.has(eid) ? { est: edgeEstate.get(eid)!, tier: T - 1 - Number(t), h: 0 } : null;
	};
	// the estates, top to bottom
	const items = [...cross].map(([id, y]) => ({ id, y, ...meta(id)! })).filter((i) => i.est !== undefined && !Number.isNaN(i.tier));
	const ests = [...new Set(items.map((i) => i.est))].map((est) => {
		const mine = items.filter((i) => i.est === est);
		return { est, mine, top: Math.min(...mine.map((i) => i.y)), bottom: Math.max(...mine.map((i) => i.y + i.h)) };
	});
	ests.sort((a, b) => a.top - b.top);
	const out = new Map<string, number>();
	let carry = 0;
	for (const e of ests) {
		const mine = opened.filter((c) => estateOf.get(c.id) === e.est).map((c) => ({ c, tier: base.nodes.get(c.id)!.tier, y: cross.get(c.id)!, delta: (c.members.length - 1) * o.pitch }));
		for (const i of e.mine) {
			let y = i.y + carry;
			for (const k of mine) if (i.tier === k.tier && i.y > k.y) y += k.delta;
			out.set(i.id, y);
		}
		for (const k of mine) k.c.members.forEach((m, n) => out.set(m, k.y + carry + n * o.pitch));
		// the estate grew by what its tallest layer gained (the rest of the estate stands still)
		const grew = Math.max(0, ...e.mine.map((i) => (out.get(i.id)! - carry) + i.h), ...mine.flatMap((k) => k.c.members.map((_, n) => k.y + n * o.pitch + o.h))) - e.bottom;
		// on the dotted grid, so the estates below keep their cards on the dots
		carry += Math.ceil(Math.max(0, grew) / base.grid - 1e-9) * base.grid;
	}
	return out;
}

/** the geometry of the phone grid (the engine's, see layered.ts slots): a card is `cardW` wide, the columns `gutter` apart */
export type PhoneGrid = { cols: number; cardW: number; gutter: number };
const colTop = (g: PhoneGrid, s: number) => g.gutter * 0.75 + s * (g.cardW + g.gutter);

/**
 * Top-down (phones). `rows` = every card's row in the base layout (providers on top), `cross` its x, `span` how many columns it takes
 * (1 or 2), `unit` how many columns a card needs (a member). Returns the rows and x of the layout with the groups open.
 */
export function openRows(
	base: { rows: ReadonlyMap<string, number>; cross: ReadonlyMap<string, number>; span: (id: string) => number },
	f0: Folded,
	open: ReadonlySet<string>,
	g: PhoneGrid,
	unit: (id: string) => number
): { rows: Map<string, number>; cross: Map<string, number> } {
	const rows = new Map<string, number>();
	const cross = new Map<string, number>();
	const opened = openedOf(f0, open);
	const cardsOf = (r: number) => [...base.rows].filter(([, k]) => k === r).map(([id]) => id);
	const last = Math.max(-1, ...base.rows.values());
	let next = 0;
	for (let r = 0; r <= last; r++) {
		const here = cardsOf(r);
		const mine = opened.filter((c) => base.rows.get(c.id) === r);
		const used = new Set<number>();
		for (const id of here) {
			if (mine.some((c) => c.id === id)) continue;
			const c0 = Math.round(((base.cross.get(id) ?? 0) - g.gutter * 0.75) / (g.cardW + g.gutter));
			for (let s = c0; s < c0 + base.span(id); s++) used.add(s);
			rows.set(id, next);
			cross.set(id, base.cross.get(id)!);
		}
		// the group's own columns come free; members fill the row's free columns first, then rows inserted under it
		const spill: string[] = [];
		for (const c of mine) {
			for (const m of c.members) {
				const u = unit(m);
				let at = -1;
				for (let s = 0; s + u <= g.cols && at < 0; s++) if ([...Array(u).keys()].every((d) => !used.has(s + d))) at = s;
				if (at < 0) spill.push(m);
				else {
					for (let d = 0; d < u; d++) used.add(at + d);
					rows.set(m, next);
					cross.set(m, colTop(g, at));
				}
			}
		}
		next++;
		for (let i = 0; i < spill.length; ) {
			let room = g.cols;
			let s = 0;
			for (; i < spill.length && unit(spill[i]) <= room; i++) {
				rows.set(spill[i], next);
				cross.set(spill[i], colTop(g, s));
				s += unit(spill[i]);
				room -= unit(spill[i]);
			}
			next++;
		}
	}
	return { rows, cross };
}

/**
 * A tap on a service. With groups open it only focuses: the focal (what the layout is drawn around) and the open groups stay as they
 * are, so nothing is drawn afresh. With none open the tap makes the service the focal, as before.
 */
export function tapService(s: { refocus: string | null; expanded: readonly string[] }, id: string): { refocus: string | null; expanded: readonly string[] } {
	return s.expanded.length ? s : { refocus: id, expanded: [] };
}
