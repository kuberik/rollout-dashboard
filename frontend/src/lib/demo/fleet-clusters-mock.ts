/**
 * `MOCK_FIXTURES=fleet`: the Fleet page's estate (mock only) and the PROPOSED `GET /api/fleet/clusters`.
 *
 * THE ESTATE. The base mock has three clusters named after the envs (dev/staging/prod). A topology of three nodes is thin, and cluster
 * names equal to env names make every "name once" check ambiguous. With `fleet` on, every item is re-stamped from its NAMESPACE
 * (mock-data.ts `setFixtureClusterOverride`), so `/rollouts?cluster=`, the detail links and the Fleet page agree by construction:
 *   hub-eu          the hub (management cluster, runs the dashboard, no workloads)
 *   dev-euw1/-use1  dev, split by a stable hash of the app
 *   ci-euw1         test
 *   stage-euw1/-use1 staging, split by the same hash
 *   core-euw1       prod places with no region (`<app>-prod`, `<app>-prod-default`)
 *   edge-<region>   one prod spoke per AWS-style region in the namespace (`<app>-prod-us-east-1` -> edge-use1)
 * With `stress-fleet` also on (about 1,100 places), the big regions and the dev/staging pools shard further, to about 50 clusters.
 *
 * THE FACTS (`GET /api/fleet/clusters`, PROPOSED; the real hub has no such route): Kubernetes, Flux and controller versions, Flux
 * suspended, nodes, region, provider, last contact. One infra problem of each kind in the demo: stage-use1's Flux is suspended, edge-aps1
 * runs controller 0.9.2 against 0.10.0. Connectivity stays with the MOCK_PARTIAL harness (clusterErrors).
 */
import { mockClusters, setFixtureClusterOverride } from './mock-data';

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
let stress = false;
export const HUB = 'hub-eu';
const BASE_CLUSTERS = mockClusters.map((c) => ({ ...c }));

/** `install(false)` takes the route and the estate out again; `withStress` shards the estate for the stress fixture (about 50 clusters) */
export function install(v = true, withStress = false): void {
	on = v;
	stress = v && withStress;
	setFixtureClusterOverride(v ? fleetClusterOf : null);
	const list = v ? fleetClusterNames().map((name) => ({ name, url: `https://${name}.k8s.example.com` })) : BASE_CLUSTERS;
	mockClusters.splice(0, mockClusters.length, ...list);
}
export const fleetClustersOn = (): boolean => on;

/* a stable small hash of the app part of a namespace, so an app's dev and staging places shard the same way on every request */
function hash(s: string): number {
	let h = 7;
	for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
	return h;
}
const CARD: Record<string, string> = { north: 'n', south: 's', east: 'e', west: 'w', central: 'c', northeast: 'ne', southeast: 'se', northwest: 'nw', southwest: 'sw' };
/** `us-east-1` -> `use1`, `ap-southeast-2` -> `apse2`, `eu-central` -> `euc1` */
export function regionShort(region: string): string {
	const [geo, dir, n] = region.split('-');
	return `${geo}${CARD[dir ?? ''] ?? ''}${n ?? '1'}`;
}
/** the full region back from a cluster name (`edge-use1-03` -> `us-east-1`); hub/dev/ci/stage/core read their own suffix */
const SHORT_TO_REGION: Record<string, string> = {};
function remember(region: string): string {
	const full = /-\d$/.test(region) ? region : `${region}-1`;
	SHORT_TO_REGION[regionShort(full)] = full;
	return regionShort(full);
}
['eu-west-1', 'eu-central-1', 'eu-north-1', 'af-south-1', 'us-east-1', 'us-east-2', 'us-west-1', 'us-west-2', 'sa-east-1', 'ap-south-1', 'ap-southeast-1', 'ap-southeast-2', 'ap-northeast-1', 'eu-west-2'].forEach(remember);

/* stress shards: the three big regions (about 200 places each) and the dev/staging pools */
const BIG = new Set(['euw1', 'use1', 'aps1']);
const SHARDS_BIG = 10;
const pad = (n: number) => String(n + 1).padStart(2, '0');
const appOf = (ns: string) => ns.replace(/-(dev|test|staging|prod)(-.*)?$/, '');

/** THE RULE: namespace -> cluster (see the file doc) */
export function fleetClusterOf(ns: string): string {
	const m = ns.match(/-prod(?:-(.+))?$/) ?? (ns.includes('prod') ? ['', undefined] : null);
	const h = hash(appOf(ns));
	if (m) {
		const region = m[1];
		if (!region || region === 'default') return 'core-euw1';
		const short = remember(region);
		return stress && BIG.has(short) ? `edge-${short}-${pad(h % SHARDS_BIG)}` : `edge-${short}`;
	}
	if (/-test$|^test-|-test-/.test(ns)) return 'ci-euw1';
	if (/staging/.test(ns)) return stress ? `stage-${['euw1', 'use1', 'aps1'][h % 3]}` : `stage-${h % 2 ? 'use1' : 'euw1'}`;
	return stress ? `dev-${['euw1', 'use1'][h % 2]}-${'ab'[(h >> 3) % 2]}` : `dev-${h % 2 ? 'use1' : 'euw1'}`;
}

/** every cluster in the estate, the hub first (the list's first entry IS the hub, fleet-model.ts) */
function fleetClusterNames(): string[] {
	if (!stress) return [HUB, 'dev-euw1', 'dev-use1', 'ci-euw1', 'stage-euw1', 'stage-use1', 'core-euw1', ...['euw1', 'euc1', 'eun1', 'afs1', 'use1', 'use2', 'usw1', 'usw2', 'sae1', 'aps1', 'apse2', 'apne1'].map((r) => `edge-${r}`)];
	const big = [...BIG].flatMap((s) => Array.from({ length: SHARDS_BIG }, (_, i) => `edge-${s}-${pad(i)}`));
	return [HUB, 'dev-euw1-a', 'dev-euw1-b', 'dev-use1-a', 'dev-use1-b', 'ci-euw1', 'stage-euw1', 'stage-use1', 'stage-aps1', 'core-euw1', ...big, ...['euc1', 'eun1', 'afs1', 'euw2', 'use2', 'usw1', 'usw2', 'sae1', 'apse1', 'apse2', 'apne1'].map((s) => `edge-${s}`)];
}

/** the cluster's region, read from its name (the second part): hub-eu -> eu-west-1 */
function regionOfCluster(name: string): string {
	if (name === HUB) return 'eu-west-1';
	const short = name.split('-')[1] ?? 'euw1';
	return SHORT_TO_REGION[short] ?? 'eu-west-1';
}

/* the demo's infra problems, one of each kind; the stress estate adds a few more so collapse has something to keep out */
/* the base estate's names (`install` not called: tests, the plain mock) keep their old facts: staging suspended, prod behind */
const FLUX_SUSPENDED = new Set(['stage-use1', 'edge-use1-04', 'staging']);
const BEHIND = new Set(['edge-aps1', 'edge-aps1-07', 'edge-sae1', 'prod']);
const PROVIDER = (name: string) => (name === HUB ? 'EKS' : name.startsWith('dev-') || name.startsWith('ci-') ? 'kind' : /aps|apse|apne/.test(name) ? 'GKE' : 'EKS');

/** `nowMs` is the mock clock's instant (state.ts peekDemoClock), so "last contact" reads a few seconds ago on the demo clock */
export function fleetClustersBody(nowMs: number): { clusters: FleetClusterFacts[] } {
	return {
		clusters: mockClusters.map((c) => {
			const h = hash(c.name);
			const behind = BEHIND.has(c.name);
			return {
				name: c.name,
				k8s: c.name.startsWith('edge-') && h % 3 === 0 ? 'v1.30.8' : 'v1.31.4',
				flux: 'v2.4.0',
				fluxSuspended: FLUX_SUSPENDED.has(c.name),
				kuberik: behind ? '0.9.2' : '0.10.0',
				kuberikLatest: '0.10.0',
				nodes: c.name === HUB ? 3 : c.name.startsWith('edge-') || c.name.startsWith('core-') ? 6 + (h % 10) : 3,
				region: regionOfCluster(c.name),
				provider: PROVIDER(c.name),
				lastContact: new Date(nowMs - (2 + (h % 6)) * 1000).toISOString()
			};
		})
	};
}
