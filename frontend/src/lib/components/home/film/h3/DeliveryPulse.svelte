<svelte:options runes={true} />

<script lang="ts">
	/**
	 * DELIVERY PULSE. Role: "are we shipping as usual this fortnight", three 14-day facts at a glance. REFERENCE: Home's Card (47px header, rollup at
	 * the right) with Overview's `dl` label/value pairs. New by design only the row: label 12/500 muted over value 14/500 + its window (t-meta subtle:
	 * "14 days", "14-day median", so no bare value), ActivityChart's bars at 40px (MiniBars) at the right. "Deploys / day" is not here: the Deploys chart
	 * says it. Always one cell per row (~56px, so the card is ~200px at 390 and in Home's 2fr column); only a card wider than 720px lays the three side by
	 * side (container query on the card body, so it also works in a fluid aside). Same footprint while loading and when the API is missing ("No history yet").
	 */
	import { onMount } from 'svelte';
	import Card from '$lib/components/Card.svelte';
	import { ChartOutline } from 'flowbite-svelte-icons';
	import MiniBars from './MiniBars.svelte';
	import SkeletonBar from '$lib/components/skeleton/SkeletonBar.svelte';
	import { pulseCells, pulseFacts, sinceNote } from './pulse';
	import { displayTimeZone } from '$lib/timezone.svelte';
	import type { DeliveryStats } from '$lib/api/delivery-stats';
	import { fetchDeliveryStats } from '$lib/api/delivery-stats';

	/* `days` + `line` (?next=pulse on h3c, Luka 18:27): the last 7 days as three facts, one 44 line each (7-day spark, figure, words), the
	   window said once in the rollup. The deploys fact is the 7-day AVERAGE a day (the Deploys card beside it says today and draws 14 days). */
	let { stats = undefined, days = 14, line = false }: { stats?: DeliveryStats | null; days?: number; line?: boolean } = $props();
	let loaded = $state<DeliveryStats | null | undefined>(undefined);
	onMount(async () => { if (stats === undefined) loaded = await fetchDeliveryStats(days); });
	const S = $derived(stats !== undefined ? stats : loaded);
	const cells = $derived(S ? pulseCells(S, displayTimeZone()) : []);
	const facts = $derived(S ? pulseFacts(S) : []);
	const KEYS = ['failure', 'lead', 'recover'] as const;
</script>

<Card icon={ChartOutline} title="Delivery pulse" padded={false} id="delivery-pulse">
	{#snippet rollup()}{#if line}<span class="t-meta tabular-nums text-fg-subtle">{(S && sinceNote(S, displayTimeZone())?.replace(/^s/, 'S')) || `Last ${days} days`}</span>{/if}{/snippet}
	{#if line}
		<!-- one fact per 44 line: a 7-day spark, the figure (14/600) and its words (13 muted), left-aligned like the Fleet's counts: no label column -->
		<ul class="dl m-0 list-none p-0" data-delivery-pulse data-pulse-line data-state={S === undefined ? 'loading' : S ? 'ready' : 'empty'}>
			{#if S}
				{#each facts as f (f.key)}
					<li class="dl-row" data-pulse-fact={f.key} title={f.aria}>
						<span class="dl-bars"><MiniBars values={f.series.values} height={16} label={f.aria} /></span>
						<span class="dl-n tabular-nums">{f.value}</span><span class="dl-w">{f.word}</span>
					</li>
				{/each}
			{:else}
				{#each [0, 1, 2] as i (i)}<li class="dl-row" aria-hidden="true"><span class="dl-bars"></span><SkeletonBar width="w-40" height="h-3" /></li>{/each}
			{/if}
		</ul>
		{#if S === null}<p class="dp-empty t-ui-sm text-fg-muted" data-pulse-empty>No history yet</p>{/if}
	{:else}
	<div class="dp" data-delivery-pulse data-state={S === undefined ? 'loading' : S ? 'ready' : 'empty'}>
		{#if S}
			{#each cells as c (c.key)}
				<div class="dp-cell" data-pulse-cell={c.key}>
					<div class="dp-text">
						<div class="dp-label">{c.label}</div>
						<div class="dp-value tabular-nums">{c.value}<span class="dp-window t-meta">{c.window}</span></div>
					</div>
					<MiniBars values={c.series.values} height={36} label={c.aria} />
				</div>
			{/each}
		{:else}
			{#each KEYS as k (k)}
				<div class="dp-cell" aria-hidden={S === undefined ? 'true' : undefined}>
					<div class="dp-text">
						<div class="dp-label dp-sk" style="width: 60%">&nbsp;</div>
						<div class="dp-value dp-sk" style="width: 40%">&nbsp;</div>
					</div>
					<div class="dp-bars-sk" style="height: 36px"></div>
				</div>
			{/each}
			{#if S === null}<p class="dp-empty t-ui-sm text-fg-muted" data-pulse-empty>No history yet</p>{/if}
		{/if}
	</div>
	{/if}
</Card>

<style>
	.dl { position: relative; }
	.dl-row { display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 16px; border-top: 1px solid var(--k-line-subtle); white-space: nowrap; }
	.dl-row:first-child { border-top: 0; }
	.dl-bars { flex: none; display: flex; align-items: center; width: 40px; height: 16px; margin-right: 4px; }
	.dl-bars > :global(*) { flex: 1 1 auto; min-width: 0; }
	.dl-n { font-size: 14px; font-weight: 600; line-height: 20px; color: var(--k-fg); }
	.dl-w { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	.dp { container-type: inline-size; position: relative; display: flex; flex-direction: column; padding: 4px 16px; }
	.dp-cell { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; gap: 16px; min-width: 0; padding: 6px 0; }
	.dp-cell + .dp-cell { border-top: 1px solid var(--k-line-subtle); }
	@container (min-width: 720px) {
		.dp { flex-direction: row; gap: 24px; padding: 16px; }
		.dp-cell { flex: 1 1 0; grid-template-columns: minmax(0, 1fr); align-items: stretch; gap: 8px; padding: 0; }
		.dp-cell + .dp-cell { border-top: 0; }
	}
	.dp-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
	.dp-label { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.dp-value { font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); white-space: nowrap; }
	.dp-window { margin-left: 8px; font-weight: 400; color: var(--k-fg-subtle); }
	.dp-sk { background: var(--k-line-subtle); border-radius: 4px; color: transparent; }
	.dp-bars-sk { background: var(--k-line-subtle); border-radius: 4px; opacity: 0.5; }
	.dp-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; margin: 0; background: color-mix(in oklab, var(--k-surface) 70%, transparent); }
</style>
