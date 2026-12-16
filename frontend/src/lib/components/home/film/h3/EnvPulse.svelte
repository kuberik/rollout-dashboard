<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENV PULSE (file name kept; HomeH3 imports it). Role: "how much shipped lately, and what is today made of". ONE chart card, no second env pipeline
	 * (SPEC-R2 D2: env tiles with a connector repeated the Spotlight's env strip). REFERENCE: /activity's Deploys chart card: the same Card with the
	 * chart icon, and the product's own `charts/ActivityChart.svelte` fed 14 daily buckets (count, failed, rolledBack; today the last bar), so it
	 * scales with the viewport exactly as /activity's does and draws failures / rollbacks as its own segments. New by design only the line under
	 * the chart (the rollup already says "today"): per env an env Chip (the Up next rows' Chip + envTheme) and its count, with a failed mark when any failed.
	 * No tiles, no connector, no canvas, no per-env bars. The rollup's N and the chart's last bar are ONE number (`deploysToday`).
	 * r4 density (Home at most h2b + 15 items): the per-env "Today" chip line is cut (8 items saying the rollup's number again, split) and the
	 * axis keeps only its two ends ("14d ago" … "Now"); the bars and the avg line carry the shape.
	 */
	import { onMount } from 'svelte';
	import Card from '$lib/components/Card.svelte';
	import ActivityChart from '$lib/components/charts/ActivityChart.svelte';
	import { ChartOutline, ClockOutline } from 'flowbite-svelte-icons';
	import { deploysToday, dayBuckets, hasLead } from './pulse';
	import { median, fmtSpan, TTP_PHRASE } from '$lib/view-models/time-to-prod';
	import type { DeliveryStats } from '$lib/api/delivery-stats';
	import { fetchDeliveryStats } from '$lib/api/delivery-stats';

	let { stats = undefined }: { stats?: DeliveryStats | null } = $props();
	let loaded = $state<DeliveryStats | null | undefined>(undefined);
	onMount(async () => { if (stats === undefined) loaded = await fetchDeliveryStats(14); });
	const S = $derived(stats !== undefined ? stats : loaded);
	const buckets = $derived(S ? dayBuckets(S) : []);
	/* the fleet's merge-to-prod: the median of the days' own medians (the figure the delivery stats already carry per day), so no new read */
	const fleetMedian = $derived(S ? median(S.days.map((d) => d.leadMinutes).filter((v): v is number => typeof v === 'number')) : null);
</script>

<Card icon={ChartOutline} title="Deploys" padded={false} id="env-pulse">
	{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle" data-env-pulse-rollup>{S ? `${deploysToday(S).toLocaleString('en-US')} today` : ''}</span>{/snippet}
	<div class="ep" data-env-pulse data-state={S === undefined ? 'loading' : S ? 'ready' : 'empty'}>
		{#if S}
			<ActivityChart {buckets} plotMax={140} yLabels={false} tickCount={1} ariaLabel="Deploys, one bar per day for the last {buckets.length} days, today last" />
			{#if hasLead(S) && fleetMedian != null}
			<!-- R1-DES-10: one fact per rollup; the fleet's lead time is its own line in the body, the metric's one name (TTP_PHRASE) and its qualifier -->
			<p class="ep-lead t-meta text-fg-subtle" data-env-pulse-lead><ClockOutline class="h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span>{TTP_PHRASE} · 14-day median</span> <b class="ttp-rv">{fmtSpan(fleetMedian * 60_000)}</b></p>
			{/if}
		{:else if S === undefined}
			<div class="ep-sk" aria-hidden="true"></div>
		{:else}
			<p class="ep-empty t-ui-sm text-fg-muted" data-pulse-empty>No history yet</p>
		{/if}
	</div>
</Card>

<style>
	.ep-lead { display: flex; align-items: center; gap: 6px; margin: 0; white-space: nowrap; min-width: 0; }
	.ttp-rv { color: var(--k-fg); font-weight: 600; font-variant-numeric: tabular-nums; }
	.ep { padding: 16px; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
	.ep-sk { height: 156px; /* = the drawn chart (card 237 - header 47 - padding 32): nothing moves when it lands (r5) */ background: var(--k-line-subtle); border-radius: 4px; opacity: 0.5; }
	.ep-empty { display: flex; align-items: center; justify-content: center; margin: 0; min-height: 176px; }
</style>
