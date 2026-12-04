/**
 * FLEET CANVAS LAYOUT (exp/fleet v4, "Fleet canvas"; lineage: new, after Luka 2026-12-04 13:26 rejected v1-v3 as lists of cards).
 * ROLE: turn the fleet model into ONE topology drawing in the film's style: the hub top-left, a connector bus under it, env lanes in
 * pipeline order (DEV, TEST, STAGING, PROD split by region group like the Progress canvas's waves), clusters as nodes hanging off
 * each lane's trunk on a stub. A tree, so no edge ever crosses a node at any size.
 * BORROWS: node grammar from the film's deps map (name row, hairline, mark row), lanes/tags/wave heads/dashed tiles from the Progress
 * canvas, the held pill on a deps-map edge for the callout. SPEC: .work/fleet/SPEC-canvas.md.
 * PURE: data + width in, geometry out. Columns and order come from TOPOLOGY (tier, region, name); state only decides which nodes a
 * full column folds into "+N healthy" and what each node's dot, word, halo and callout say.
 */
import { clusterTone, type Fleet, type FleetCluster } from './fleet-model';

export type NodeTone = 'failed' | 'held' | 'deploying' | 'done' | 'notreached';
export type Callout = { tone: 'danger' | 'held'; text: string; mono?: string; more?: number };
export type CanvasNode = {
	kind: 'cluster';
	name: string;
	hub: boolean;
	x: number;
	y: number;
	w: number;
	h: number;
	tone: NodeTone;
	word: string;
	apps: string;
	halo: 'danger' | 'held' | null;
	callout: Callout | null;
	live: boolean;
	href: string;
	cluster: FleetCluster;
};
export type FoldTile = { kind: 'fold'; key: string; x: number; y: number; w: number; h: number; text: string; names: string[] };
export type LaneHead = { tier: string; label: string; x: number; w: number; y: number };
export type GroupHead = { label: string; x: number; y: number };
export type Pulse = { path: string; delay: number };
export type CanvasLayout = {
	width: number;
	height: number;
	lanes: LaneHead[];
	groups: GroupHead[];
	nodes: CanvasNode[];
	folds: FoldTile[];
	wires: string[];
	pulses: Pulse[];
	rollup: { clusters: number; attention: number };
};

export const G = { pad: 24, padL: 24, gap: 24, minCol: 148, maxCol: 260, nodeH: 76, nodeGap: 16, callH: 24, callGap: 12, hubH: 76, maxPerCol: 5 } as const;

const TIERS = ['dev', 'test', 'staging', 'prod'];
const GROUPS = ['EMEA', 'Americas', 'APAC'] as const;
const groupOf = (c: FleetCluster): (typeof GROUPS)[number] => {
	const r = c.facts?.region ?? '';
	return /^(us|sa|ca)-/.test(r) ? 'Americas' : /^ap-/.test(r) ? 'APAC' : 'EMEA';
};
/** the lane a cluster is drawn in: the tier it runs most places of (ties: the later tier), the hub its own */
export function laneOf(c: FleetCluster): string {
	if (c.role === 'hub' && !c.places) return 'hub';
	const best = [...c.envs].sort((a, b) => b.places - a.places || TIERS.indexOf(b.tier) - TIERS.indexOf(a.tier))[0];
	return best?.tier ?? 'prod';
}

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** the node's one dot and one word: unreachable first (nothing is known about its apps), then the worst app state */
export function nodeState(c: FleetCluster): { tone: NodeTone; word: string } {
	if (c.reach === 'unreachable') return { tone: 'failed', word: 'Unreachable' };
	if (c.counts.failing) return { tone: 'failed', word: `${c.counts.failing} failing` };
	if (c.counts.held) return { tone: 'held', word: `${c.counts.held} held` };
	if (c.counts.moving) return { tone: 'deploying', word: `${c.counts.moving} deploying` };
	if (c.role === 'hub' && !c.places) return { tone: 'done', word: 'Healthy' };
	if (!c.places) return { tone: 'notreached', word: 'Empty' };
	return { tone: 'done', word: 'Healthy' };
}

/** at most ONE callout, the most severe; never restating the node's own word */
export function calloutOf(c: FleetCluster): Callout | null {
	if (c.reach === 'unreachable') return { tone: 'danger', text: c.lastSeen ? 'Last seen' : 'No answer' };
	if (c.counts.failing) {
		const n = c.named.failing;
		return { tone: 'danger', text: `${n[0] ?? 'An app'} failed`, ...(n.length > 1 ? { more: n.length - 1 } : {}) };
	}
	const a = c.attention[0];
	if (!a) return null;
	if (a.kind === 'flux-suspended') return { tone: 'held', text: 'Flux suspended' };
	if (a.kind === 'slow') return { tone: 'held', text: 'Slow to answer' };
	if (a.kind === 'controller-behind' && c.facts) return { tone: 'held', text: 'Behind', mono: c.facts.kuberik };
	return { tone: clusterTone(c) === 'bad' ? 'danger' : 'held', text: a.word };
}
const needsAttention = (c: FleetCluster) => !!calloutOf(c);

type Segment = { tier: string; group: string | null; clusters: FleetCluster[] };
type Column = Segment[];

/** the width a node needs for its longest name and count (14/600 name, 12/500 count; Inter widths, measured on the product) */
const needWidth = (cs: FleetCluster[]) => Math.max(0, ...cs.map((c) => 24 + 8 + c.name.length * 8.2 + `${c.apps} apps`.length * 6.6));

export function fleetCanvas(fleet: Fleet, width: number): CanvasLayout {
	const hub = fleet.clusters.find((c) => c.role === 'hub') ?? null;
	const spokes = fleet.clusters.filter((c) => c !== hub || (hub && hub.places > 0));
	/* segments: one per lane, PROD split into its region groups (only the groups that exist), in pipeline order */
	const segs: Segment[] = [];
	for (const tier of TIERS) {
		const here = spokes.filter((c) => laneOf(c) === tier).sort((a, b) => a.name.localeCompare(b.name));
		if (!here.length) continue;
		if (tier !== 'prod') segs.push({ tier, group: null, clusters: here });
		else for (const g of GROUPS) {
			const gs = here.filter((c) => groupOf(c) === g);
			if (gs.length) segs.push({ tier, group: g, clusters: gs });
		}
	}
	/* columns: one segment each, until they do not fit; then the shortest segment stacks under its left neighbour (TEST under DEV,
	   APAC under Americas ...), never squeezing a node below the width its names need */
	const avail = width - G.padL - G.pad;
	const need = Math.max(G.minCol, Math.ceil(needWidth(spokes.concat(hub ? [hub] : []))));
	let cols: Column[] = segs.map((sg) => [sg]);
	const fits = (n: number) => Math.floor((avail - (n - 1) * G.gap) / n) >= need;
	const height = (col: Column) => col.reduce((a, sg) => a + Math.min(sg.clusters.length, G.maxPerCol), 0);
	while (cols.length > 1 && !fits(cols.length)) {
		let best = -1;
		for (let i = 1; i < cols.length; i++) if (best < 0 || height(cols[i - 1]) + height(cols[i]) < height(cols[best - 1]) + height(cols[best])) best = i;
		cols = [...cols.slice(0, best - 1), [...cols[best - 1], ...cols[best]], ...cols.slice(best + 1)];
	}
	const n = Math.max(1, cols.length);
	const cw = Math.max(need, Math.min(G.maxCol, Math.floor((avail - (n - 1) * G.gap) / n)));
	/* wide screens: columns stop at maxCol and the gutters take the rest (up to 3x), so the drawing spreads instead of floating */
	const gap = n > 1 ? Math.min(G.gap * 3, Math.max(G.gap, Math.floor((avail - n * cw) / (n - 1)))) : G.gap;
	const colX = (i: number) => G.padL + i * (cw + gap);

	/* vertical rhythm: hub row, bus, then per column: env tag row, region head, nodes; a stacked segment repeats tag/head under the last node */
	const hubY = G.pad;
	const busY = hubY + G.hubH + 20;
	const tagY = busY + 16;
	const anyGroupTop = cols.some((c) => c[0]!.group);

	const nodes: CanvasNode[] = [];
	const folds: FoldTile[] = [];
	const wires: string[] = [];
	const pulses: Pulse[] = [];
	const lanes: LaneHead[] = [];
	const groups: GroupHead[] = [];
	const R = 6; /* elbow radius */
	const mk = (c: FleetCluster, x: number, y: number, hubNode: boolean): CanvasNode => {
		const st = nodeState(c);
		const callout = calloutOf(c);
		return {
			kind: 'cluster',
			name: c.name,
			hub: hubNode,
			x, y, w: cw, h: G.nodeH,
			tone: st.tone,
			word: st.word,
			apps: hubNode && !c.places ? plural(fleet.clusters.length - 1, 'spoke') : plural(c.apps, 'app'),
			halo: callout ? callout.tone : null,
			callout,
			live: c.counts.moving > 0 && c.reach !== 'unreachable',
			href: c.href,
			cluster: c
		};
	};

	/* FOLD: past maxPerCol keep every cluster that needs attention, moves or is held, fill by name, fold the remainder */
	const pick = (sg: Segment) => {
		if (sg.clusters.length <= G.maxPerCol) return { shown: sg.clusters, folded: [] as FleetCluster[] };
		const keep = new Set(sg.clusters.filter((c) => needsAttention(c) || c.counts.moving || c.counts.held).slice(0, G.maxPerCol - 1));
		for (const c of sg.clusters) if (keep.size < G.maxPerCol - 1 && !keep.has(c)) keep.add(c);
		return { shown: sg.clusters.filter((c) => keep.has(c)), folded: sg.clusters.filter((c) => !keep.has(c)) };
	};
	/* ROWS SHARE ONE PITCH across the top segments: a row reserves the callout slot when any column has a callout in it, so tops align */
	const tops = cols.map((col) => pick(col[0]!));
	const rowCall = (r: number) => tops.some((t) => !!(t.shown[r] && calloutOf(t.shown[r]!)));
	const slot = G.callGap + G.callH;

	let bottom = tagY;
	const liveLanes = new Set<string>();
	cols.forEach((col, i) => {
		let y = tagY;
		col.forEach((sg, k) => {
			const prevCol = i > 0 ? cols[i - 1]! : null;
			/* ONE label per tier: PROD's later groups continue the PROD tag drawn in the column to their left (on top or stacked) */
			const continues = k > 0 ? col[k - 1]!.tier === sg.tier : !!prevCol && prevCol[prevCol.length - 1]!.tier === sg.tier;
			if (k > 0) y += 8;
			if (k > 0 && continues) y -= 32; /* same tier below: no second tag row */
			if (!continues) {
				/* the lane tag: across every following column that is the same tier alone */
				let j = i;
				if (k === 0) while (j + 1 < cols.length && cols[j + 1]!.length === 1 && cols[j + 1]![0]!.tier === sg.tier && col.length === 1) j++;
				lanes.push({ tier: sg.tier, label: sg.tier.toUpperCase(), x: colX(i), w: colX(j) + cw - colX(i), y });
				/* the drop: one short wire from the bus into a top-row lane tag; stacked lanes hang under their column's */
				if (k === 0) wires.push(`M${colX(i) + 24} ${busY}V${y}`);
			}
			y += 20 + 12;
			if (sg.group) { groups.push({ label: sg.group, x: colX(i), y }); y += 20 + 16; }
			else if (k === 0 && anyGroupTop) y += 20 + 16;
			else y += 4;
			const { shown, folded } = k === 0 ? tops[i]! : pick(sg);
			shown.forEach((c, r) => {
				const node = mk(c, colX(i), y, false);
				nodes.push(node);
				if (node.live) liveLanes.add(sg.tier);
				y += G.nodeH + ((k === 0 ? rowCall(r) : !!node.callout) ? slot : 0) + G.nodeGap;
			});
			if (folded.length) {
				const healthy = folded.every((c) => !needsAttention(c) && !c.counts.moving && !c.counts.held);
				folds.push({ kind: 'fold', key: `${sg.tier}-${sg.group ?? ''}`, x: colX(i), y, w: cw, h: 44, text: `+${folded.length} ${healthy ? 'healthy' : 'more'}`, names: folded.map((c) => c.name) });
				y += 44 + G.nodeGap;
			}
			y -= G.nodeGap;
		});
		bottom = Math.max(bottom, y);
	});

	/* the hub node, top-left, and the bus: a stub from its foot down to the bus, the bus out to the last lane's drop */
	const hx = G.padL + 24;
	if (hub) {
		nodes.unshift(mk(hub, G.padL, hubY, true));
		const topLanes = lanes.filter((l) => l.y === tagY);
		const lastDrop = topLanes.length ? topLanes[topLanes.length - 1]!.x + 24 : hx;
		wires.unshift(`M${hx} ${hubY + G.hubH}V${busY - R}Q${hx} ${busY} ${hx + R} ${busY}H${lastDrop}`);
	}
	/* the live pulse: hub -> bus -> the drop into each lane with a deploy in flight (a lane stacked under another rides its column's drop) */
	for (const l of lanes) {
		if (!liveLanes.has(l.tier)) continue;
		const top = lanes.find((t) => t.y === tagY && t.x === l.x) ?? l;
		pulses.push({ path: `M${hx} ${hubY + G.hubH}V${busY}H${top.x + 24}V${tagY}`, delay: pulses.length * 0.9 });
	}
	const right = cols.length ? colX(cols.length - 1) + cw : G.padL + cw;
	return {
		width: Math.max(width, right + G.pad),
		height: bottom + G.pad + 8,
		lanes,
		groups,
		nodes,
		folds,
		wires,
		pulses: pulses.slice(0, 6),
		rollup: { clusters: fleet.clusters.length, attention: fleet.clusters.filter(needsAttention).length }
	};
}
