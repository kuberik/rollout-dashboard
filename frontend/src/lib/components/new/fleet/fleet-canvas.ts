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
export type Callout = { tone: 'danger' | 'held'; text: string; mono?: [string, string] };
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
export type LaneHead = { tier: string; label: string; x: number; w: number };
export type GroupHead = { label: string; x: number };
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
	tagY: number;
	groupY: number;
	rollup: { clusters: number; attention: number };
};

export const G = { pad: 24, padL: 40, gap: 32, minCol: 160, maxCol: 260, nodeH: 76, nodeGap: 16, callH: 24, callGap: 8, hubH: 76, maxPerCol: 5 } as const;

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
		return { tone: 'danger', text: n.length === 1 ? `${n[0]} failed` : `${plural(n.length, 'app')} failed` };
	}
	const a = c.attention[0];
	if (!a) return null;
	if (a.kind === 'flux-suspended') return { tone: 'held', text: 'Flux suspended' };
	if (a.kind === 'slow') return { tone: 'held', text: 'Slow to answer' };
	if (a.kind === 'controller-behind' && c.facts) return { tone: 'held', text: 'Behind', mono: [c.facts.kuberik, c.facts.kuberikLatest] };
	return { tone: clusterTone(c) === 'bad' ? 'danger' : 'held', text: a.word };
}
const needsAttention = (c: FleetCluster) => !!calloutOf(c);

type Column = { tier: string; group: string | null; clusters: FleetCluster[] };

export function fleetCanvas(fleet: Fleet, width: number): CanvasLayout {
	const hub = fleet.clusters.find((c) => c.role === 'hub') ?? null;
	const spokes = fleet.clusters.filter((c) => c !== hub || (hub && hub.places > 0));
	/* columns: one per lane, PROD split into its region groups (only the groups that exist), in pipeline order */
	const cols: Column[] = [];
	for (const tier of TIERS) {
		const here = spokes.filter((c) => laneOf(c) === tier).sort((a, b) => a.name.localeCompare(b.name));
		if (!here.length) continue;
		if (tier !== 'prod') cols.push({ tier, group: null, clusters: here });
		else for (const g of GROUPS) {
			const gs = here.filter((c) => groupOf(c) === g);
			if (gs.length) cols.push({ tier, group: g, clusters: gs });
		}
	}
	const n = Math.max(1, cols.length);
	const avail = width - G.padL - G.pad;
	const cw = Math.max(G.minCol, Math.min(G.maxCol, Math.floor((avail - (n - 1) * G.gap) / n)));
	/* wide screens: columns stop at maxCol and the gutters take the rest (up to 3x), so the drawing spreads instead of floating */
	const gap = n > 1 ? Math.min(G.gap * 3, Math.max(G.gap, Math.floor((avail - n * cw) / (n - 1)))) : G.gap;
	const colX = (i: number) => G.padL + i * (cw + gap);

	/* vertical rhythm: hub row, bus, env tag row, region heads, nodes */
	const hubY = G.pad;
	const busY = hubY + G.hubH + 20;
	const tagY = busY + 16;
	const hasGroups = cols.some((c) => c.group);
	const groupY = tagY + 20 + 12;
	const nodesY = (hasGroups ? groupY + 20 : tagY + 20) + 16;
	const row1 = 36; /* the stub enters the node at its name row's middle */

	const nodes: CanvasNode[] = [];
	const folds: FoldTile[] = [];
	const wires: string[] = [];
	const pulses: Pulse[] = [];
	const R = 6; /* elbow radius */
	const trunkX = (i: number) => colX(i) - 16;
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

	let bottom = nodesY;
	cols.forEach((col, i) => {
		/* FOLD: a column past maxPerCol keeps every cluster that needs attention or is moving, fills with the rest by name, and folds the remainder */
		let shown = col.clusters;
		let folded: FleetCluster[] = [];
		if (col.clusters.length > G.maxPerCol) {
			const keep = new Set(col.clusters.filter((c) => needsAttention(c) || c.counts.moving || c.counts.held).slice(0, G.maxPerCol - 1));
			for (const c of col.clusters) if (keep.size < G.maxPerCol - 1 && !keep.has(c)) keep.add(c);
			shown = col.clusters.filter((c) => keep.has(c));
			folded = col.clusters.filter((c) => !keep.has(c));
		}
		let y = nodesY;
		const stubs: number[] = [];
		for (const c of shown) {
			const node = mk(c, colX(i), y, false);
			nodes.push(node);
			stubs.push(y + row1 / 2 + 2);
			y += G.nodeH + (node.callout ? G.callGap + G.callH : 0) + G.nodeGap;
		}
		if (folded.length) {
			const healthy = folded.every((c) => !needsAttention(c) && !c.counts.moving && !c.counts.held);
			folds.push({ kind: 'fold', key: `${col.tier}-${col.group ?? ''}`, x: colX(i), y, w: cw, h: 44, text: `+${folded.length} ${healthy ? 'healthy' : 'more'}`, names: folded.map((c) => c.name) });
			stubs.push(y + 22);
			y += 44 + G.nodeGap;
		}
		bottom = Math.max(bottom, y - G.nodeGap);
		/* the trunk: down the gutter from the bus, an elbow into every stub */
		const tx = trunkX(i);
		const last = stubs[stubs.length - 1];
		wires.push(`M${tx} ${busY}V${last - R}Q${tx} ${last} ${tx + R} ${last}H${colX(i)}`);
		for (const s of stubs.slice(0, -1)) wires.push(`M${tx} ${s - R}Q${tx} ${s} ${tx + R} ${s}H${colX(i)}`);
		/* the live pulse: hub -> bus -> trunk -> this node, one per moving cluster (capped) */
		nodes.filter((nd) => nd.live && nd.x === colX(i)).forEach((nd) => {
			const sy = nd.y + row1 / 2 + 2;
			pulses.push({ path: `M${G.padL + 24} ${hubY + G.hubH}V${busY}H${tx}V${sy}H${nd.x}`, delay: (pulses.length * 0.9) % 3.6 });
		});
	});

	/* the hub node, top-left, and the bus: a stub from its foot down to the bus, the bus spanning every trunk */
	if (hub) {
		const hn = mk(hub, G.padL, hubY, true);
		nodes.unshift(hn);
		const hx = G.padL + 24;
		const lastTrunk = cols.length ? trunkX(cols.length - 1) : hx;
		wires.unshift(`M${hx} ${hubY + G.hubH}V${busY}`, `M${trunkX(0)} ${busY}H${lastTrunk}`);
	}

	const lanes: LaneHead[] = [];
	for (const tier of TIERS) {
		const idx = cols.map((c, i) => (c.tier === tier ? i : -1)).filter((i) => i >= 0);
		if (!idx.length) continue;
		const x0 = colX(idx[0]);
		const x1 = colX(idx[idx.length - 1]) + cw;
		lanes.push({ tier, label: tier.toUpperCase(), x: x0, w: x1 - x0 });
	}
	const groups: GroupHead[] = cols.map((c, i) => (c.group ? { label: c.group, x: colX(i) } : null)).filter((g): g is GroupHead => !!g);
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
		tagY,
		groupY,
		rollup: { clusters: fleet.clusters.length, attention: fleet.clusters.filter(needsAttention).length }
	};
}
