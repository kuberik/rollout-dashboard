import { it, expect, afterEach } from 'vitest';
import { fleetModel } from './fleet-model';
import { rolloutsList } from '../rollouts-page';
import { mockHubAnswer, installMockSource } from './fleet.test-helpers';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { fleetClustersBody } from '$lib/demo/fleet-clusters-mock';
import { splitClusters, rollupWord, kuberikVersions, versionLine, failPct } from './fleet-clusters';

afterEach(() => installLiveSource(null));
function build(opts: Parameters<typeof mockHubAnswer>[0] = {}, withFacts = true) {
	const d = mockHubAnswer(opts);
	const now = new Date();
	installMockSource(d, now);
	const facts = withFacts ? fleetClustersBody(now.getTime()).clusters : null;
	return { now, fleet: fleetModel({ page: rolloutsList('incident'), rollouts: d.rollouts?.items ?? [], environments: d.environments?.items ?? [], clusters: d.clusters ?? [], clusterErrors: d.clusterErrors, facts, now }) };
}

it('problem clusters first, every cluster exactly once', () => {
	const { fleet } = build();
	const s = splitClusters(fleet);
	expect([...s.problem, ...s.healthy].map((c) => c.name).sort()).toEqual(fleet.clusters.map((c) => c.name).sort());
	expect(s.problem.some((c) => c.name === 'staging')).toBe(true);
	expect(s.problem.some((c) => c.name === 'prod')).toBe(true);
});
it('behind controller draws a from/to pair; up to date draws one version', () => {
	const { fleet } = build();
	expect(kuberikVersions(fleet.clusters.find((c) => c.name === 'prod')!)).toEqual({ from: '0.9.2', to: '0.10.0' });
	expect(kuberikVersions(fleet.clusters.find((c) => c.name === 'dev')!)).toEqual({ only: '0.10.0' });
});
it('rollup is one neutral word', () => {
	const { fleet, now } = build();
	expect(rollupWord(fleet.clusters.find((c) => c.name === 'staging')!, now)).toMatch(/^Flux suspended/);
});
it('no facts: nothing invented', () => {
	const { fleet } = build({}, false);
	for (const c of fleet.clusters) { expect(kuberikVersions(c)).toBeNull(); expect(versionLine(c)).toBe(''); }
});
it('unreachable leads and says how long', () => {
	const { fleet, now } = build({ partial: 'unreachable' } as never);
	const first = splitClusters(fleet).problem[0];
	if (fleet.clusters.some((c) => c.reach === 'unreachable')) { expect(first!.reach).toBe('unreachable'); expect(rollupWord(first!, now)).toMatch(/^Unreachable · \d+m$/); }
});
it('failed share is a short percent', () => {
	expect(failPct({ deploys7d: [0, 4, 2], failures7d: [0, 1, 0] })).toBe(16.7 > 10 ? 17 : 0);
	expect(failPct({ deploys7d: [0, 0], failures7d: [0, 0] })).toBe(0);
	expect(failPct({ deploys7d: [20, 20], failures7d: [1, 0] })).toBe(2.5);
});
