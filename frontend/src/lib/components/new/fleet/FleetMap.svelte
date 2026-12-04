<svelte:options runes={true} />

<script lang="ts">
	/**
	 * FLEET MAP (v1, topology). ROLE: "where does each environment physically run, and is every cluster up?"
	 * REFERENCE: the app Progress canvas (Stages.svelte, the film's progress-held frame): env tags on one line over a dotted canvas, place
	 * tiles under them, 1.5px connectors, a 47px Card header with a 12/500 rollup. WHY NEW: nothing else draws clusters against envs.
	 * A cluster is drawn ONCE under its main env (most places); a 1.5px connector with an end dot reaches each other env it hosts, on that
	 * env's dashed guide. Phone: the env line stacks, as Stages' list does, and the connector runs down a gutter rail.
	 */
	import { ServerOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { href } from '$lib/paths';
	import { envTheme } from '../rollout-view';
	import type { Fleet } from './fleet-model';
	import { layoutMap, stateWord, stateMark, ageWord, foldRegions, mapRollup, type Placement } from './fleet-map';

	let { fleet }: { fleet: Fleet } = $props();
	const REGION_FOLD = 6;
	const L = $derived(layoutMap(fleet));
	const n = $derived(Math.max(1, L.tiers.length));
	let w = $state(0);
	const wide = $derived(w >= Math.max(560, n * 200 + 56));
	const now = new Date();
	let open = $state<Record<string, boolean>>({});
	const envOf = (tier: string) => fleet.envs.find((e) => e.tier === tier)!;
	const placed = $derived(L.placements.filter((p) => p.main >= 0));
	const unplaced = $derived(L.placements.filter((p) => p.main < 0));

	/* phone: one flat list of rows (env head, then its tiles); rails use these row numbers */
	type Item = { kind: 'head'; col: number } | { kind: 'tile'; p: Placement };
	const items = $derived.by<Item[]>(() => {
		const out: Item[] = [];
		L.tiers.forEach((_, col) => {
			out.push({ kind: 'head', col });
			for (const p of placed.filter((q) => q.main === col)) out.push({ kind: 'tile', p });
		});
		for (const p of unplaced) out.push({ kind: 'tile', p });
		return out;
	});
	const headRow = (col: number) => items.findIndex((i) => i.kind === 'head' && i.col === col) + 1;
	const tileRow = (p: Placement) => items.findIndex((i) => i.kind === 'tile' && i.p === p) + 1;
	const multi = $derived(placed.filter((p) => p.cols.length > 1));
	const lane = (p: Placement) => multi.indexOf(p) % 4;
	const gutter = $derived(multi.length ? 10 + 8 * Math.min(multi.length, 4) : 0);
	const rail = (p: Placement) => {
		const rows = [...p.cols.map(headRow), tileRow(p)];
		return { a: Math.min(...rows), b: Math.max(...rows) };
	};
</script>

{#snippet tile(p: Placement, big: boolean)}
	{@const c = p.cluster}
	{@const down = c.reach === 'unreachable'}
	{@const seen = ageWord(c.lastSeen, now)}
	<div class="fm-tile {down ? 'fm-down' : ''} {big ? 'fm-big' : ''}" data-fleet-tile={c.name} data-reach={c.reach}>
		<a href={href(c.href)} class="fm-row1 hover:bg-hover">
			<span class="fm-mark" aria-hidden="true"><StatusMark state={stateMark(c)} /></span>
			<span class="t-card-title min-w-0 truncate text-fg">{c.name}</span>
			{#if c.role === 'hub'}<span class="t-label shrink-0 text-fg-subtle">Hub</span>{/if}
			<span class="t-ui-sm ml-auto shrink-0 whitespace-nowrap text-fg-muted">{stateWord(c)}</span>
		</a>
		<a href={href(c.rolloutsHref)} class="fm-row2 t-meta text-fg-muted hover:bg-hover">
			{#if down && seen}<span class="shrink-0">last seen {seen}</span><span aria-hidden="true">·</span>{/if}
			<span class="shrink-0">{c.places} {c.places === 1 ? 'place' : 'places'}</span><span aria-hidden="true">·</span><span class="shrink-0">{c.apps} {c.apps === 1 ? 'app' : 'apps'}</span>{#if c.regions.length}<span aria-hidden="true">·</span><span class="min-w-0 truncate">{c.regions.length} {c.regions.length === 1 ? 'region' : 'regions'}</span>{/if}
		</a>
	</div>
{/snippet}

<Card title="Fleet" icon={ServerOutline} verdict={mapRollup(fleet)}>
	<div class="canvas-dots fm-canvas min-w-0" class:fm-w={wide} bind:clientWidth={w} data-fleet-map data-fleet-form={wide ? 'map' : 'list'}>
		{#if wide}
			<div class="fm-grid" style="grid-template-columns: repeat({n}, minmax(0, 1fr));">
				{#each L.tiers as t, i (t)}
					<a href={href(envOf(t).rolloutsHref)} class="fm-head" style="grid-column: {i + 1}; grid-row: 1;" aria-label="{t} rollouts">
						<span class="fm-chip"><Chip role="env" theme={envTheme(t)} label={t} /></span><span class="fm-hair" aria-hidden="true"></span>
					</a>
					{#if L.rows}<span class="fm-guide" style="grid-column: {i + 1}; grid-row: 2 / span {L.rows};" aria-hidden="true"></span>{/if}
				{/each}
				{#each L.placements as p (p.cluster.name)}
					{@const k = p.cols.length ? p.cols[p.cols.length - 1]! - p.cols[0]! + 1 : 1}
					{#if p.main >= 0 && p.cols.length > 1}
						<span class="fm-conn {p.cluster.reach === 'unreachable' ? 'fm-conn-dash' : ''}" style="grid-column: {p.cols[0]! + 1} / {p.cols[p.cols.length - 1]! + 2}; grid-row: {p.row + 2}; --k: {k};" aria-hidden="true" data-fleet-conn={p.cluster.name}>
							<span class="fm-line" style="left: calc(100% / {k} / 2); right: calc(100% / {k} / 2);"></span>
							{#each p.cols as ci (ci)}{#if ci !== p.main}<span class="fm-dot" style="left: calc(100% * {ci - p.cols[0]! + 0.5} / {k});"></span>{/if}{/each}
						</span>
					{/if}
					<div class="fm-cell" style="grid-column: {p.main < 0 ? '1 / -1' : p.main + 1}; grid-row: {p.row + 2};">
						<div class={p.main < 0 ? 'fm-solo' : ''} style:--n={n}>
							{@render tile(p, true)}
							{#if p.cluster.regions.length > 1}
								{@const f = foldRegions(p.cluster.regions, REGION_FOLD, !!open[p.cluster.name])}
								<ul class="fm-regions" aria-label="Regions of {p.cluster.name}">
									{#each f.shown as r (r)}<li class="t-meta text-fg-muted fm-region">{r}</li>{/each}
									{#if f.more}<li><button type="button" class="fm-more t-meta text-fg-muted" onclick={() => (open[p.cluster.name] = true)}>+{f.more}</button></li>
									{:else if open[p.cluster.name]}<li><button type="button" class="fm-more t-meta text-fg-muted" onclick={() => (open[p.cluster.name] = false)}>Fold</button></li>{/if}
								</ul>
							{/if}
						</div>
					</div>
				{/each}
			</div>
		{:else}
			<div class="fm-list" style="grid-template-columns: {gutter}px minmax(0, 1fr);">
				{#each items as it, r (r)}
					{#if it.kind === 'head'}
						<a href={href(envOf(L.tiers[it.col]!).rolloutsHref)} class="fm-head" style="grid-column: 2; grid-row: {r + 1};" aria-label="{L.tiers[it.col]} rollouts">
							<span class="fm-chip"><Chip role="env" theme={envTheme(L.tiers[it.col]!)} label={L.tiers[it.col]!} /></span><span class="fm-hair" aria-hidden="true"></span>
						</a>
					{:else}
						<div class="fm-cell" style="grid-column: 2; grid-row: {r + 1};">{@render tile(it.p, false)}</div>
					{/if}
				{/each}
				{#each multi as p (p.cluster.name)}
					{@const rl = rail(p)}
					<span class="fm-rail {p.cluster.reach === 'unreachable' ? 'fm-rail-dash' : ''}" style="grid-column: 1; grid-row: {rl.a} / {rl.b + 1}; left: {lane(p) * 8 + 4}px;" aria-hidden="true" data-fleet-conn={p.cluster.name}></span>
					{#each p.cols as ci (ci)}
						{#if ci !== p.main}<span class="fm-stub" style="grid-column: 1; grid-row: {headRow(ci)}; left: {lane(p) * 8 + 4}px;" aria-hidden="true"></span>{/if}
					{/each}
					<span class="fm-stub fm-stub-tile" style="grid-column: 1; grid-row: {tileRow(p)}; left: {lane(p) * 8 + 4}px;" aria-hidden="true"></span>
				{/each}
			</div>
		{/if}
	</div>
</Card>

<style>
	.fm-canvas { padding: 16px; border-bottom-left-radius: 7px; border-bottom-right-radius: 7px; }
	.fm-canvas.fm-w { padding: 28px 12px 32px; }
	.fm-grid { display: grid; row-gap: 20px; position: relative; }
	.fm-head { display: flex; min-width: 0; align-items: center; min-height: 28px; padding: 0 14px 0 14px; }
	.fm-chip { display: inline-flex; zoom: 1.25; }
	.fm-list .fm-chip { zoom: 1; border-radius: 4px; background: var(--k-ground); position: relative; z-index: 1; }
	.fm-hair { height: 1px; min-width: 0; flex: 1; margin-left: 12px; background: var(--k-line); }
	.fm-list .fm-head { padding: 0; min-height: 44px; }
	/* each env's guide: a dashed hairline down the column's centre, the line a connector's end dot lands on */
	.fm-guide { position: relative; justify-self: stretch; pointer-events: none; }
	.fm-guide::before { content: ''; position: absolute; left: 50%; top: -6px; bottom: -6px; border-left: 1px dashed var(--k-line); }
	.fm-cell { position: relative; z-index: 1; min-width: 0; padding: 0 14px; }
	.fm-solo { width: calc(100% / var(--n)); min-width: 0; }
	.fm-conn { position: relative; z-index: 0; pointer-events: none; }
	.fm-line { position: absolute; top: 22px; height: 0; border-top: 1.5px solid var(--k-line-strong); transform: translateY(-0.75px); }
	.fm-conn-dash .fm-line { border-top-style: dashed; }
	.fm-dot { position: absolute; top: 22px; width: 8px; height: 8px; border-radius: 9999px; background: var(--k-ground); border: 1.5px solid var(--k-line-strong); transform: translate(-50%, -50%); }
	.fm-tile { position: relative; overflow: hidden; border: 1px solid var(--k-line); border-radius: 10px; background: var(--k-surface); }
	.fm-tile.fm-down { background: var(--k-ground); border-style: dashed; border-color: var(--k-line-strong); }
	.fm-row1, .fm-row2 { display: flex; min-width: 0; align-items: center; }
	.fm-row1 { gap: 10px; min-height: 44px; padding: 6px 14px 6px 12px; }
	.fm-row2 { font-size: 13px; line-height: 16px; gap: 6px; min-height: 28px; padding: 0 14px 8px 38px; margin-top: -6px; white-space: nowrap; }
	.fm-mark { display: flex; width: 16px; height: 16px; flex: none; align-items: center; justify-content: center; }
	.fm-regions { display: flex; flex-wrap: wrap; gap: 4px; margin: 10px 0 0; padding: 0 2px; list-style: none; }
	.fm-region { background: var(--k-ground); border: 1px solid var(--k-line-subtle); border-radius: 4px; padding: 0 6px; }
	.fm-more { position: relative; background: var(--k-ground); border-radius: 4px; padding: 0 6px; cursor: pointer; }
	.fm-more::after { content: ''; position: absolute; inset: -14px -6px; }
	.fm-more:hover { background: var(--k-hover); color: var(--k-fg); }
	.fm-more:focus-visible, .fm-row1:focus-visible, .fm-row2:focus-visible, .fm-head:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }

	/* PHONE: the env line stacks (Stages' list); a gutter rail joins each multi-env cluster to the envs it hosts */
	.fm-list { display: grid; row-gap: 12px; position: relative; }
	.fm-list .fm-cell { padding: 0; }
	.fm-list .fm-row2 { min-height: 44px; margin-top: -10px; padding-top: 0; }
	.fm-rail, .fm-stub { position: relative; pointer-events: none; z-index: 0; }
	.fm-rail { width: 0; border-left: 1.5px solid var(--k-line-strong); }
	.fm-rail-dash { border-left-style: dashed; }
	.fm-stub { align-self: start; margin-top: 21px; height: 0; width: calc(100% - 4px); border-top: 1.5px solid var(--k-line-strong); }
	.fm-stub-tile { margin-top: 22px; }
</style>
