/**
 * `MOCK_FIXTURES=fleet`: the PROPOSED `GET /api/fleet/clusters` (mock only; the real hub has no such route yet).
 * Role: the facts that belong to the machine, not to an app (Kubernetes, Flux and controller versions, Flux suspended, nodes, region,
 * provider, last contact). The Fleet page reads them through fleet-model.ts and omits those slots when the route 404s.
 * One estate with one problem each: staging's Flux is suspended, prod's controller is one release behind. Connectivity is NOT here:
 * it stays with the existing MOCK_PARTIAL harness (clusterErrors).
 */
import { mockClusters } from './mock-data';

export type FleetClusterFacts = {
	name: string;
	k8s: string;
	flux: string;
	fluxSuspended: boolean;
	kuberik: string;
	kuberikLatest: string;
	nodes: number;
	region: string;
	provider: string;
	lastContact: string;
};

let on = false;
/** `install(false)` takes the route out again */
export function install(v = true): void {
	on = v;
}
export const fleetClustersOn = (): boolean => on;

const FACTS: Record<string, Omit<FleetClusterFacts, 'name' | 'lastContact'> & { secondsAgo: number }> = {
	dev: { k8s: 'v1.31.4', flux: 'v2.4.0', fluxSuspended: false, kuberik: '0.10.0', kuberikLatest: '0.10.0', nodes: 3, region: 'eu-west-1', provider: 'kind', secondsAgo: 3 },
	staging: { k8s: 'v1.31.4', flux: 'v2.4.0', fluxSuspended: true, kuberik: '0.10.0', kuberikLatest: '0.10.0', nodes: 3, region: 'eu-west-1', provider: 'EKS', secondsAgo: 5 },
	prod: { k8s: 'v1.30.8', flux: 'v2.4.0', fluxSuspended: false, kuberik: '0.9.2', kuberikLatest: '0.10.0', nodes: 12, region: 'us-east-1', provider: 'EKS', secondsAgo: 4 }
};
const FALLBACK = FACTS.dev;

/** `nowMs` is the mock clock's instant (state.ts peekDemoClock), so "last contact" reads a few seconds ago on the demo clock */
export function fleetClustersBody(nowMs: number): { clusters: FleetClusterFacts[] } {
	return {
		clusters: mockClusters.map((c) => {
			const { secondsAgo, ...f } = FACTS[c.name] ?? FALLBACK;
			return { name: c.name, ...f, lastContact: new Date(nowMs - secondsAgo * 1000).toISOString() };
		})
	};
}
