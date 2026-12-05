/**
 * FLEET SOURCE: the live inputs of fleet-model.ts. Call inside a component (it creates queries).
 * Reads the rollouts list query with the SAME key and options as FleetGate / every list page (no new request), derives the /rollouts page
 * model the way Rollouts.svelte does (`rolloutsList(scenarioOf(url))`, reading the live source FleetGate installed), and adds ONE query for
 * the PROPOSED mock-only `GET /api/fleet/clusters`, which treats 404 as null (no facts: the slots are omitted).
 */
import { createQuery } from '@tanstack/svelte-query';
import { page } from '$app/state';
import { rolloutsListQueryOptions } from '$lib/api/rollouts';
import { apiJson, ApiError, pollWhenHealthy, staleTimeWhenHealthy } from '$lib/api/errors';
import { rolloutsList } from '../rollouts-page';
import { scenarioOf } from '../scenario';
import { fleetModel, type Fleet, type FleetFacts } from './fleet-model';

export const fleetClustersQueryKey = ['fleet-clusters'] as const;
export type FleetFactsBody = { clusters: ({ name: string } & FleetFacts)[] };

/** `GET /api/fleet/clusters` (PROPOSED, mock only); a 404 is the honest "not served", never an error */
export async function fetchFleetFacts(): Promise<FleetFactsBody | null> {
	try {
		return await apiJson<FleetFactsBody>('/api/fleet/clusters');
	} catch (e) {
		if (e instanceof ApiError && e.status === 404) return null;
		throw e;
	}
}

export function createFleet() {
	const list = createQuery(() =>
		rolloutsListQueryOptions({ options: { staleTime: staleTimeWhenHealthy(10000, 30000), refetchInterval: pollWhenHealthy(10000, 60000) } })
	);
	const facts = createQuery(() => ({ queryKey: fleetClustersQueryKey, queryFn: fetchFleetFacts, staleTime: 30_000, retry: false as const }));
	const fleet = $derived.by<Fleet | null>(() => {
		const d = list.data;
		if (!d) return null;
		return fleetModel({
			page: rolloutsList(scenarioOf(page.url)),
			rollouts: d.rollouts?.items ?? [],
			environments: d.environments?.items ?? [],
			clusters: d.clusters ?? [],
			clusterErrors: d.clusterErrors,
			facts: facts.data?.clusters ?? null,
			now: new Date()
		});
	});
	return { get fleet() { return fleet; }, get loading() { return list.isLoading; } };
}
