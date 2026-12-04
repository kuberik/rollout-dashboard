<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENV PULSE (file name kept; HomeH3 imports it). Role: "how much shipped lately, and what is today made of". ONE chart card, no second env pipeline
	 * (SPEC-R2 D2: env tiles with a connector repeated the Spotlight's env strip). REFERENCE: /activity's Deploys chart card: the same Card with the
	 * chart icon, and the product's own `charts/ActivityChart.svelte` fed 14 daily buckets (count, failed, rolledBack; today the last bar), so it
	 * scales with the viewport exactly as /activity's does and draws failures / rollbacks as its own segments. New by design only the line under
	 * the chart (the rollup already says "today"): per env an env Chip (the Up next rows' Chip + envTheme) and its count, with a failed mark when any failed.
	 * No tiles, no connector, no canvas, no per-env bars. The rollup's N, the chips' sum and the chart's last bar are ONE number (`deploysToday`).
	 */
	import { onMount } from 'svelte';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import ActivityChart from '$lib/components/charts/ActivityChart.svelte';
	import { ChartOutline } from 'flowbite-svelte-icons';
	import { envTheme } from '$lib/components/new/rollout-view';
	import { envToday, deploysToday, dayBuckets } from './pulse';
	import type { DeliveryStats } from '$lib/api/delivery-stats';
	import { fetchDeliveryStats } from '$lib/api/delivery-stats';

	let { stats = undefined }: { stats?: DeliveryStats | null } = $props();
	let loaded = $state<DeliveryStats | null | undefined>(undefined);
	onMount(async () => { if (stats === undefined) loaded = await fetchDeliveryStats(14); });
	const S = $derived(stats !== undefined ? stats : loaded);
	const buckets = $derived(S ? dayBuckets(S) : []);
	const envs = $derived(S ? envToday(S) : []);
</script>

<Card icon={ChartOutline} title="Deploys" padded={false} id="env-pulse">
	{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle" data-env-pulse-rollup>{S ? `${deploysToday(S).toLocaleString('en-US')} today` : ''}</span>{/snippet}
	<div class="ep" data-env-pulse data-state={S === undefined ? 'loading' : S ? 'ready' : 'empty'}>
		{#if S}
			<ActivityChart {buckets} plotMax={140} yLabels={false} ariaLabel="Deploys, one bar per day for the last {buckets.length} days, today last" />
			<div class="ep-line t-ui-sm" data-env-today aria-label="Today by environment">
				<span class="ep-today t-meta">Today</span>
				{#each envs as t (t.env)}
					<span class="ep-env" data-env-tile={t.env}>
						<Chip role="env" theme={envTheme(t.env)} label={t.env} />
						<span class="ep-count tabular-nums" data-env-count>{t.deploys.toLocaleString('en-US')}</span>
						{#if t.failed > 0}<span class="ep-failed" title="{t.failed} failed" aria-label="{t.failed} failed"><StatusMark state="failed" /><span class="tabular-nums text-fg-muted">{t.failed}</span></span>{/if}
					</span>
				{/each}
			</div>
		{:else if S === undefined}
			<div class="ep-sk" aria-hidden="true"></div>
		{:else}
			<p class="ep-empty t-ui-sm text-fg-muted" data-pulse-empty>No history yet</p>
		{/if}
	</div>
</Card>

<style>
	.ep { padding: 16px; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
	.ep-line { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
	.ep-env { display: inline-flex; align-items: center; gap: 8px; }
	.ep-today { color: var(--k-fg-muted); }
	.ep-count { font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); }
	.ep-failed { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; line-height: 16px; font-weight: 500; }
	.ep-sk { height: 176px; background: var(--k-line-subtle); border-radius: 4px; opacity: 0.5; }
	.ep-empty { display: flex; align-items: center; justify-content: center; margin: 0; min-height: 176px; }
</style>
