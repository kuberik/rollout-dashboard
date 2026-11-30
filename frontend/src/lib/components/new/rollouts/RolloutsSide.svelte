<svelte:options runes={true} />

<script lang="ts">
	/**
	 * /rollouts ?opt=2 (r5 rollouts lane, 2026-11-30): the FLUID side column. Luka: "either needs to have a sidebar or offer more information on each
	 * rollout on bigger screen". Restored from the rail removed in 2e1e84faf (RolloutsRail), as a fluid fr column with DIFFERENT content from the list:
	 * the list says what is moving now, this says what landed (Recent deploys, the ActivityRail feed /activity prints). Shown from 1800px only (never at
	 * 1440, layout rule 4) and never a fixed track. Deploy cadence stays dropped. Opt-in; ?opt=1 (richer rows) is the default.
	 */
	import { ClockOutline } from 'flowbite-svelte-icons';
	import { createQuery } from '@tanstack/svelte-query';
	import Card from '$lib/components/Card.svelte';
	import ActivityRail from '$lib/components/ActivityRail.svelte';
	import { clusterInfoQueryOptions } from '$lib/api/rollouts';
	import type { Environment, Rollout } from '../../../../types';

	const SHOWN = 8;
	let { rollouts, environments }: { rollouts: Rollout[]; environments: Environment[] } = $props();
	const clusterQuery = createQuery(() => clusterInfoQueryOptions());
	/* the card header's right side: the newest day's real deploy count ("133 today"), so the feed itself carries no day bar */
	let day = $state<{ label: string; n: number } | null>(null);
	const dayWords = $derived(!day ? '' : `${day.n} ${day.label === 'Today' ? 'today' : day.label.toLowerCase()}`);
</script>

<div class="flex min-w-0 flex-col gap-6" data-rollouts-rail>
	<Card icon={ClockOutline} title="Recent deploys" padded={false} class="rail-deploys">
			{#snippet rollup()}{#if dayWords}<span class="t-meta tabular-nums text-fg-subtle" data-rail-today>{dayWords}</span>{/if}{/snippet}
		<div data-rail-deploys>
			<!-- the feed's content is capped (--rail-row-max) so a wide rail keeps each time beside its sentence instead of 1000px away -->
			<div class="rail-feed"><ActivityRail {rollouts} {environments} limit={SHOWN} maxEntries={SHOWN} dayHeaders={false} onday={(d) => (day = d)} localClusterName={clusterQuery.data?.name || ''} /></div>
			<div class="flex border-t border-line-subtle px-4 pb-4 pt-3"><a href="/activity" class="btn btn-secondary btn-sm max-sm:w-full" data-rail-all-activity>All activity</a></div>
		</div>
	</Card>

</div>

<style>
	/* the feed's content is capped so a wide column keeps each time beside its sentence */
	.rail-feed { max-width: 38rem; }
</style>
