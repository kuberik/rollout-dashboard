<script lang="ts">
	/**
	 * THE DEPENDENCY MAP (film Grow chapter, film5.js depMap(); exp/overview-film-deps 2026-11-29). The centrepiece of /dependencies:
	 * every service that declares or serves a contract is one card (DependencyMapNode) on a dotted ground you can pan and zoom, edge to
	 * edge under the top bar, no card around it (owner 2026-11-28 on the film: "the map is the whole page"). Dependents sit left, what
	 * they depend on right; orthogonal wires with rounded elbows; a held contract is an amber chip on its wire, just before the
	 * dependency, naming the range the held build asks (`^6.0.0`), as the film draws it.
	 *
	 * Layout, fold and tap-to-focus are ported from the film restyle r3 (layered.ts, fold.ts): a big estate folds its calm branches into
	 * "+N services" cards (never a held wire's ends or the focal neighbourhood); a tap on a service makes it the centre, its
	 * neighbourhood opens and the camera glides to it; a tap on a cluster opens it in place. Phones draw top-down in fixed columns and
	 * the page scroll is the vertical pan.
	 *
	 * Motion: the fit on load is settled (nothing moves on first paint); only a person's tap, zoom or button moves the camera or the cards.
	 */
	import { untrack, tick } from 'svelte';
	import { MinusOutline, PlusOutline, ExpandOutline, SearchOutline } from 'flowbite-svelte-icons';
	import HeldGlyph from '$lib/components/HeldGlyph.svelte';
	import Viewport from './DependencyMapViewport.svelte';
	import Node from './DependencyMapNode.svelte';
	import Cluster from './DependencyMapCluster.svelte';
	import { layeredLayout, packRows } from './layered';
	import { foldModel, isCluster, FOLD_MIN } from './fold';
	import { openCross, openRows, tapService } from './stable';
	import { boundsOf, fitView, zoomAt, type Bounds, type Camera } from './camera';
	import { GRID, NODE_H, NODE_H_PHONE, ROW_PITCH_PHONE, MIN_K, MAX_K, cardWidth, cardWidthPhone, chipWidth, CHIP_H, CHIP_H_PHONE } from './geo';
	import { DEPS_WORDS, topBlocker, type DepsModel } from './model';

	let {
		model,
		focus: wanted = [],
		openHref,
		query = '',
		onquery
	}: {
		model: DepsModel;
		/** the services a person searched for (`?q=` matches): the map opens centred on them */
		focus?: readonly string[];
		/** a service's page */
		openHref?: (service: string) => string | null;
		/** the search field's text (the page's `?q=`); the map is already narrowed to it */
		query?: string;
		/** a person typed in the search field: the page writes `?q=` (replaceState) and hands back the narrowed model */
		onquery?: (q: string) => void;
	} = $props();

	/** the field's own text: it follows `query` when the address changes from outside, never the echo of what was just typed */
	let draft = $state(untrack(() => query));
	$effect(() => {
		const q = query;
		untrack(() => {
			if (q.trim() !== draft.trim()) draft = q;
		});
	});

	const byId = $derived(new Map(model.nodes.map((n) => [n.id, n])));
	/** the initial centre: the best search match (a held one first), else the blocker that holds the most consumers (the banner's) */
	const anchor = $derived.by((): string | null => {
		const hits = wanted.filter((id) => byId.has(id));
		if (hits.length) return hits.find((id) => byId.get(id)?.held) ?? hits[0];
		return topBlocker(model);
	});

	let camera = $state<Camera>({ x: 0, y: 0, k: 1 });
	let size = $state({ w: 0, h: 0 });
	/** a tap re-focuses the map on a service; `expanded` = services opened out of a cluster */
	let refocus = $state<string | null>(null);
	let expanded = $state<string[]>([]);
	const focal = $derived(refocus && byId.has(refocus) ? refocus : anchor);
	const big = $derived(model.nodes.length >= FOLD_MIN);
	/** the map with every group folded: what the drawing is when nothing is open, and what an open group is derived from (stable.ts) */
	const folded0 = $derived(foldModel(model, { focal, expanded: [], min: big ? FOLD_MIN : Infinity, group: 'estate', layers: 'depth' }));
	const folded = $derived(expanded.length ? foldModel(model, { focal, expanded, min: big ? FOLD_MIN : Infinity, group: 'estate', layers: 'depth' }) : folded0);
	/**
	 * phones (under 640px) draw top-down: dependencies (providers) on top, dependents below, one card width in fixed columns. r3 (landing thread
	 * 2026-11-29): the film's phone Grow layout (film5.js depMap PH_POS): a dense 3-column grid, rows 175 apart, rows packed full
	 * (packRows), no card alone on a row, drawn 1:1 so the 11px type stays 11px. Two columns only when a name would not fit a third.
	 */
	const phone = $derived(size.w > 0 && size.w < 640);
	const PH_PAD = 8;
	const PH_GUTTER = 8;
	const phoneCardW = (n: number) => Math.floor((size.w - 2 * PH_PAD - (n + 0.5) * PH_GUTTER) / n);
	const verChars = $derived(Math.max(6, ...model.nodes.map((n) => (n.version ?? '').length)));
	const nameOf = (id: string) => (isCluster(id) ? `+${folded0.clusters.get(id)?.members.length ?? 0} services` : (byId.get(id)?.name ?? id));
	/**
	 * three columns; a card whose full name needs more than one takes two (R3-AD1-4: one long name must not halve the grid). Where most
	 * names need two (a narrow phone, ~360), two columns, and a card the count leaves alone on the last row takes the row's full width.
	 */
	const wide3 = (id: string) => cardWidthPhone(nameOf(id), verChars) > phoneCardW(3);
	// the grid is the folded map's, whether or not groups are open (opening one must not re-cut the columns)
	const cols = $derived(folded0.model.nodes.filter((n) => wide3(n.id)).length <= folded0.model.nodes.length * 0.3 ? 3 : 2);
	const unit = (id: string) => (cols === 3 && wide3(id) ? 2 : 1);
	const rowsBase = $derived(phone ? packRows(folded0.model.nodes.map((n) => n.id), folded0.model.edges, cols, unit) : null);
	/** a card's columns on a phone row: a long name takes two, a card the count leaves alone on a row takes the row */
	const spanIn = (rows: ReadonlyMap<string, number> | null) => (id: string): 1 | 2 => {
		if (unit(id) === 2) return 2;
		if (cols !== 2 || !rows) return 1;
		const r = rows.get(id);
		return [...rows.values()].filter((v) => v === r).length === 1 ? 2 : 1;
	};
	const widthOf = (id: string) => (phone ? cardWidthPhone(nameOf(id), verChars) : cardWidth(nameOf(id), verChars, DEPS_WORDS));
	const nodeH = $derived(phone ? NODE_H_PHONE : NODE_H);
	/** the least width of each column: the widest service of its layer, folded or not, so opening a group never re-cuts the columns */
	const minColW = $derived.by((): number[] | undefined => {
		if (phone || !big) return undefined;
		const out: number[] = [];
		for (const n of [...model.nodes, ...folded0.model.nodes]) {
			const t = folded0.tiers.get(folded0.into.get(n.id) ?? n.id);
			if (t !== undefined) out[t] = Math.max(out[t] ?? 0, widthOf(n.id));
		}
		return out.map((v) => v ?? 0);
	});
	const draw = (f: typeof folded, tiers: ReadonlyMap<string, number> | undefined, pinCross?: ReadonlyMap<string, number>) =>
		layeredLayout(f.model, {
			nodeH,
			widthOf,
			focal,
			tiers,
			pinCross,
			minColW,
			spanOf: phone ? spanIn(tiers ?? null) : undefined,
			whole: phone,
			// a tier's slot is the card snapped up to the 24px grid (56 -> 72), so the gap after it makes the 175 pitch
			tierGap: phone ? ROW_PITCH_PHONE - Math.ceil(NODE_H_PHONE / GRID) * GRID : undefined,
			orient: phone ? 'tb' : 'lr',
			centre: false,
			rowGap: phone ? GRID : 2 * GRID,
			colGap: 7 * GRID,
			restarts: 6,
			// desktop: a whole number of 48px steps, so a card centred between two columns still lands on the 24px dots; phone: the
			// columns fill the screen (one gutter between them)
			cardW: phone ? phoneCardW(cols) : Math.ceil(Math.max(...f.model.nodes.map((n) => widthOf(n.id)), 0) / (2 * GRID)) * 2 * GRID,
			perRow: phone ? cols : undefined,
			gutter: phone ? PH_GUTTER : 2 * GRID
		});
	/** the folded map, drawn from nothing */
	const baseLayout = $derived(draw(folded0, rowsBase ?? (big ? folded0.tiers : undefined)));
	/** phones: rows and columns of the map with the open groups' members in place (null while nothing is open) */
	const phoneOpen = $derived.by(() => {
		if (!phone || !rowsBase || !expanded.length) return null;
		const g = { cols, cardW: phoneCardW(cols), gutter: PH_GUTTER };
		const cross = baseLayout.cross;
		if (!cross) return null;
		return openRows({ rows: rowsBase, cross, span: (id) => ((baseLayout.nodes.get(id)?.w ?? 0) > g.cardW + 1 ? 2 : 1) }, folded0, new Set(expanded), g, unit);
	});
	/**
	 * Opening a group draws nothing afresh (stable.ts): the folded map stays where it is, the members take the group card's place in its
	 * layer and what stood below it in that layer moves down. Closing it is the folded map again.
	 */
	const layout = $derived.by(() => {
		if (!expanded.length) return baseLayout;
		const open = new Set(expanded);
		if (phone) {
			if (!phoneOpen) return draw(folded, rowsBase ?? undefined);
			return draw(folded, phoneOpen.rows, phoneOpen.cross);
		}
		const pitch = Math.ceil((nodeH + 2 * GRID) / GRID) * GRID;
		return draw(folded, big ? folded.tiers : undefined, baseLayout.cross ? openCross(baseLayout, folded0, open, { h: nodeH, pitch }) : undefined);
	});

	// ---- camera -------------------------------------------------------------------------------------------------------------------
	let userHold = $state(false);
	let pressGlide = $state(false);
	let glideTimer: ReturnType<typeof setTimeout> | undefined;
	/** phone zoom: 1:1 (the columns are sized to the width, and the 11px type may not shrink) */
	const phoneK = (_b: Bounds, _w: number) => 1;
	const phoneH = $derived(phone && layout.bounds.h ? Math.max(240, Math.ceil(layout.bounds.h * phoneK(layout.bounds, size.w) + 2 * PH_PAD + 64)) : null);
	/** the services one wire away from `id` */
	const hood = (id: string) => [id, ...folded.model.edges.filter((e) => e.consumer === id).map((e) => e.provider), ...folded.model.edges.filter((e) => e.provider === id).map((e) => e.consumer)];
	/**
	 * Fit on load. A desktop fits the whole estate between MIN_K (the 11px floor) and 1; an estate too big for that opens on the focal
	 * neighbourhood at MIN_K and pans. A phone fits the width and starts at the top; the page scrolls the rest.
	 */
	function fitFor(b: Bounds, view: { w: number; h: number }): Camera {
		if (view.w < 640) {
			const k = phoneK(b, view.w);
			return { k, x: (view.w - b.w * k) / 2 - b.x * k, y: PH_PAD + 64 - b.y * k };
		}
		// the whole estate at the floor: margins of 48, then 24, then 16 (one gutter) before the map opens cut. The top margin always
		// clears the tools row (16 + 32 + 16), so no card opens under the search field. (A 17-service estate under the banner at
		// 1440 x 900 fits whole only at the last step, as the film shows it.)
		const TOOLS = 64;
		const fitIn = (px: number) => {
			const top = Math.max(px, TOOLS);
			return { px, top, k: Math.min((view.w - 2 * px) / b.w, (view.h - top - px) / b.h) };
		};
		const tried = [48, 24, 16].map(fitIn);
		const fit = tried.find((t) => t.k >= MIN_K);
		if (fit || !focal) {
			const t = fit ?? tried[0];
			const k = Math.max(MIN_K, Math.min(MAX_K, t.k));
			return { k, x: (view.w - b.w * k) / 2 - b.x * k, y: t.top + (view.h - t.top - t.px - b.h * k) / 2 - b.y * k };
		}
		const pad = 48;
		// too big for the floor: open at MIN_K. Per axis: the estate centred when it fits, else its start; the focal neighbourhood is
		// always in view (centred on that axis when the start would leave it out), and the drawing's edge never leaves a gap.
		const k = MIN_K;
		const f = boundsOf(layout.nodes, hood(focal));
		const axis = (v: number, b0: number, bw: number, f0: number, fw: number, lead = pad) => {
			if (bw * k <= v - lead - pad) return lead + (v - lead - pad - bw * k) / 2 - b0 * k;
			const start = lead - b0 * k;
			if (start + (f0 + fw) * k <= v - pad) return start;
			const centred = v / 2 - (f0 + fw / 2) * k;
			return Math.max(v - pad - (b0 + bw) * k, Math.min(start, centred));
		};
		let x = axis(view.w, b.x, b.w, f.x, f.w);
		if (b.w * k > view.w - 2 * pad) {
			// across, the view cuts the estate somewhere: cut it in a gap between columns, never through a card. Each column's left edge
			// is a candidate start; keep the focal neighbourhood whole, show the most whole cards and cut the fewest.
			const ps = [...layout.nodes.values()];
			// whole cards in view, less the cards the edge cuts through
			const whole = (cx: number) =>
				ps.reduce((n, q) => {
					const l = cx + q.x * k;
					const r = cx + (q.x + q.w) * k;
					return n + (l >= 0 && r <= view.w ? 1 : r > 0 && l < view.w ? -1 : 0);
				}, 0);
			const fits = (cx: number) => cx + f.x * k >= 0 && cx + (f.x + f.w) * k <= view.w;
			let best = x;
			let bestN = fits(x) ? whole(x) : -1;
			for (const cx of [...new Set(ps.map((q) => q.x))].map((v) => pad - v * k)) {
				const n = fits(cx) ? whole(cx) : -1;
				if (n > bestN || (n === bestN && Math.abs(cx - x) < Math.abs(best - x))) ((best = cx), (bestN = n));
			}
			x = best;
		}
		return { k, x, y: axis(view.h, b.y, b.h, f.y, f.h, TOOLS) };
	}
	function glideTo(c: Camera) {
		pressGlide = true;
		camera = c;
		clearTimeout(glideTimer);
		glideTimer = setTimeout(() => (pressGlide = false), 720);
	}
	function fitAll() {
		sel = null;
		userHold = false;
		glideTo(fitFor(layout.bounds, size));
	}
	const LIM = $derived({ min: phone ? 1 : MIN_K, max: 1.6 });
	function zoomBy(f: number) {
		userHold = true;
		glideTo(zoomAt(camera, { x: size.w / 2, y: size.h / 2 }, f, LIM));
	}
	$effect(() => {
		const w = size.w;
		const h = size.h;
		if (!model.nodes.length) return;
		const b = layout.bounds;
		if (!w || !h || userHold) return;
		untrack(() => {
			pressGlide = false;
			camera = fitFor(b, { w, h });
		});
	});

	// ---- selection and focus -----------------------------------------------------------------------------------------------------
	let sel = $state<string | null>(null);
	let hover = $state<string | null>(null);
	const focusId = $derived(sel ?? hover);
	const lit = $derived(focusId ? new Set(hood(focusId)) : null);
	/** phones, top-down: a wire that skips a whole tier only passes by in the gutters; drawn quieter so a bundle reads as texture */
	const passesBy = (e: { consumer: string; provider: string }) => {
		const a = layout.nodes.get(e.consumer);
		const b = layout.nodes.get(e.provider);
		return phone && !!a && !!b && Math.abs(b.tier - a.tier) > 1;
	};
	const edgeLit = (e: { provider: string; consumer: string }) => !!focusId && (e.consumer === focusId || e.provider === focusId);

	/** a layout change a person started moves: cards glide to their new place, wires step aside and come back once they land */
	const MORPH_MS = 560;
	let morph = $state(false);
	let wiresAway = $state(false);
	let morphTimer: ReturnType<typeof setTimeout> | undefined;
	let fromAt = new Map<string, { dx: number; dy: number }>();
	let toAt = new Map<string, { dx: number; dy: number }>();
	const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
	function morphTo(change: () => void) {
		const before = layout;
		const beforeInto = folded.into;
		change();
		const after = layout;
		const afterInto = folded.into;
		fromAt = new Map();
		toAt = new Map();
		for (const [id, q] of after.nodes) {
			if (before.nodes.has(id)) continue;
			const c = beforeInto.get(id);
			const o = c ? before.nodes.get(c) : undefined;
			if (o) fromAt.set(id, { dx: o.x - q.x, dy: o.y - q.y });
		}
		for (const [id, q] of before.nodes) {
			if (after.nodes.has(id)) continue;
			const into = isCluster(id) ? undefined : afterInto.get(id);
			const o = into ? after.nodes.get(into) : undefined;
			if (o) toAt.set(id, { dx: o.x - q.x, dy: o.y - q.y });
		}
		if (reduced()) return;
		morph = true;
		wiresAway = true;
		clearTimeout(morphTimer);
		morphTimer = setTimeout(() => ((morph = false), (wiresAway = false)), MORPH_MS);
	}
	const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
	function arrive(_: Element, id: string) {
		if (!morph) return { duration: 0 };
		const o = fromAt.get(id) ?? { dx: 0, dy: 0 };
		return { duration: MORPH_MS, easing: ease, css: (t: number) => `transform: translate(${o.dx * (1 - t)}px, ${o.dy * (1 - t)}px); opacity: ${Math.min(1, t * 1.6)}` };
	}
	function leave(_: Element, id: string) {
		if (!morph) return { duration: 0 };
		const o = toAt.get(id) ?? { dx: 0, dy: 0 };
		return { duration: MORPH_MS, easing: ease, css: (t: number) => `transform: translate(${o.dx * (1 - t)}px, ${o.dy * (1 - t)}px); opacity: ${t * t}` };
	}

	let host = $state<HTMLDivElement>();
	async function scrollToCard(id: string) {
		await tick();
		const q = layout.nodes.get(id);
		const vp = host?.querySelector('[data-deps-canvas]');
		if (!q || !vp) return;
		const top = vp.getBoundingClientRect().top + window.scrollY + camera.y + (q.y + q.h / 2) * camera.k;
		window.scrollTo({ top: Math.max(0, top - window.innerHeight / 2), behavior: reduced() ? 'auto' : 'smooth' });
	}
	/** a tap on a service: it becomes the centre; a second tap on the selected one lets go */
	function select(id: string) {
		if (isCluster(id)) return openCluster(id);
		if (sel === id) {
			sel = null;
			return;
		}
		sel = id;
		userHold = true;
		// groups open: the tap only focuses (wires lit, the rest dimmed). Nothing re-lays out or closes, the zoom stays, and the view
		// pans (or the page scrolls) only when the service is off screen.
		if (expanded.length) return void panTo(id);
		if (id !== focal) {
			morphTo(() => {
				const n = tapService({ refocus, expanded }, id);
				refocus = n.refocus;
				expanded = [...n.expanded];
			});
		}
		if (phone) return void scrollToCard(id);
		const f = fitView(boundsOf(layout.nodes, hood(id)), size, { padding: 64, minZoom: MIN_K, maxZoom: MAX_K });
		glideTo(f);
	}
	/** bring a service into view without changing the zoom: a gentle pan (desktop) or scroll (phone), and only if it is off screen */
	function panTo(id: string) {
		const q = layout.nodes.get(id);
		if (!q) return;
		if (phone) {
			const vp = host?.querySelector('[data-deps-canvas]');
			if (!vp) return;
			const top = vp.getBoundingClientRect().top + camera.y + q.y * camera.k;
			if (top < 64 || top + q.h * camera.k > window.innerHeight - 64) void scrollToCard(id);
			return;
		}
		const k = camera.k;
		const l = camera.x + q.x * k;
		const t = camera.y + q.y * k;
		const pad = 48;
		if (l >= pad && t >= 64 && l + q.w * k <= size.w - pad && t + q.h * k <= size.h - pad) return;
		glideTo({ k, x: size.w / 2 - (q.x + q.w / 2) * k, y: size.h / 2 - (q.y + q.h / 2) * k });
	}
	function openCluster(id: string) {
		const c = folded.clusters.get(id);
		if (!c) return;
		userHold = true;
		// opens in place: the camera and the page scroll stay where they are (the members appear where the card was)
		morphTo(() => (expanded = [...expanded, ...c.members]));
	}

	// ---- the gate chips: one per contract wire, at the consumer's end of it (the consumer's contract; flipped 2026-12-06 with the map: providers left). A held one names the range its held build asks (`^1.12.0`) and its wire runs amber.
	// A SATISFIED contract whose consumer's deployed release declares a range (`requires[contract]`) gets the same pill in the success
	// hue with a check: the range it asked and got (film 42.7 s: `^6.0.0` once payments-svc ships 6.0.0). Held pills stack first.
	type Chip = { id: string; x: number; y: number; w: number; h: number; text: string; consumer: string; providers: string[]; ok: boolean };
	const chips = $derived.by((): Chip[] => {
		const out: Chip[] = [];
		const h = phone ? CHIP_H_PHONE : CHIP_H;
		const b = layout.bounds;
		/** never outside the drawing (a phone fits the drawing's width exactly), never on top of another pill */
		const overlaps = (c: Chip) => out.some((o) => Math.abs(o.x - c.x) < (o.w + c.w) / 2 + 4 && Math.abs(o.y - c.y) < (o.h + c.h) / 2 + 4);
		const place = (c: Chip) => {
			const clamp = () => (c.x = Math.max(b.x + c.w / 2 + 4, Math.min(b.x + b.w - c.w / 2 - 4, c.x)));
			clamp();
			for (let i = 0; i < 6 && overlaps(c); i++) {
				if (phone) c.x += c.w + 6;
				else c.y += h + 6;
				clamp();
			}
			out.push(c);
		};
		// one pill per wire, at the CONSUMER's end of it (providers are drawn left/top, consumers right/below, so the wire runs provider ->
		// consumer and the contract the consumer asks reads as it arrives: `ledger-core ──[^6.0.0]── payments-svc`). Each wire leaves its
		// consumer through the gate, which is where its contract is checked. Held pills place first, so a satisfied one gives way to a
		// held one, never the reverse.
		const pills = [...folded.model.edges.filter((e) => e.held), ...folded.model.edges.filter((e) => !e.held && e.range)];
		for (const e of pills) {
			const q = layout.nodes.get(e.consumer);
			if (!q) continue;
			const ok = !e.held;
			const text = ok ? e.range! : (e.need ?? e.contract ?? 'held');
			const w = chipWidth(text, phone);
			const c: Chip = phone
				? { id: e.id, x: q.x + q.w / 2, y: q.y - 8 - h / 2, w, h, text, consumer: e.consumer, providers: [e.provider], ok }
				: { id: e.id, x: q.x - 16 - w / 2, y: q.y + q.h / 2, w, h, text, consumer: e.consumer, providers: [e.provider], ok };
			place(c);
		}
		return out;
	});

	/** nothing transitions until the map has measured itself and landed its first fit (a settled load does not move) */
	let settled = $state(false);
	$effect(() => {
		if (settled || !size.w) return;
		const t = setTimeout(() => (settled = true), 800);
		return () => clearTimeout(t);
	});

	const heldCount = $derived(model.heldRollouts ?? 0);
	const selNode = $derived(sel ? byId.get(sel) : undefined);
	const selHref = $derived(selNode ? (openHref?.(selNode.name) ?? null) : null);
	const W = $derived(layout.bounds.x + layout.bounds.w + 40);
	const H = $derived(layout.bounds.y + layout.bounds.h + 40);
</script>

<div class="dm-host" class:dm-settling={!settled} bind:this={host} data-map-orient={phone ? 'tb' : 'lr'} data-map-folded={folded.clusters.size} data-map-held={heldCount}>
	{#if model.nodes.length}
	<Viewport bind:camera bind:size glide={pressGlide} limits={LIM} height={phoneH} onuser={() => ((userHold = true), (pressGlide = false))} onbackground={() => (sel = null)} onescape={() => (sel = null)}>
		<svg class="dm-wires" class:dm-away={wiresAway} width={W} height={H} aria-hidden="true">
			{#each folded.model.edges as e (e.id)}
				{@const r = layout.routes.get(e.id)}
				{#if r}
					<path d={r.d} class="dm-wire" class:dm-wire-held={e.held} class:dm-wire-pass={passesBy(e)} class:dm-wire-on={edgeLit(e)} class:dm-wire-dim={!!focusId && !edgeLit(e)} data-consumer={e.consumer} data-provider={e.provider} data-held={e.held ? 'true' : null} />
				{/if}
			{/each}
		</svg>
		{#each folded.model.nodes as n (n.id)}
			{@const q = layout.nodes.get(n.id)}
			{@const cl = folded.clusters.get(n.id)}
			{#if q && cl}
				<div class="dm-slot" class:dm-morph={morph} in:arrive={n.id} out:leave={n.id}>
					<Cluster
						id={n.id}
						names={cl.members.map((m) => byId.get(m)?.name ?? m)}
						moving={cl.members.some((m) => byId.get(m)?.word === 'Deploying' || byId.get(m)?.word === 'Checking')}
						p={q}
						compact={phone}
						dim={!!lit && !lit.has(n.id)}
						onopen={openCluster}
					/>
				</div>
			{:else if q}
				<div class="dm-slot" class:dm-morph={morph} in:arrive={n.id} out:leave={n.id}>
					<Node node={n} p={q} compact={phone} dim={!!lit && !lit.has(n.id)} selected={sel === n.id} onselect={select} onhover={(id) => (hover = id)} />
				</div>
			{/if}
		{/each}
		{#each chips as c (c.id)}
			<span
				class="dm-chip"
				class:dm-chip-ok={c.ok}
				class:dm-chip-phone={phone}
				class:dm-away={wiresAway}
				class:dm-wire-dim={!!focusId && c.consumer !== focusId && !c.providers.includes(focusId)}
				style="left:{c.x - c.w / 2}px;top:{c.y - c.h / 2}px;width:{c.w}px;height:{c.h}px"
				data-map-gate={c.id}
				data-consumer={c.consumer}
				data-map-gate-state={c.ok ? 'satisfied' : 'held'}
				title="{c.ok ? 'Satisfied' : 'Held'}: needs {c.text}"
			>
				{#if c.ok}
					<svg class="dm-chip-mark dm-chip-check" width={phone ? 12 : 16} height={phone ? 12 : 16} viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
				{:else}
					<HeldGlyph size={phone ? 12 : 16} class="dm-chip-mark" />
				{/if}
				<span class="dm-chip-text">{c.text}</span>
			</span>
		{/each}
		{#snippet overlay()}
			{#if selNode}
				<div class="dm-pick" data-map-overlay>
					<span class="dm-pick-name">{selNode.name}</span>
					{#if selHref}<a class="nav-link dm-pick-open !py-0" href={selHref}>Open ›</a>{/if}
				</div>
			{/if}
		{/snippet}
	</Viewport>
	{:else}
		<!-- nothing matches the search: the ground stays, the map says so in one line -->
		<div class="dm-empty" data-deps-canvas>
			<p class="t-meta dm-empty-note">No service matches “{query.trim()}”.</p>
		</div>
	{/if}
	<!-- the tools sit OUTSIDE the map/empty branch, so the field keeps focus while a search empties the map and fills it again -->
	{@render tools(model.nodes.length > 0)}
</div>

<!-- the map's tools, floating top-left (film chip style): search the services, then zoom out / in / fit beside it -->
{#snippet tools(live: boolean)}
	<div class="dm-tools" data-map-overlay>
		<label class="dm-search">
			<SearchOutline class="dm-search-ic h-4 w-4" aria-hidden="true" />
			<span class="sr-only">Search services</span>
			<input
				type="search"
				class="dm-search-input"
				placeholder="Search services"
				autocomplete="off"
				spellcheck="false"
				data-map-search
				bind:value={draft}
				oninput={() => onquery?.(draft)}
				onkeydown={(e) => {
					if (e.key === 'Escape' && draft) {
						e.stopPropagation();
						draft = '';
						onquery?.('');
					}
				}}
			/>
		</label>
		<button type="button" class="btn btn-secondary btn-sm btn-icon dm-tool" aria-label="Zoom out" disabled={!live} onclick={() => zoomBy(1 / 1.25)}><MinusOutline class="h-4 w-4" /></button>
		<button type="button" class="btn btn-secondary btn-sm btn-icon dm-tool" aria-label="Zoom in" disabled={!live} onclick={() => zoomBy(1.25)}><PlusOutline class="h-4 w-4" /></button>
		<button type="button" class="btn btn-secondary btn-sm btn-icon dm-tool" aria-label="Fit the map" disabled={!live} onclick={fitAll}><ExpandOutline class="h-4 w-4" /></button>
	</div>
{/snippet}

<style>
	.dm-host {
		position: relative;
		height: 100%;
	}
	.dm-settling :global(*) {
		transition: none !important;
	}
	.dm-slot {
		position: absolute;
		left: 0;
		top: 0;
		width: 0;
		height: 0;
	}
	.dm-morph > :global([data-map-node]) {
		transition:
			left 560ms cubic-bezier(0.45, 0, 0.55, 1),
			top 560ms cubic-bezier(0.45, 0, 0.55, 1),
			width 560ms cubic-bezier(0.45, 0, 0.55, 1),
			opacity 160ms ease;
	}
	.dm-wires {
		position: absolute;
		left: 0;
		top: 0;
		overflow: visible;
		pointer-events: none;
	}
	.dm-wire {
		fill: none;
		stroke: var(--k-wire);
		stroke-width: 1.25;
		vector-effect: non-scaling-stroke;
		transition:
			opacity 160ms ease,
			stroke 160ms ease;
	}
	/* a held contract's wire runs in the held hue to the dependency it waits for (one hue, one meaning; a mark, not an area) */
	.dm-wire-held {
		stroke: var(--k-held-solid);
		stroke-width: 1.5;
	}
	.dm-wire-pass:not(.dm-wire-held):not(.dm-wire-on) {
		stroke-width: 1;
		opacity: 0.55;
	}
	.dm-wire-on {
		stroke: var(--k-fg-subtle);
		stroke-width: 1.75;
	}
	.dm-wire-on.dm-wire-held {
		stroke: var(--k-held-solid);
	}
	.dm-wire-dim {
		opacity: 0.3;
	}
	.dm-away {
		opacity: 0 !important;
		transition: opacity 120ms ease;
	}
	/* the held gate: the film's amber pill on the wire (held tint, held line, the held mark, the range in mono) */
	.dm-chip {
		position: absolute;
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 0 12px 0 10px;
		border: 1px solid var(--k-held-line);
		border-radius: 999px;
		background: var(--k-held-tint);
		color: var(--k-held-fg);
		pointer-events: none;
		transition: opacity 160ms ease;
	}
	/* satisfied: the same pill in the success hue (tint, line, ink), a check for the mark; the wire stays neutral (healthy spends no line) */
	.dm-chip-ok {
		border-color: var(--k-success-line);
		background: var(--k-success-tint);
		color: var(--k-success-fg);
	}
	.dm-chip :global(.dm-chip-mark) {
		flex: none;
	}
	/* neutral ink (2026-12-03): the pill keeps its tint and its mark's colour; the range text is plain ink */
	.dm-chip-text {
		color: var(--k-fg);
		font-family: var(--font-mono);
		font-variant-ligatures: none;
		font-size: 15px;
		line-height: 1;
		font-weight: 500;
		white-space: nowrap;
	}
	.dm-chip-phone {
		gap: 6px;
		padding: 0 8px;
	}
	.dm-chip-phone .dm-chip-text {
		font-size: 12px;
	}
	.dm-pick {
		position: absolute;
		left: 16px;
		bottom: 16px;
		max-width: calc(100% - 32px);
		display: inline-flex;
		align-items: center;
		gap: 12px;
		height: 36px;
		padding: 0 12px;
		border: 1px solid var(--k-line);
		border-radius: 8px;
		background: var(--k-surface);
		box-shadow: var(--k-shadow-overlay);
	}
	.dm-pick-name {
		font-size: 14px;
		font-weight: 600;
		white-space: nowrap;
	}
	/* the tools: one row, top-left over the map. The search is the film's chip (a pill on the surface, hairline, overlay shadow); the
	   zoom buttons are the product's secondary icon buttons at the same 32px height, 4px apart, 8px after the field */
	.dm-tools {
		position: absolute;
		z-index: 2;
		left: 16px;
		top: 16px;
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.dm-search {
		position: relative;
		display: flex;
		align-items: center;
		width: 240px;
		height: 32px;
		margin-right: 4px;
		border-radius: 999px;
		background: var(--k-surface);
		/* the hairline is drawn inside (an inset ring), so the field itself is the full 32 / 44px, the buttons' height */
		box-shadow:
			inset 0 0 0 1px var(--k-line),
			var(--k-shadow-overlay);
		color: var(--k-fg-subtle);
		cursor: text;
	}
	.dm-search:focus-within {
		box-shadow:
			inset 0 0 0 1px var(--k-fg-subtle),
			var(--k-shadow-overlay);
	}
	.dm-search :global(.dm-search-ic) {
		position: absolute;
		left: 12px;
		pointer-events: none;
	}
	.dm-search-input {
		width: 100%;
		height: 100%;
		padding: 0 14px 0 36px;
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: var(--k-fg);
		font-size: 14px;
		line-height: 20px;
		outline: none;
		user-select: text;
		-webkit-user-select: text;
	}
	.dm-search-input::placeholder {
		color: var(--k-fg-subtle);
	}
	.dm-search-input:focus {
		box-shadow: none;
	}
	.dm-tool {
		flex: none;
		box-shadow: var(--k-shadow-overlay);
	}
	.dm-empty {
		position: relative;
		height: 100%;
		min-height: 240px;
		background-color: var(--k-ground);
		background-image: radial-gradient(circle, var(--k-line) 1px, transparent 1.2px);
		background-size: 24px 24px;
	}
	.dm-empty-note {
		position: absolute;
		left: 0;
		right: 0;
		top: 45%;
		text-align: center;
		color: var(--k-fg-subtle);
	}
	@media (max-width: 639.98px) {
		/* phones: the field takes the row, the three zoom buttons sit after it; every target 44px */
		.dm-tools {
			left: 12px;
			right: 12px;
			top: 12px;
		}
		.dm-search {
			flex: 1 1 auto;
			width: auto;
			min-width: 0;
			height: 44px;
		}
		.dm-search-input {
			font-size: 16px;
		}
		/* phones: the page scrolls the map, so the picked service's chip rides above the tab bar where the thumb is */
		.dm-pick {
			position: fixed;
			left: 12px;
			right: 12px;
			top: auto;
			bottom: calc(var(--tabbar-h, 0px) + 12px);
			max-width: none;
			justify-content: space-between;
			height: 44px;
		}
		.dm-pick-open {
			display: inline-flex;
			align-items: center;
			min-height: 44px;
		}
		/* phones: 44px touch targets */
		.dm-tools :global(.btn) {
			width: 44px;
			height: 44px;
		}
	}
</style>
