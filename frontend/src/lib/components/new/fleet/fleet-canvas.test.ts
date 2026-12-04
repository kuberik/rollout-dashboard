import { it, expect } from 'vitest';
import { fleetCanvas, laneOf, nodeState, calloutOf, behindOf, attentionRows, G } from './fleet-canvas';
import type { Fleet, FleetCluster } from './fleet-model';

const base = { reach: 'ok', lastSeen: null, stale: false, regions: [], apps: 1, counts: { failing: 0, held: 0, moving: 0, waiting: 0, rest: 1 }, named: { failing: [], held: [], moving: [] }, appList: [], worst: 'ok', deploys7d: [], failures7d: [], hours24: [], facts: null, attention: [], href: '/fleet/clusters/x', rolloutsHref: '' } as const;
const c = (name: string, envs: [string, number][], over: Partial<FleetCluster> = {}): FleetCluster =>
	({ ...base, name, role: 'spoke', envs: envs.map(([tier, places]) => ({ tier, places })), places: envs.reduce((a, [, n]) => a + n, 0), ...over }) as FleetCluster;
const region = (r: string) => ({ facts: { region: r, k8s: '', flux: '', fluxSuspended: false, kuberik: '0.10.0', kuberikLatest: '0.10.0', nodes: 3, provider: '', lastContact: '' } });
const fleet = (clusters: FleetCluster[]): Fleet => ({ clusters, envs: [], totals: { clusters: clusters.length } as never });

it('a cluster is drawn in the lane of the tier it runs most places of; an empty hub is its own', () => {
	expect(laneOf(c('a', [['dev', 1], ['staging', 4]]))).toBe('staging');
	expect(laneOf(c('h', [], { role: 'hub' }))).toBe('hub');
});
it('lanes come in pipeline order and PROD splits into the region groups that exist', () => {
	const L = fleetCanvas(fleet([c('hub-eu', [], { role: 'hub' }), c('edge-aps1', [['prod', 2]], region('ap-south-1')), c('stage', [['staging', 3]]), c('dev', [['dev', 3]]), c('edge-use1', [['prod', 2]], region('us-east-1'))]), 1288);
	expect(L.lanes.map((l) => l.label)).toEqual(['DEV', 'STAGING', 'PROD']);
	expect(L.groups.map((g) => g.label)).toEqual(['Americas', 'APAC']);
	const x = (n: string) => L.nodes.find((nd) => nd.name === n)!.x;
	expect(x('dev') < x('stage') && x('stage') < x('edge-use1') && x('edge-use1') < x('edge-aps1')).toBe(true);
	expect(L.nodes[0]!.hub).toBe(true);
});
it('wiring: the hub spoke, the bus, a stub per region; healthy clusters are not wired', () => {
	const L = fleetCanvas(fleet([c('hub-eu', [], { role: 'hub' }), c('a', [['dev', 1]]), c('b', [['dev', 1]]), c('p', [['prod', 1]])]), 1288);
	expect(L.wires.length).toBe(2 + L.groups.length);
	expect(L.wires.every((w) => w.tone === 'base')).toBe(true);
});
it('a full column keeps problems and movers, folds the healthy rest into one tile', () => {
	const many = Array.from({ length: 9 }, (_, i) => c(`edge-use1-0${i}`, [['prod', 1]], region('us-east-1')));
	many[7] = c('edge-use1-07', [['prod', 1]], { ...region('us-east-1'), counts: { failing: 1, held: 0, moving: 0, waiting: 0, rest: 0 }, named: { failing: ['checkout-api'], held: [], moving: [] } });
	const L = fleetCanvas(fleet([c('hub-eu', [], { role: 'hub' }), ...many]), 1288);
	const shown = L.nodes.filter((n) => !n.hub).map((n) => n.name);
	expect(shown.length).toBe(G.maxPerCol - 1);
	expect(shown).toContain('edge-use1-07');
	expect(L.folds).toHaveLength(1);
	expect(L.folds[0]!.text).toBe('+5 healthy');
	expect(shown.length + L.folds[0]!.names.length).toBe(9);
});
it('one rule: the word names the worst condition, the halo only when deploys stop, version lag is quiet', () => {
	expect(nodeState(c('a', [['dev', 1]]))).toEqual({ tone: 'done', word: 'At rest', halo: null });
	expect(nodeState(c('a', [['dev', 1]], { counts: { failing: 0, held: 2, moving: 1, waiting: 0, rest: 0 } }))).toEqual({ tone: 'held', word: '2 held', halo: null });
	expect(nodeState(c('a', [['dev', 1]], { reach: 'unreachable', counts: { failing: 3, held: 0, moving: 0, waiting: 0, rest: 0 } }))).toMatchObject({ word: 'Unreachable', halo: 'danger' });
	expect(nodeState(c('a', [['dev', 1]], { counts: { failing: 0, held: 1, moving: 0, waiting: 0, rest: 0 }, attention: [{ kind: 'flux-suspended', word: 'Flux suspended' }] }))).toEqual({ tone: 'held', word: 'Flux suspended', halo: 'held' });
	const b = c('b', [['prod', 1]], { ...region('ap-south-1'), attention: [{ kind: 'controller-behind', word: 'Behind' }] });
	b.facts!.kuberik = '0.9.2';
	expect([nodeState(b).halo, calloutOf(b), behindOf(b)]).toEqual([null, null, '0.9.2']);
});
it('the callout is the cause detail only', () => {
	expect(calloutOf(c('a', [['dev', 1]]))).toBeNull();
	const f = c('a', [['dev', 1]], { counts: { failing: 2, held: 0, moving: 0, waiting: 0, rest: 0 }, named: { failing: ['x', 'y'], held: [], moving: [] } });
	expect(calloutOf(f)).toEqual({ tone: 'danger', text: 'x failed', more: 1 });
	expect(calloutOf(c('s', [['dev', 1]], { attention: [{ kind: 'flux-suspended', word: 'Flux suspended' }] }))).toBeNull();
});
it('the rollup counts clusters that carry a callout', () => {
	const L = fleetCanvas(fleet([c('hub-eu', [], { role: 'hub' }), c('a', [['dev', 1]], { reach: 'slow' }), c('b', [['dev', 1]])]), 1288);
	expect(L.rollup).toEqual({ clusters: 3, attention: 1 });
});
it('narrow: the shortest neighbouring lanes stack instead of squeezing nodes below their names', () => {
	const cs = [c('hub-eu', [], { role: 'hub' }), c('dev-euw1', [['dev', 3]]), c('dev-use1', [['dev', 3]]), c('ci-euw1', [['test', 1]]), c('stage-euw1', [['staging', 2]]), c('edge-euw1', [['prod', 2]], region('eu-west-1')), c('edge-use1', [['prod', 2]], region('us-east-1')), c('edge-aps1', [['prod', 2]], region('ap-south-1'))];
	const wide = fleetCanvas(fleet(cs), 1200);
	const narrow = fleetCanvas(fleet(cs), 900);
	const xs = (L: ReturnType<typeof fleetCanvas>) => new Set(L.nodes.filter((n) => !n.hub).map((n) => n.x)).size;
	expect(xs(wide)).toBe(6);
	expect(xs(narrow)).toBeLessThan(6);
	const x = (n: string) => narrow.nodes.find((nd) => nd.name === n)!.x;
	expect(x('edge-use1') === x('edge-aps1') || x('edge-euw1') === x('edge-use1')).toBe(true);
	expect(x('dev-euw1') < x('ci-euw1') && x('ci-euw1') < x('stage-euw1')).toBe(true);
	expect(narrow.width).toBe(900);
	expect(narrow.lanes.map((l) => l.label)).toEqual(['DEV', 'TEST', 'STAGING', 'PROD']);
});
it('needs-attention rows: disconnected first, then slow, Flux suspended, controller behind; app failures are not cluster problems', () => {
	const b = c('edge-aps1', [['prod', 1]], { ...region('ap-south-1') });
	b.facts!.kuberik = '0.9.2';
	const f = c('stage-use1', [['staging', 1]], { ...region('us-east-1'), counts: { failing: 2, held: 0, moving: 0, waiting: 0, rest: 0 } });
	f.facts!.fluxSuspended = true;
	const u = c('edge-use1', [['prod', 1]], { reach: 'unreachable', lastSeen: '2026-12-04T12:00:00Z' });
	const rows = attentionRows(fleet([b, f, u]));
	expect(rows.map((r) => [r.name, r.cause, r.detail])).toEqual([['edge-use1', 'Disconnected', '2026-12-04T12:00:00Z'], ['stage-use1', 'Flux suspended', null], ['edge-aps1', 'Controller behind', '0.9.2 → 0.10.0']]);
});
