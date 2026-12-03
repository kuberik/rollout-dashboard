<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENV PULSE. Role: "how much went out today, per environment". REFERENCE: the Progress canvas (`.canvas-dots`, Stages' place tile: 1px line,
	 * radius 8, surface fill, 1.5px --k-line-strong connector). New by design only the tile's content (env chip, count, failed mark, MiniBars 24).
	 * 2-5 tiles always fill the width; below 560px of card they stack and the connector runs down between them.
	 */
	import { onMount } from 'svelte';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { ServerOutline } from 'flowbite-svelte-icons';
	import { envTheme } from '$lib/components/new/rollout-view';
	import MiniBars from './MiniBars.svelte';
	import { envToday, deploysToday } from './pulse';
	import type { DeliveryStats } from '$lib/api/delivery-stats';
	import { fetchDeliveryStats } from '$lib/api/delivery-stats';

	let { stats = undefined }: { stats?: DeliveryStats | null } = $props();
	let loaded = $state<DeliveryStats | null | undefined>(undefined);
	onMount(async () => { if (stats === undefined) loaded = await fetchDeliveryStats(14); });
	const S = $derived(stats !== undefined ? stats : loaded);
	const tiles = $derived(S ? envToday(S) : []);
	const N = 3;
</script>

<Card icon={ServerOutline} title="Today by environment" padded={false} id="env-pulse">
	{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle">{S ? `${deploysToday(S).toLocaleString('en-US')} deploys today` : ''}</span>{/snippet}
	<div class="ep canvas-dots" data-env-pulse data-state={S === undefined ? 'loading' : S ? 'ready' : 'empty'}>
		{#if S}
			{#each tiles as t (t.env)}
				<div class="ep-tile" data-env-tile={t.env}>
					<Chip role="env" theme={envTheme(t.env)} label={t.env} wide />
					<div class="ep-count tabular-nums">{t.deploys.toLocaleString('en-US')} deploys</div>
					<div class="ep-failed">{#if t.failed > 0}<StatusMark state="failed" /><span class="tabular-nums">{t.failed} failed</span>{/if}</div>
					<MiniBars values={t.series.values} height={24} label="{t.env}: deploys, last {t.series.values.length} days" />
				</div>
			{/each}
		{:else}
			{#each Array(N) as _, i (i)}
				<div class="ep-tile" aria-hidden="true">
					<div class="ep-sk" style="width: 48px; height: 20px"></div>
					<div class="ep-sk" style="width: 70%; height: 20px"></div>
					<div class="ep-failed"></div>
					<div class="ep-sk" style="height: 24px; opacity: .5"></div>
				</div>
			{/each}
			{#if S === null}<p class="ep-empty t-ui-sm text-fg-muted" data-pulse-empty>No history yet</p>{/if}
		{/if}
	</div>
</Card>

<style>
	.ep { container-type: inline-size; position: relative; display: flex; flex-direction: column; gap: 24px; padding: 24px 16px; border-bottom-left-radius: 7px; border-bottom-right-radius: 7px; }
	.ep-tile { position: relative; flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 12px 16px; border: 1px solid var(--k-line); border-radius: 8px; background: var(--k-surface); }
	.ep-tile:not(:first-child)::before { content: ''; position: absolute; background: var(--k-line-strong); left: 50%; top: -25px; width: 1.5px; height: 24px; transform: translateX(-0.75px); }
	.ep-count { font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); margin-top: 4px; }
	.ep-failed { display: flex; align-items: center; gap: 6px; min-height: 16px; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); margin-bottom: 4px; }
	.ep-sk { background: var(--k-line-subtle); border-radius: 4px; }
	.ep-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; margin: 0; background: color-mix(in oklab, var(--k-ground) 70%, transparent); }
	.ep-tile :global(.mb) { margin-top: 4px; }
	@container (min-width: 560px) {
		.ep { flex-direction: row; padding: 24px; }
		.ep-tile:not(:first-child)::before { left: -25px; top: 24px; width: 24px; height: 1.5px; transform: none; }
	}
</style>
