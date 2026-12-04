import { it, expect } from 'vitest';
import { layoutMap, stateWord, stateMark, ageWord, foldRegions, mapRollup } from './fleet-map';
import type { Fleet, FleetCluster } from './fleet-model';

const base = { reach: 'ok', lastSeen: null, stale: false, regions: [], apps: 1, counts: { failing: 0, held: 0, moving: 0, waiting: 0, rest: 1 }, worst: 'ok', deploys7d: [], failures7d: [], facts: null, attention: [], href: '', rolloutsHref: '' } as const;
const c = (name: string, envs: [string, number][], over: Partial<FleetCluster> = {}): FleetCluster =>
	({ ...base, name, role: 'spoke', envs: envs.map(([tier, places]) => ({ tier, places })), places: envs.reduce((a, [, n]) => a + n, 0), ...over }) as FleetCluster;
const fleet = (clusters: FleetCluster[]): Fleet => ({ clusters, envs: ['dev', 'test', 'staging', 'prod'].map((tier) => ({ tier }) as never), totals: { clusters: clusters.length } as never });

it('a multi-env cluster sits under the env with most places and keeps every hosted column', () => {
	const L = layoutMap(fleet([c('hub', [['dev', 2], ['staging', 5], ['prod', 1]]), c('p', [['prod', 9]])]));
	const hub = L.placements.find((p) => p.cluster.name === 'hub')!;
	expect([hub.main, hub.cols]).toEqual([2, [0, 2, 3]]);
});
it('ties go to the earlier tier; clusters with disjoint spans share a row, overlapping ones stack', () => {
	const L = layoutMap(fleet([c('a', [['dev', 1], ['test', 1]]), c('b', [['staging', 1], ['prod', 1]]), c('d', [['test', 1]])]));
	const by = (n: string) => L.placements.find((p) => p.cluster.name === n)!;
	expect(by('a').main).toBe(0);
	expect(by('a').row).toBe(by('b').row);
	expect(by('d').row).not.toBe(by('a').row);
	expect(L.rows).toBe(2);
});
it('a cluster with no places is unplaced', () => {
	expect(layoutMap(fleet([c('x', [])])).placements[0]!.main).toBe(-1);
});
it('state word and mark come from the first attention item', () => {
	expect(stateWord(c('a', []))).toBe('Healthy');
	const u = c('u', [], { attention: [{ kind: 'unreachable', word: 'Unreachable' }] });
	expect([stateWord(u), stateMark(u)]).toEqual(['Unreachable', 'failed']);
	expect(mapRollup(fleet([u, c('a', [])]) as Fleet & { totals: { clusters: number } })).toBe('2 clusters · 1 needs you');
});
it('ageWord and foldRegions', () => {
	const now = new Date('2026-12-04T12:00:00Z');
	expect(ageWord('2026-12-04T11:13:00Z', now)).toBe('47m');
	expect(ageWord('2026-12-04T09:00:00Z', now)).toBe('3h');
	expect(ageWord('2026-12-01T12:00:00Z', now)).toBe('3d');
	expect(ageWord(null, now)).toBeNull();
	expect(foldRegions(['a', 'b', 'c'], 2, false)).toEqual({ shown: ['a', 'b'], more: 1 });
	expect(foldRegions(['a', 'b', 'c'], 2, true).more).toBe(0);
});
