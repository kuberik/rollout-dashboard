import { it, expect, afterEach } from 'vitest';
import { fleetModel } from './fleet-model';
import { rolloutsList } from '../rollouts-page';
import { mockHubAnswer, installMockSource } from './fleet.test-helpers';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { fleetClustersBody } from '$lib/demo/fleet-clusters-mock';
import { needsRows, summary, barHeights, percent, clusterMark, lastContact } from './fleet-health';

afterEach(() => installLiveSource(null));

function build(opts: Parameters<typeof mockHubAnswer>[0] = {}, withFacts = true) {
	const d = mockHubAnswer(opts);
	const now = new Date();
	installMockSource(d, now);
	const facts = withFacts ? fleetClustersBody(now.getTime()).clusters : null;
	const fleet = fleetModel({ page: rolloutsList('incident'), rollouts: d.rollouts?.items ?? [], environments: d.environments?.items ?? [], clusters: d.clusters ?? [], clusterErrors: d.clusterErrors, facts, now });
	return { fleet, now };
}

it('one needs row per attention item, worst first, with a since only for stale clusters', () => {
	const { fleet, now } = build({ stale: 'unreachable' });
	const rows = needsRows(fleet, now);
	expect(rows.length).toBe(fleet.clusters.reduce((n, c) => n + c.attention.length, 0));
	expect(rows[0]!.word).toBe('Unreachable');
	expect(rows[0]!.since).toBe('47m');
	expect(rows.every((r) => r.href.startsWith('/rollouts?opt=r6&cluster='))).toBe(true);
	expect(rows.find((r) => r.word === 'Flux suspended')!.since).toBeNull();
});

it('the summary is constant-size data: counts, 7 bars, a percentage', () => {
	const { fleet } = build();
	const s = summary(fleet);
	expect(s.up).toBe(`${fleet.totals.up} of ${fleet.totals.clusters}`);
	expect(s.bars).toHaveLength(7);
	expect(s.behind).toBe(fleet.totals.behind);
	expect(summary(build({}, false).fleet).behind).toBeNull();
});

it('rollup agrees with Needs you', () => {
	const { fleet } = build();
	const n = fleet.clusters.filter((c) => c.attention.length).length;
	expect(summary(fleet).rollup).toBe(n ? `${fleet.totals.up} of ${fleet.totals.clusters} up · ${n} need you` : 'All clusters up');
	expect(summary(build({}, false).fleet).rollup).toBe('All clusters up');
});

it('helpers', () => {
	expect(percent(0)).toBe('0%');
	expect(percent(0.024)).toBe('2.4%');
	expect(percent(0.31)).toBe('31%');
	expect(barHeights([0, 5, 10])).toEqual([20, 50, 100]);
	expect(clusterMark({ attention: [{ kind: 'unreachable', word: 'Unreachable' }] })).toBe('failed');
	expect(clusterMark({ attention: [{ kind: 'controller-behind', word: 'Behind' }] })).toBe('held');
	expect(clusterMark({ attention: [] })).toBe('newest');
	expect(lastContact({ lastSeen: null }, new Date())).toBeNull();
});
