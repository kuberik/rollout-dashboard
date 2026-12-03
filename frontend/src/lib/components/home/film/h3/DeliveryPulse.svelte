<svelte:options runes={true} />

<script lang="ts">
	/**
	 * DELIVERY PULSE. Role: "are we shipping as usual this fortnight", four 14-day facts at a glance. REFERENCE: Home's Card (47px header, rollup at
	 * the right) with Overview's `dl` label/value pairs. New by design only the cell: label 12/500 muted, value 14/500, ActivityChart's bars at 32px
	 * (MiniBars). One row when the card is wide, 2x2 when it is narrow (container query on the card body, so it also works in a fluid aside).
	 * Same footprint while loading and when the API is missing ("No history yet").
	 */
	import { onMount } from 'svelte';
	import Card from '$lib/components/Card.svelte';
	import { ChartOutline } from 'flowbite-svelte-icons';
	import MiniBars from './MiniBars.svelte';
	import { pulseCells } from './pulse';
	import type { DeliveryStats } from '$lib/api/delivery-stats';
	import { fetchDeliveryStats } from '$lib/api/delivery-stats';

	let { stats = undefined }: { stats?: DeliveryStats | null } = $props();
	let loaded = $state<DeliveryStats | null | undefined>(undefined);
	onMount(async () => { if (stats === undefined) loaded = await fetchDeliveryStats(14); });
	const S = $derived(stats !== undefined ? stats : loaded);
	const cells = $derived(S ? pulseCells(S) : []);
	const KEYS = ['deploys', 'failure', 'lead', 'recover'] as const;
</script>

<Card icon={ChartOutline} title="Delivery pulse" id="delivery-pulse">
	{#snippet rollup()}<span class="t-meta text-fg-subtle">last 14 days</span>{/snippet}
	<div class="dp" data-delivery-pulse data-state={S === undefined ? 'loading' : S ? 'ready' : 'empty'}>
		{#if S}
			{#each cells as c (c.key)}
				<div class="dp-cell" data-pulse-cell={c.key}>
					<div class="dp-label">{c.label}</div>
					<div class="dp-value tabular-nums">{c.value}</div>
					<MiniBars values={c.series.values} height={32} label={c.aria} />
				</div>
			{/each}
		{:else}
			{#each KEYS as k (k)}
				<div class="dp-cell" aria-hidden={S === undefined ? 'true' : undefined}>
					<div class="dp-label dp-sk" style="width: 60%">&nbsp;</div>
					<div class="dp-value dp-sk" style="width: 40%">&nbsp;</div>
					<div class="dp-bars-sk" style="height: 32px"></div>
				</div>
			{/each}
			{#if S === null}<p class="dp-empty t-ui-sm text-fg-muted" data-pulse-empty>No history yet</p>{/if}
		{/if}
	</div>
</Card>

<style>
	.dp { container-type: inline-size; position: relative; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px 24px; padding: 16px; }
	@container (min-width: 720px) { .dp { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
	.dp-cell { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
	.dp-label { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.dp-value { font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); margin-bottom: 4px; }
	.dp-sk { background: var(--k-line-subtle); border-radius: 4px; color: transparent; }
	.dp-bars-sk { background: var(--k-line-subtle); border-radius: 4px; opacity: 0.5; }
	.dp-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; margin: 0; background: color-mix(in oklab, var(--k-surface) 70%, transparent); }
</style>
