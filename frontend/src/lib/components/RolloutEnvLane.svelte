<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE ROLLOUT'S ENV PILL ROW, ONE COMPONENT FOR EVERY ROLLOUT TAB (Luka 2026-12-06: "the film shows the dev/staging/prod row on
	 * every rollout tab"). ROLE: the app's promotion lane (dev | staging | prod, each box with its WaveMark dots, this rollout
	 * outlined) plus the "All environments" link, drawn under the title line on Overview, History, Gates and Logs in the same place.
	 *
	 * WHY A COMPONENT: the Overview owned this block inline and the other tabs had none. This is that block moved, not a copy: the
	 * Overview passes the lane it already builds (`lane`); every other tab lets the component build the same lane from the fleet list
	 * (same `buildRolloutCards` + contract join + schedules + canary pause), so the pills read the same on every tab.
	 * Reference region: the Overview's lane row (PromotionLane `film`, `sites`, `reserve`).
	 */
	import { createQuery, createQueries } from '@tanstack/svelte-query';
	import { ChevronRightOutline } from 'flowbite-svelte-icons';
	import PromotionLane from '$lib/components/PromotionLane.svelte';
	import FleetGate from '$lib/components/new/FleetGate.svelte';
	import { canApproveAt, failureRecovered, failureSinceAt, rolledBackAt } from '$lib/components/new/data';
	import { pauseLane } from '$lib/components/new/apps-lane';
	import { buildLanes, type Lane } from '$lib/view-models/promotion-lanes';
	import { buildRolloutCards } from '$lib/rollout-cards';
	import { buildGateContext, withSchedules } from '$lib/view-models/blocking-story';
	import { buildRolloutGraph, contractHoldsForRollout } from '$lib/view-models/dependency-graph';
	import { compareEnvironmentNames } from '$lib/env-order';
	import { stepPausedOf, kruiseRolloutsForRollout } from '$lib/pipeline';
	import { rolloutPath } from '$lib/source-dashboard';
	import { href } from '$lib/paths';
	import { now } from '$lib/stores/time';
	import { pollWhenHealthy } from '$lib/api/errors';
	import { fetchRolloutSchedules, scheduleWindowQueryKey } from '$lib/api/schedules';
	import {
		rolloutQueryOptions,
		rolloutsListQueryOptions,
		rolloutPermissionsQueryOptions
	} from '$lib/api/rollouts';
	import type { Rollout, Environment, RolloutDependency, Kustomization, KruiseRollout } from '../../types';

	let {
		cluster,
		namespace,
		name,
		lane: laneIn
	}: {
		cluster: string;
		namespace: string;
		name: string;
		/** the Overview hands the lane it already built; omitted, this component builds it */
		lane?: Lane | null;
	} = $props();

	const own = $derived(laneIn === undefined);
	const rolloutQuery = createQuery(() => ({
		...rolloutQueryOptions({ namespace, name, cluster }),
		enabled: laneIn === undefined
	}));
	const listQuery = createQuery(() => ({
		...rolloutsListQueryOptions({ options: { refetchInterval: pollWhenHealthy(15000, 300_000) } }),
		enabled: laneIn === undefined
	}));
	const schedulesQuery = createQuery(() => ({
		queryKey: scheduleWindowQueryKey(namespace, name, cluster),
		queryFn: () => fetchRolloutSchedules(namespace, name, cluster),
		staleTime: 30_000,
		enabled: laneIn === undefined && !rolloutQuery.isError
	}));

	const builtLane = $derived.by((): Lane | null => {
		if (!own) return null;
		const data = listQuery.data;
		const rollout = rolloutQuery.data?.rollout as Rollout | undefined;
		const me = rollout?.metadata?.name ?? name;
		if (!data) return null;
		const environment = rolloutQuery.data?.environment as Environment | undefined;
		const envItems = [...((data.environments?.items ?? []) as Environment[])];
		if (environment) envItems.push(environment);
		const base = buildGateContext({
			environments: data.environments || environment ? { items: envItems } : null,
			rolloutDependencies: data.rolloutDependencies ?? null,
			rollouts: rollout ? [rollout] : null,
			rolloutGates: rolloutQuery.data?.rolloutGates ?? null
		});
		const gateContext = schedulesQuery.isSuccess ? withSchedules(base, namespace, schedulesQuery.data) : base;
		const envOrder = [
			...new Set(
				((data.environments?.items ?? []) as Environment[])
					.map((e) => e.spec?.environment)
					.filter(Boolean) as string[]
			)
		].sort(compareEnvironmentNames);
		const network = buildRolloutGraph({
			rollouts: (data.rollouts?.items ?? []) as Rollout[],
			environments: (data.environments?.items ?? []) as Environment[],
			dependencies: (data.rolloutDependencies?.items ?? []) as RolloutDependency[],
			envOrder,
			gates: gateContext
		});
		const mine = ((data.rollouts?.items ?? []) as Rollout[]).filter((r) => r.metadata?.name === me);
		const cards = buildRolloutCards(mine, (data.environments?.items ?? []) as Environment[], $now, gateContext, (r) =>
			contractHoldsForRollout(network, r)
		);
		const lane = buildLanes(cards)[0] ?? null;
		const ks = (data.kustomizations?.items ?? []) as Kustomization[];
		const krs = (data.kruiseRollouts?.items ?? []) as KruiseRollout[];
		return lane && krs.length
			? pauseLane(lane, (n) => !!n.card.rollout && stepPausedOf(n.card.rollout, kruiseRolloutsForRollout(n.card.rollout, ks, krs), data.rolloutTests?.items ?? null))
			: lane;
	});
	const lane = $derived(own ? builtLane : laneIn);

	/* the viewer's ring on the strip is only drawn where the viewer may approve: the per-rollout permission the Approve button uses (`permissions.approve === false` = no ring); unknown while loading keeps the ring */
	const laneNodes = $derived(lane ? [...lane.stages, ...lane.prod] : []);
	const laneNodePerms = createQueries(() => ({
		queries: laneNodes.map((n) => rolloutPermissionsQueryOptions({ namespace: n.card.ns, name: n.card.name, cluster: n.card.sourceCluster || cluster })),
		// See ChangeVersionModal `pickerTitleQueries`: svelte-query 6.0.12 throws when a top-level result array shrinks by 2+.
		combine: (results) => ({ items: results.map((r) => ({ data: r.data })) })
	}));
	const laneCannotApprove = (n: { card: { ns: string; name: string } }): boolean => {
		const i = laneNodes.findIndex((x) => x.card.ns === n.card.ns && x.card.name === n.card.name && x.env === (n as { env?: string }).env);
		return i >= 0 && laneNodePerms.items[i]?.data?.permissions?.approve === false;
	};
</script>

{#if lane}
	<!-- Below sm the lane takes the full row and "All environments" drops to its own line (a 390px strip clipped "staging 1 beh…"). -->
	<div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 pb-1 sm:gap-x-4 sm:gap-y-2" data-ph-lane-row>
		<div class="min-w-0 basis-full sm:flex-1 sm:basis-0">
			<!-- the viewer's ring on a place whose approval they can give: the ONE predicate (data.ts canApproveAt), the fleet source installed by the bare gate -->
			<FleetGate bare>
				{#snippet children(ready)}
					<PromotionLane
						{lane}
						hrefFor={(n) => rolloutPath(n.card.sourceCluster || cluster, n.card.ns, n.card.name)}
						youCan={(n) => ready && !laneCannotApprove(n) && canApproveAt(rolloutPath(n.card.sourceCluster || cluster, n.card.ns, n.card.name))}
						current={{ ns: namespace, name }}
						youAreHere
						quietNoReleases
						sites
						reserve
						film
						recovered={(n) => failureRecovered(rolloutPath(n.card.sourceCluster || cluster, n.card.ns, n.card.name))}
						failedSince={(n) => failureSinceAt(rolloutPath(n.card.sourceCluster || cluster, n.card.ns, n.card.name))}
						rolledBack={(n) => rolledBackAt(rolloutPath(n.card.sourceCluster || cluster, n.card.ns, n.card.name))}
					/>
				{/snippet}
			</FleetGate>
		</div>
		<a href={href(`/apps/${name}`)} class="nav-link t-ui-sm !py-0 max-sm:-my-2 max-sm:min-h-11 max-sm:items-center"
			>All environments<ChevronRightOutline class="h-3 w-3" /></a
		>
	</div>
{/if}
