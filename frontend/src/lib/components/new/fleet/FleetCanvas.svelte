<script lang="ts">
	/**
	 * FLEET CANVAS (exp/fleet v4). ROLE: the Fleet page's centrepiece, ONE card whose body is the film's dotted canvas with the estate
	 * drawn as a topology: hub top-left, a 1.5px bus, env lanes in pipeline order (PROD split by region group), clusters as deps-map
	 * nodes. WHY NEW: no product drawing places clusters; the nearest roles (Progress canvas for lanes, deps map for nodes and edges) are
	 * reused piece by piece, never restyled. REFERENCES: film-progress-held (card = canvas, env tags over a hairline, wave heads, dashed
	 * tiles, halo ring), film-deps-map (node grammar, elbow edges, held edge pill), Railway's project canvas (services as boxes on dots).
	 * Geometry is fleet-canvas.ts (pure, tested); this file only draws it. Motion: the pulse travelling to a moving cluster and the
	 * node's own WaveMark sweep, both off under prefers-reduced-motion.
	 */
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { href as toHref } from '$lib/paths';
	import { ServerOutline } from 'flowbite-svelte-icons';
	import { envTheme } from '../rollout-view';
	import { fleetCanvas, type CanvasNode } from './fleet-canvas';
	import FleetPreview from './FleetPreview.svelte';
	import type { Fleet } from './fleet-model';

	let { fleet, now = Date.now() }: { fleet: Fleet; now?: number } = $props();
	let w = $state(0);
	/* SELECT -> PREVIEW: a plain click opens the cluster over the canvas's right side; a modified click (new tab) keeps the link. */
	let selected = $state<string | null>(null);
	const sel = $derived(selected ? (fleet.clusters.find((c) => c.name === selected) ?? null) : null);
	/* COLLAPSE: a fold tile opens its column in place (no animation: the column grows, nothing slides) and "Show fewer" folds it back */
	let expanded = $state<Set<string>>(new Set());
	const toggle = (key: string) => { const n = new Set(expanded); if (n.has(key)) n.delete(key); else n.add(key); expanded = n; };
	const L = $derived(w ? fleetCanvas(fleet, w, expanded) : null);
	const pick = (e: MouseEvent, name: string) => {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		selected = selected === name ? null : name;
	};
	let fill = $state(0);
	let el = $state<HTMLElement | null>(null);
	$effect(() => {
		if (!el) return;
		const measure = () => { fill = Math.max(0, window.innerHeight - el!.getBoundingClientRect().top - window.scrollY - 24); };
		measure();
		window.addEventListener('resize', measure);
		return () => window.removeEventListener('resize', measure);
	});
	const ago = (iso: string | null) => {
		if (!iso) return '';
		const m = Math.max(1, Math.round((now - Date.parse(iso)) / 60000));
		return m < 60 ? `${m}m ago` : `${Math.round(m / 60)}h ago`;
	};
	const mark = (n: CanvasNode) => waveMark([{ state: n.tone }], n.name);
</script>

<Card icon={ServerOutline} title="Clusters" padded={false} smooth={false}>
	{#snippet rollup()}<span class="t-card-rollup flex items-baseline gap-1 whitespace-nowrap tabular-nums text-fg-muted" data-fleet-rollup><span class="text-fg">{fleet.clusters.length}</span> clusters{#if L?.rollup.attention}<span class="text-fg-disabled" aria-hidden="true">·</span><span class="text-fg">{L.rollup.attention}</span> need attention{/if}</span>{/snippet}
	<div class="canvas-dots fc-canvas" bind:this={el} bind:clientWidth={w} style:min-height={fill ? fill + 'px' : undefined} data-layout="canvas" data-fleet-canvas>
		{#if L}
			<div class="fc-stage" style:height="{L.height}px" style:width="{L.width}px">
				<svg class="fc-wires" width={L.width} height={L.height} aria-hidden="true">
					{#each L.wires as wr, i (i)}<path d={wr.d} class="fc-w-{wr.tone}" />{/each}
					{#each L.pulses as p, i (i)}<circle class="fc-pulse" r="3" style="offset-path: path('{p.path}'); animation-delay: {p.delay}s" />{/each}
				</svg>
				{#each L.lanes as lane (lane.tier + lane.y + lane.x)}
					<div class="fc-lane" style:left="{lane.x}px" style:top="{lane.y}px" style:width="{lane.w}px" data-fleet-lane={lane.tier}>
						<Chip role="env" theme={envTheme(lane.tier)} label={lane.label} />
						<span class="fc-hair" aria-hidden="true"></span>
					</div>
				{/each}
				{#each L.groups as g (g.label)}
					<span class="fc-group t-ui-sm text-fg-muted" style:left="{g.x}px" style:top="{g.y}px">{g.label}</span>
				{/each}
				{#each L.nodes as n (n.name)}
					<a href={toHref(n.href)} onclick={(e) => pick(e, n.name)} aria-current={selected === n.name ? 'true' : undefined} class="fc-node {selected === n.name ? 'fc-sel' : ''} {n.hub ? 'fc-hub' : ''} {n.halo ? `fc-halo fc-halo-${n.halo}` : n.tone === 'done' && !n.hub ? 'fc-quiet' : ''}" style:left="{n.x}px" style:top="{n.y}px" style:width="{n.w}px" style:height="{n.h}px" data-fleet-node={n.name} data-tone={n.tone}>
						<span class="fc-r1"><span class="t-card-title truncate text-fg">{n.name}</span><span class="t-card-rollup ml-auto shrink-0 tabular-nums text-fg-muted">{n.apps}</span></span>
						<span class="fc-r2"><WaveMark mark={mark(n)} /><span class="t-card-rollup truncate text-fg">{n.word}</span>{#if n.hub}<span class="fc-tag t-chip">Hub</span>{:else if n.behind}<span class="t-code-sm ml-auto shrink-0 text-fg-muted" title="kuberik {n.behind}; {n.cluster.facts?.kuberikLatest} is out">{n.behind}</span>{/if}</span>
					</a>
					{#if n.callout}
						<span class="fc-stub" style:left="{n.x + 24}px" style:top="{n.y + n.h}px" aria-hidden="true"></span>
						<span class="fc-call fc-call-{n.callout.tone} t-card-rollup" style:left="{n.x + 12}px" style:top="{n.y + n.h + 12}px" data-fleet-callout={n.name}>
							<span class="fc-dot" aria-hidden="true"></span>
							<span class="truncate text-fg">{n.callout.text}{#if n.callout.text === 'Last seen'} {ago(n.cluster.lastSeen)}{/if}</span>
							{#if n.callout.more}<span class="tabular-nums text-fg-muted">+{n.callout.more}</span>{/if}
						</span>
					{/if}
				{/each}
				{#each L.folds as f (f.key)}
					<button type="button" class="fc-fold t-card-rollup text-fg-muted" style:left="{f.x}px" style:top="{f.y}px" style:width="{f.w}px" style:height="{f.h}px" title={f.names.join(', ') || undefined} aria-expanded={f.open} onclick={() => toggle(f.key)} data-fleet-fold={f.key}>{f.text}</button>
				{/each}
			</div>
			{#if sel}<div class="fc-preview">{#key sel.name}<FleetPreview cluster={sel} {now} onclose={() => (selected = null)} />{/key}</div>{/if}
		{/if}
	</div>
</Card>

<style>
	.fc-canvas { position: relative; overflow-x: auto; border-radius: 0 0 8px 8px; }
	.fc-stage { position: relative; }
	.fc-wires { position: absolute; inset: 0; overflow: visible; }
	.fc-wires path { fill: none; stroke: var(--k-line-strong); stroke-width: 1.5; }
	.fc-wires path.fc-w-live { stroke: var(--k-active-line); }
	.fc-wires path.fc-w-danger { stroke: var(--k-danger-line); }
	.fc-wires path.fc-w-held { stroke: var(--k-held-line); }
	.fc-pulse { fill: var(--k-active-solid); opacity: 0; offset-rotate: 0deg; }
	@media (prefers-reduced-motion: no-preference) {
		.fc-pulse { animation: fc-travel 3.6s cubic-bezier(0.4, 0, 0.2, 1) infinite; }
	}
	@keyframes fc-travel {
		0% { offset-distance: 0%; opacity: 0; }
		8% { opacity: 1; }
		85% { opacity: 1; }
		100% { offset-distance: 100%; opacity: 0; }
	}
	.fc-lane { position: absolute; display: flex; align-items: center; gap: 12px; height: 20px; }
	.fc-hair { flex: 1; height: 1px; background: var(--k-line); }
	.fc-group { position: absolute; }
	.fc-node { position: absolute; display: flex; flex-direction: column; border: 1px solid var(--k-line); border-radius: 8px; background: var(--k-surface); text-decoration: none; color: inherit; }
	.fc-node:hover { border-color: var(--k-line-strong); }
	.fc-node:focus-visible { outline: 2px solid var(--k-active-solid); outline-offset: 2px; }
	.fc-r1 { display: flex; align-items: center; gap: 8px; height: 37px; padding: 0 12px; border-bottom: 1px solid var(--k-line); min-width: 0; }
	.fc-r2 { display: flex; align-items: center; gap: 4px; flex: 1; padding: 0 12px 0 8px; min-width: 0; }
	.fc-tag { margin-left: auto; display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border: 1px solid var(--k-line-strong); border-radius: 4px; color: var(--k-fg-muted); text-transform: uppercase; letter-spacing: 0.06em; }
	.fc-hub { border-color: var(--k-line-strong); }
	/* the halo: the Progress canvas's held ring, drawn round the node box at a 4px offset; only problems get one */
	/* the soft halo (film: the held gate's ring on Progress, the banner's glow): a tinted ring that fades out, the border in the state's line; no box fill */
	.fc-halo-danger { border-color: var(--k-danger-line); box-shadow: 0 0 0 4px color-mix(in oklab, var(--k-danger-solid) 12%, transparent), 0 0 24px 2px color-mix(in oklab, var(--k-danger-solid) 16%, transparent); }
	.fc-halo-held { border-color: var(--k-held-line); box-shadow: 0 0 0 4px color-mix(in oklab, var(--k-held-solid) 10%, transparent), 0 0 24px 2px color-mix(in oklab, var(--k-held-solid) 12%, transparent); }
	/* healthy nodes recede: the subtle line, so trouble is what the eye finds */
	.fc-quiet { border-color: var(--k-line-subtle, var(--k-line)); }
	.fc-stub { position: absolute; width: 1.5px; height: 12px; background: var(--k-line-strong); }
	/* the callout: the deps map's held edge pill (1px state line, small mark, neutral words) */
	.fc-call { position: absolute; display: inline-flex; align-items: center; gap: 6px; height: 24px; max-width: calc(100% - 24px); padding: 0 10px 0 8px; border: 1px solid var(--k-line); border-radius: 12px; background: var(--k-surface); white-space: nowrap; }
	.fc-call-danger { border-color: var(--k-danger-line); }
	.fc-call-held { border-color: var(--k-held-line); }
	.fc-dot { width: 6px; height: 6px; border-radius: 50%; flex: none; }
	.fc-call-danger .fc-dot { background: var(--k-danger-solid); }
	.fc-call-held .fc-dot { background: var(--k-held-solid); }
	.fc-fold { position: absolute; display: flex; align-items: center; padding: 0 12px; border: 1px dashed var(--k-line-strong); border-radius: 8px; background: transparent; text-align: left; cursor: pointer; }
	.fc-fold:hover { color: var(--k-fg); border-color: var(--k-fg-subtle); }
	.fc-sel { border-color: var(--k-active-line) !important; }
	/* the preview: docked over the canvas's right side (Railway's service panel), 400 wide, never wider than the canvas less a gutter */
	.fc-preview { position: absolute; top: 16px; right: 16px; width: min(400px, calc(100% - 32px)); z-index: 2; }
</style>
