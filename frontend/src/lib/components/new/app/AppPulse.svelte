<script lang="ts">
	/**
	 * r2 apps fix 4 — "How it's going" of /apps/<name> IS the History tab's Summary card (HistorySummaryCard, reused, not copied): a rollup
	 * ("last 7 days") plus the stat figures (Failed in its own ink while a place's newest deploy is the failure, Rolled back, Median to healthy)
	 * and the Last failure fact. It replaces the flat seven-bar chart, which drew the deploy count the Activity card's header already prints.
	 * With fewer than two days holding a deploy a bar row or a figure grid says nothing, so the card collapses to its short list of facts (compact).
	 * Figures: app-model weekSummary over the app's place histories; rolled back = history-marks' deployActs, the tab's own definition.
	 */
	import HistorySummaryCard from '$lib/components/HistorySummaryCard.svelte';
	import { now } from '$lib/stores/time';
	import { deployActs } from '$lib/history-marks';
	import { formatTimeAgoCompact } from '$lib/utils';
	import { weekSummary, summaryEmpty, weekDays, weekWindows } from './app-model';
	import AppWeekFine from './AppWeekFine.svelte';
	import type { Rollout } from '../../../../types';
	let { days, rollouts, recoveredOf = undefined, sinceOf = undefined, film = false }: { /** ?opt=film: the short list of facts, never the 3-up figure grid (FILM-BAR §8: no KPI strips) */ film?: boolean; deploys?: number; days: number; rollouts: Rollout[]; /** the place's live failure age (data.ts failureSinceAt), the one its ledger row prints: Last failure reads the same instant */ sinceOf?: (r: Rollout) => string | null; /** the place's current failure has every check OK again: its count reads neutral, not failing */ recoveredOf?: (r: Rollout) => boolean } = $props();

	const sum = $derived(weekSummary(rollouts.map((r) => ({ history: (r.status?.history ?? []) as never, rolledBack: deployActs(r).map((a) => a?.kind === 'rollback'), recovered: !!recoveredOf?.(r), failureSince: sinceOf?.(r) ?? null })), days, $now.getTime()));
	/* Luka 2026-12-05 21:08 picked bars2: under ?opt=film "Last 7 days" IS the 6-hour bar chart (AppWeekFine). It replaced the label/value
	   rows (Luka: no tables) and the r1 bars / strip / spark takes; spark2 stays in AppWeekFine, switched off (SPARK2_ON). The chart's
	   one sentence carries the rows' facts: deploys, failed, rolled back, median time to healthy. */
	const weekInput = $derived(rollouts.map((r) => ({ history: (r.status?.history ?? []) as never, rolledBack: deployActs(r).map((a) => a?.kind === 'rollback') })));
	const week = $derived(weekDays(weekInput, $now.getTime()));
	const windows = $derived(film ? weekWindows(weekInput, $now.getTime(), 6) : []);
	const lastFailureAgo = $derived(sum.lastFailureMs === null ? null : `${formatTimeAgoCompact(new Date(sum.lastFailureMs).toISOString(), $now)} ago`);
</script>

{#if film}
<AppWeekFine variant="bars2" {windows} {week} />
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
