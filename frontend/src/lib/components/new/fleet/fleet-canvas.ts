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
import type { Fleet, FleetCluster } from './fleet-model';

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
	/** the ONE focal halo of the canvas (the worst problem); other problems carry their dot, lit path and callout only */
	halo: 'danger' | 'held' | null;
	/** a problem (deploys stop): its path is lit in this tone */
	alert: 'danger' | 'held' | null;
	callout: Callout | null;
	behind: string | null;
	/** the last sync, only when stale (unreachable or slow) */
	stale: string | null;
	live: boolean;
	href: string;
	cluster: FleetCluster;
};
export type FoldTile = { kind: 'fold'; key: string; x: number; y: number; w: number; h: number; text: string; names: string[]; open: boolean };
export type LaneHead = { tier: string; label: string; x: number; w: number; y: number; /** sits on the bus (top row): no hairline of its own */ onBus: boolean };
export type GroupHead = { label: string; x: number; y: number };
export type Pulse = { path: string; delay: number };
/** base = the bus, the hub spoke, region stubs; live = a path to a cluster with a deploy in flight; danger/held = a path to a problem */
export type Wire = { d: string; tone: 'base' | 'live' | 'danger' | 'held' };
export type CanvasLayout = {
	width: number;
	height: number;
	lanes: LaneHead[];
	groups: GroupHead[];
	nodes: CanvasNode[];
	folds: FoldTile[];
	wires: Wire[];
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

/**
 * ONE RULE for a node's dot, word, halo and callout (coordinator r2 ruling):
 *  - the dot and word name the cluster's WORST condition: unreachable > failing apps > Flux suspended / slow > held apps > deploying > healthy;
 *  - the halo appears exactly when that condition stops deploys: red for unreachable / failing, amber for Flux suspended / slow. Held apps (a
 *    rule holds them, the normal case) and deploys get no halo;
 *  - the callout carries only the CAUSE detail of a haloed condition, never the word again: "<app> failed +N", "Last seen 47m ago";
 *  - a controller behind the latest release is upkeep, not trouble: no halo, no callout, its version printed muted on the node.
 */
export type NodeCondition = { tone: NodeTone; word: string; halo: 'danger' | 'held' | null };
export function nodeState(c: FleetCluster): NodeCondition {
	if (c.reach === 'unreachable') return { tone: 'failed', word: 'Unreachable', halo: 'danger' };
	if (c.counts.failing) return { tone: 'failed', word: `${c.counts.failing} failing`, halo: 'danger' };
	if (c.attention.some((a) => a.kind === 'flux-suspended')) return { tone: 'held', word: 'Flux suspended', halo: 'held' };
	if (c.reach === 'slow') return { tone: 'held', word: 'Slow', halo: 'held' };
	/* r6's vocabulary (fleet r1 R1-DES-4): an approval is held like a rule hold (r6 lists both under Held); a deploy is "in flight" */
	if (c.counts.held + c.counts.waiting) return { tone: 'held', word: `${c.counts.held + c.counts.waiting} held`, halo: null };
	if (c.counts.moving) return { tone: 'deploying', word: `${c.counts.moving} in flight`, halo: null };
	if (!c.places && c.role !== 'hub') return { tone: 'notreached', word: 'Empty', halo: null };
	/* r6's word for nothing moving and nothing wrong (fleet r2 R2-DES-7: cards said Healthy under headers saying at rest) */
	return { tone: 'done', word: 'At rest', halo: null };
}

/** the cause detail under a haloed node (see the rule above); null when the word says it all */
export function calloutOf(c: FleetCluster): Callout | null {
	const st = nodeState(c);
	if (!st.halo) return null;
	if (c.reach === 'unreachable') return c.lastSeen ? { tone: 'danger', text: 'Last seen' } : null;
	if (c.counts.failing) {
		const n = c.named.failing;
		return { tone: 'danger', text: `${n[0] ?? 'An app'} failed`, ...(n.length > 1 ? { more: n.length - 1 } : {}) };
	}
	return null;
}
/** the controller version a node prints muted when it is behind the latest release (upkeep, no halo) */
export const behindOf = (c: FleetCluster): string | null => (c.facts && c.facts.kuberik !== c.facts.kuberikLatest ? c.facts.kuberik : null);
const needsAttention = (c: FleetCluster) => !!nodeState(c).halo;

type Segment = { tier: string; group: string | null; clusters: FleetCluster[] };
type Column = Segment[];

/** the width a node needs for its longest name and count (14/600 name, 12/500 count; Inter widths, measured on the product) */
const needWidth = (cs: FleetCluster[]) => Math.max(0, ...cs.map((c) => 24 + 8 + c.name.length * 8.2 + `${c.apps} apps`.length * 6.6));

/** `expanded`: fold keys the reader opened (`${tier}-${group}`); an open fold shows every cluster and becomes a "Show fewer" tile */
export function fleetCanvas(fleet: Fleet, width: number, expanded: ReadonlySet<string> = new Set()): CanvasLayout {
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
	/* columns: one segment each, until they do not fit; then segments stack, PROD's region groups first (the pipeline axis stays
	   left to right), then the shortest neighbouring pair, never squeezing a node below the width its names need */
	const avail = width - G.padL - G.pad;
	const need = Math.max(G.minCol, Math.ceil(needWidth(spokes)));
	let cols: Column[] = segs.map((sg) => [sg]);
	const fits = (n: number) => Math.floor((avail - (n - 1) * G.gap) / n) >= need;
	const height = (col: Column) => col.reduce((a, sg) => a + Math.min(sg.clusters.length, G.maxPerCol), 0);
	const sameTier = (i: number) => cols[i - 1]!.every((sg) => sg.tier === cols[i]![0]!.tier) && cols[i]!.every((sg) => sg.tier === cols[i - 1]![0]!.tier);
	while (cols.length > 1 && !fits(cols.length)) {
		let best = -1;
		const score = (i: number) => (sameTier(i) ? 0 : 1000) + height(cols[i - 1]!) + height(cols[i]!);
		for (let i = 1; i < cols.length; i++) if (best < 0 || score(i) < score(best)) best = i;
		cols = [...cols.slice(0, best - 1), [...cols[best - 1]!, ...cols[best]!], ...cols.slice(best + 1)];
	}
	const n = Math.max(1, cols.length);
	const cw = Math.max(need, Math.min(G.maxCol, Math.floor((avail - (n - 1) * G.gap) / n)));
	/* wide screens: columns stop at maxCol and the gutters take the rest (up to 3x), so the drawing spreads instead of floating */
	const gap = n > 1 ? Math.min(G.gap * 3, Math.max(G.gap, Math.floor((avail - n * cw) / (n - 1)))) : G.gap;
	const colX = (i: number) => G.padL + i * (cw + gap);
	const right = cols.length ? colX(cols.length - 1) + cw : G.padL + cw;

	/* vertical rhythm: the hub centred over the estate, its spoke down into the bus, the bus IS the lane line the env tags sit on */
	const hubY = G.pad;
	const hubW = Math.min(G.maxCol + 40, Math.max(cw + 40, 220));
	const hubX = Math.round((G.padL + right) / 2 - hubW / 2);
	const tagY = hubY + G.hubH + 28;
	const busY = tagY + 10;
	const anyGroupTop = cols.some((c) => c[0]!.group);

	const nodes: CanvasNode[] = [];
	const folds: FoldTile[] = [];
	const wires: Wire[] = [];
	const pulses: Pulse[] = [];
	const lanes: LaneHead[] = [];
	const groups: GroupHead[] = [];
	const R = 6; /* elbow radius */
	/* the ONE focal problem: unreachable, then the most failing apps, then Flux suspended / slow; ties by name */
	const rank = (c: FleetCluster) => (c.reach === 'unreachable' ? 3000 : 0) + c.counts.failing * 10 + (nodeState(c).halo === 'held' ? 1 : 0);
	const focal = spokes.filter(needsAttention).sort((a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name))[0]?.name ?? null;
	const mk = (c: FleetCluster, x: number, y: number, hubNode: boolean): CanvasNode => {
		const st = nodeState(c);
		return {
			kind: 'cluster',
			name: c.name,
			hub: hubNode,
			x, y, w: hubNode ? hubW : cw, h: G.nodeH,
			tone: st.tone,
			word: st.word,
			apps: hubNode && !c.places ? plural(fleet.clusters.length - 1, 'cluster') : plural(c.apps, 'app'),
			halo: c.name === focal ? st.halo : null,
			alert: st.halo,
			callout: calloutOf(c),
			behind: behindOf(c),
			stale: c.reach !== 'ok' ? c.lastSeen : null,
			live: c.counts.moving > 0 && c.reach !== 'unreachable',
			href: c.href,
			cluster: c
		};
	};

	/* FOLD: past maxPerCol keep every cluster that needs attention, moves or is held, fill by name, fold the remainder */
	const keyOf = (sg: Segment) => `${sg.tier}-${sg.group ?? ''}`;
	const pick = (sg: Segment) => {
		if (sg.clusters.length <= G.maxPerCol || expanded.has(keyOf(sg))) return { shown: sg.clusters, folded: [] as FleetCluster[] };
		const keep = new Set(sg.clusters.filter((c) => needsAttention(c) || c.counts.moving || c.counts.held).slice(0, G.maxPerCol - 1));
		for (const c of sg.clusters) if (keep.size < G.maxPerCol - 1 && !keep.has(c)) keep.add(c);
		return { shown: sg.clusters.filter((c) => keep.has(c)), folded: sg.clusters.filter((c) => !keep.has(c)) };
	};
	/* ROWS SHARE ONE PITCH across the top segments: a row reserves the callout slot when any column has a callout in it, so tops align */
	const tops = cols.map((col) => pick(col[0]!));
	const rowCall = (r: number) => tops.some((t) => !!(t.shown[r] && calloutOf(t.shown[r]!)));
	const slot = G.callGap + G.callH;

	let bottom = tagY;
	cols.forEach((col, i) => {
		let y = tagY;
		const lit: CanvasNode[] = [];
		col.forEach((sg, k) => {
			const prevCol = i > 0 ? cols[i - 1]! : null;
			/* ONE label per tier: PROD's later groups continue the PROD tag drawn in the column to their left (on top or stacked) */
			const continues = k > 0 ? col[k - 1]!.tier === sg.tier : !!prevCol && prevCol[prevCol.length - 1]!.tier === sg.tier;
			if (k > 0) y += 8;
			if (k > 0 && continues) y -= 32; /* same tier below: no second tag row */
			if (!continues) {
				let j = i;
				if (k === 0) while (j + 1 < cols.length && cols[j + 1]!.length === 1 && cols[j + 1]![0]!.tier === sg.tier && col.length === 1) j++;
				lanes.push({ tier: sg.tier, label: sg.tier.toUpperCase(), x: colX(i), w: colX(j) + cw - colX(i), y, onBus: k === 0 });
			}
			y += 20 + 12;
			if (sg.group) {
				/* every region hangs off its lane: a short stub from the bus (or its stacked tag) down to the region head */
				wires.push({ d: `M${colX(i) + 12} ${k === 0 ? busY : y - 12}V${y + 8}H${colX(i) + 24}`, tone: 'base' });
				groups.push({ label: sg.group, x: colX(i) + 32, y });
				y += 20 + 16;
			} else if (k === 0 && anyGroupTop) y += 20 + 16;
			else y += 4;
			const { shown, folded } = k === 0 ? tops[i]! : pick(sg);
			shown.forEach((c, r) => {
				const node = mk(c, colX(i), y, false);
				nodes.push(node);
				if (node.live || node.alert) lit.push(node);
				y += G.nodeH + ((k === 0 ? rowCall(r) : !!node.callout) ? slot : 0) + G.nodeGap;
			});
			if (sg.clusters.length > G.maxPerCol && expanded.has(keyOf(sg))) {
				folds.push({ kind: 'fold', key: keyOf(sg), x: colX(i), y, w: cw, h: 44, text: 'Show fewer', names: [], open: true });
				y += 44 + G.nodeGap;
			} else if (folded.length) {
				const healthy = folded.every((c) => !needsAttention(c) && !c.counts.moving && !c.counts.held);
				folds.push({ kind: 'fold', key: keyOf(sg), x: colX(i), y, w: cw, h: 44, text: `+${folded.length} ${healthy ? 'healthy' : 'more'}`, names: folded.map((c) => c.name), open: false });
				y += 44 + G.nodeGap;
			}
			y -= G.nodeGap;
		});
		bottom = Math.max(bottom, y);
		/* LIT PATHS (the film's lit edge): only clusters that move or need attention are wired, down the gutter from the bus with an elbow
		   into the node; healthy clusters hang free under their lane. Live first, problems drawn over them. */
		const gx = colX(i) - 12;
		const pathTo = (nd: CanvasNode) => { const sy = nd.y + 19; return `M${gx} ${busY}V${sy - R}Q${gx} ${sy} ${gx + R} ${sy}H${nd.x}`; };
		/* toned down (Luka 14:20 "too much ... film piece instead of something useful"): only problems are wired; movers show their own dot */
		for (const nd of lit.filter((x) => x.alert)) wires.push({ d: pathTo(nd), tone: nd.alert! });
	});

	/* the hub centred over the estate; its spoke drops into the bus, which runs under every lane tag (the tags sit on it) */
	if (hub) {
		nodes.unshift(mk(hub, hubX, hubY, true));
		wires.unshift({ d: `M${hubX + hubW / 2} ${hubY + G.hubH}V${busY}`, tone: 'base' }, { d: `M${G.padL - 12} ${busY}H${right}`, tone: 'base' });
	}
	return {
		width: Math.max(width, right + G.pad),
		height: bottom + G.pad + 8,
		lanes,
		groups,
		nodes,
		folds,
		wires,
		pulses: pulses.slice(0, 8),
		rollup: { clusters: fleet.clusters.length, attention: fleet.clusters.filter(needsAttention).length }
	};
}

/** THE NEEDS-A-PERSON LIST under the map (coordinator 2026-12-04): one row per cluster problem a person fixes on the machine, worst first.
 *  Disconnected (last seen), slow, Flux suspended, controller behind. App failures are not here: they are the rollouts list's job. */
export type AttentionRow = { name: string; href: string; state: 'failed' | 'held'; cause: string; detail: string | null; mono: boolean };
export function attentionRows(fleet: Fleet): AttentionRow[] {
	const rows: (AttentionRow & { rank: number })[] = [];
	for (const c of fleet.clusters) {
		if (c.reach === 'unreachable') rows.push({ name: c.name, href: c.href, state: 'failed', cause: 'Disconnected', detail: c.lastSeen, mono: false, rank: 0 });
		else if (c.reach === 'slow') rows.push({ name: c.name, href: c.href, state: 'held', cause: 'Slow to answer', detail: c.lastSeen, mono: false, rank: 1 });
		if (c.facts?.fluxSuspended) rows.push({ name: c.name, href: c.href, state: 'held', cause: 'Flux suspended', detail: null, mono: false, rank: 2 });
		const b = behindOf(c);
		if (b && c.facts) rows.push({ name: c.name, href: c.href, state: 'held', cause: 'Controller behind', detail: `${b} → ${c.facts.kuberikLatest}`, mono: true, rank: 3 });
	}
	return rows.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name)).map(({ rank: _r, ...r }) => r);
}
