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
import { filterByLabelParams, valuesFromLabels } from '$lib/labels/labels';
import { appliedKeys } from '$lib/labels/fleet-labels.svelte';
import { fleetModel, type Fleet, type FleetFacts } from './fleet-model';

export const fleetClustersQueryKey = ['fleet-clusters'] as const;
export type FleetFactsBody = { clusters: ({ name: string } & FleetFacts)[] };

/** what the real route may leave out: a cluster states only what it could read (RBAC, no Flux), see `unavailable` */
type RawFacts = { name: string } & Partial<Omit<FleetFacts, 'fluxSuspended'>> & { fluxSuspended?: boolean; unavailable?: string[] };
/** a missing version shows as an en dash, a missing latest means "not behind", a missing region / provider / contact is empty */
export function normalizeFacts(f: RawFacts): { name: string } & FleetFacts {
	const kuberik = f.kuberik ?? '–';
	return {
		name: f.name,
		k8s: f.k8s ?? '–',
		flux: f.flux ?? '–',
		fluxSuspended: f.fluxSuspended ?? false,
		kuberik,
		kuberikLatest: f.kuberikLatest ?? kuberik,
		nodes: f.nodes ?? null,
		region: f.region ?? '',
		provider: f.provider ?? '',
		lastContact: f.lastContact ?? ''
	};
}

/** `GET /api/fleet/clusters` (the real hub route, and the mock under MOCK_FIXTURES=fleet); a 404 is the honest "not served", never an error */
export async function fetchFleetFacts(): Promise<FleetFactsBody | null> {
	try {
		const body = await apiJson<{ clusters: RawFacts[] }>('/api/fleet/clusters');
		return { clusters: (body.clusters ?? []).map(normalizeFacts) };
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
			/* the URL's `label.*` filter scopes the counts (FleetGate `labels` does the same for the page model above) */
			rollouts: filterByLabelParams(d.rollouts?.items ?? [], new URLSearchParams(page.url.search), valuesFromLabels((r) => r.metadata?.labels), new Set(), appliedKeys()),
			environments: d.environments?.items ?? [],
			clusters: d.clusters ?? [],
			clusterErrors: d.clusterErrors,
			facts: facts.data?.clusters ?? null,
			now: new Date()
		});
	});
	return { get fleet() { return fleet; }, get loading() { return list.isLoading; } };
}
