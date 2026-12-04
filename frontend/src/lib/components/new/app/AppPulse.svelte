<script lang="ts">
	/**
	 * r2 apps fix 4 — "How it's going" of /apps/<name> IS the History tab's Summary card (HistorySummaryCard, reused, not copied): a rollup
	 * ("last 7 days") plus the stat figures (Failed in its own ink while a place's newest deploy is the failure, Rolled back, Median to healthy)
	 * and the Last failure fact. It replaces the flat seven-bar chart, which drew the deploy count the Activity card's header already prints.
	 * With fewer than two days holding a deploy a bar row or a figure grid says nothing, so the card collapses to its short list of facts (compact).
	 * Figures: app-model weekSummary over the app's place histories; rolled back = history-marks' deployActs, the tab's own definition.
	 */
	import HistorySummaryCard from '$lib/components/HistorySummaryCard.svelte';
	import Card from '$lib/components/Card.svelte';
	import { ChartLineUpOutline } from 'flowbite-svelte-icons';
	import { now } from '$lib/stores/time';
	import { deployActs } from '$lib/history-marks';
	import { formatTimeAgoCompact } from '$lib/utils';
	import { weekSummary, summaryEmpty } from './app-model';
	import type { Rollout } from '../../../../types';
	let { days, rollouts, recoveredOf = undefined, sinceOf = undefined, film = false, inset = false }: { /** ?opt=film AD r4 N1: Holding stands above, so the labels start on Holding's text edge (16 card pad + 16 mark + 12 gap = 44px): the side column shares one left edge */ inset?: boolean; /** ?opt=film: the short list of facts, never the 3-up figure grid (FILM-BAR §8: no KPI strips) */ film?: boolean; deploys?: number; days: number; rollouts: Rollout[]; /** the place's live failure age (data.ts failureSinceAt), the one its ledger row prints: Last failure reads the same instant */ sinceOf?: (r: Rollout) => string | null; /** the place's current failure has every check OK again: its count reads neutral, not failing */ recoveredOf?: (r: Rollout) => boolean } = $props();

	const sum = $derived(weekSummary(rollouts.map((r) => ({ history: (r.status?.history ?? []) as never, rolledBack: deployActs(r).map((a) => a?.kind === 'rollback'), recovered: !!recoveredOf?.(r), failureSince: sinceOf?.(r) ?? null })), days, $now.getTime()));
	const lastFailureAgo = $derived(sum.lastFailureMs === null ? null : `${formatTimeAgoCompact(new Date(sum.lastFailureMs).toISOString(), $now)} ago`);
</script>

{#if film}
<!-- app-page-film (AD r4, text budget): three counts; "Last failure" left (a live failure is the banner's, the History tab dates the rest).
     (AD r1): the app's record as counts in the card's own 40px one-line rows, ALWAYS shown (a calm week reads 0 and None, so the
     side column keeps the same cards whatever the data); counts, never a per-deploy list (FILM-BAR §5c), neutral ink (§5a), no figure grid (§8) -->
<Card icon={ChartLineUpOutline} title="Last {days} days" padded={false}>
	{#snippet rollup()}{/snippet}
	<dl class="divide-y divide-line-subtle" data-app-record>
		{#each [['Deploys', String(sum.deploys)], ['Failed', String(sum.failed)], ['Rolled back', String(sum.rolledBack)]] as [k, v] (k)}
			<div class="rec-row flex h-12 items-center gap-3 {inset ? 'pl-11 pr-4' : 'px-4'}"><dt class="t-ui-sm text-fg-muted">{k}</dt><dd class="t-ui-sm tabular-nums text-fg">{v}</dd></div>
		{/each}
	</dl>
</Card>
{:else}
<!-- overview-film (builds lane, round 2): no failure, no rollback, no median in range = nothing to summarise, so no card -->
{#if !summaryEmpty(sum)}
<HistorySummaryCard
	rangeLabel="last {days} days"
	failed={sum.failed}
	failedOpen={sum.openFailure}
	rolledBack={sum.rolledBack}
	medianHealthyMs={sum.medianHealthyMs}
	{lastFailureAgo}
	kept={null}
	compact={sum.daysWithData < 2}
/>
{/if}
{/if}

<style>
	/* app-page-film AD r2: a label and its value stay together at every width (the side column is 2fr: ~900px at 2560); the label track is the
	   widest label's, so the values line up in one column right of it */
	.rec-row { display: grid; grid-template-columns: 96px max-content; }
</style>
