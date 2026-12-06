import { it, expect, afterEach } from 'vitest';
import { fleetModel, worstOf } from './fleet-model';
import { rolloutsList } from '../rollouts-page';
import { filterList, parseFilter } from '../rollouts-filter';
import { mockHubAnswer, installMockSource } from './fleet.test-helpers';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { fleetClustersBody } from '$lib/demo/fleet-clusters-mock';

afterEach(() => installLiveSource(null));

function build(opts: Parameters<typeof mockHubAnswer>[0] = {}, withFacts = true) {
	const d = mockHubAnswer(opts);
	const now = new Date();
	installMockSource(d, now);
	const P = rolloutsList('incident');
	const facts = withFacts ? fleetClustersBody(now.getTime()).clusters : null;
	const fleet = fleetModel({ page: P, rollouts: d.rollouts?.items ?? [], environments: d.environments?.items ?? [], clusters: d.clusters ?? [], clusterErrors: d.clusterErrors, facts, now });
	return { P, fleet, d };
}
const shown = (P: ReturnType<typeof rolloutsList>, qs: string) => {
	const F = filterList(P, parseFilter(new URLSearchParams(qs)));
	return { failing: F.counts.failing ?? 0, held: F.counts.held, moving: F.counts.moving, waiting: F.counts.waiting, rest: F.counts.rest, shown: F.shown };
};

it('hub is the first cluster, spokes follow, ids and links are right', () => {
	const { fleet } = build();
	expect(fleet.clusters.map((c) => [c.name, c.role])).toEqual([['dev', 'hub'], ['staging', 'spoke'], ['prod', 'spoke']]);
	expect(fleet.clusters[2]!.href).toBe('/rollouts?opt=r6&cluster=prod');
	expect(fleet.clusters[2]!.rolloutsHref).toBe('/rollouts?opt=r6&cluster=prod');
	expect(fleet.envs.every((e) => e.rolloutsHref === `/rollouts?opt=r6&env=${e.tier}`)).toBe(true);
});

it('agreement: per-cluster and per-env counts equal what /rollouts shows under the same filter', () => {
	const { P, fleet } = build();
	const lead = P.banner;
	for (const c of fleet.clusters) {
		const s = shown(P, `cluster=${c.name}`);
		const leadHere = lead && new RegExp(`^/rollouts/${c.name}/`).test(lead.openHref) ? 1 : 0;
		expect(c.counts).toEqual({ failing: s.failing + leadHere, held: s.held, moving: s.moving, waiting: s.waiting, rest: s.rest });
		expect(c.places).toBe(s.shown + leadHere);
	}
	for (const e of fleet.envs) {
		const s = shown(P, `env=${e.tier}`);
		const leadHere = lead && lead.row.tier === e.tier ? 1 : 0;
		expect(e.counts).toEqual({ failing: s.failing + leadHere, held: s.held, moving: s.moving, waiting: s.waiting, rest: s.rest });
		expect(e.places).toBe(s.shown + leadHere);
	}
	expect(fleet.totals.places).toBe(fleet.clusters.reduce((n, c) => n + c.places, 0));
	expect(fleet.totals.places).toBe(fleet.envs.reduce((n, e) => n + e.places, 0));
});

it('facts: staging has Flux suspended, prod is one controller release behind; no facts, no such slots', () => {
	const { fleet } = build();
	const by = Object.fromEntries(fleet.clusters.map((c) => [c.name, c]));
	expect(by.dev!.attention).toEqual([]);
	expect(by.staging!.attention.map((a) => a.kind)).toEqual(['flux-suspended']);
	expect(by.prod!.attention.map((a) => a.kind)).toEqual(['controller-behind']);
	expect(fleet.totals.behind).toBe(1);
	const bare = build({}, false).fleet;
	expect(bare.clusters.every((c) => c.facts === null && c.attention.length === 0 && c.lastSeen === null)).toBe(true);
});

it('reach comes from clusterErrors: a stale prod is slow or unreachable with its lastSeen', () => {
	const { fleet } = build({ stale: 'unreachable' });
	const prod = fleet.clusters.find((c) => c.name === 'prod')!;
	expect(prod.reach).toBe('unreachable');
	expect(prod.stale).toBe(true);
	expect(prod.lastSeen).toBeTruthy();
	expect(prod.attention[0]).toEqual({ kind: 'unreachable', word: 'Unreachable' });
	expect(fleet.totals.up).toBe(2);
	const slow = build({ stale: 'slow' }).fleet.clusters.find((c) => c.name === 'prod')!;
	expect(slow.reach).toBe('slow');
});

it('series are 7 buckets and failures never exceed deploys', () => {
	const { fleet } = build();
	for (const c of fleet.clusters) {
		expect(c.deploys7d).toHaveLength(7);
		c.failures7d.forEach((f, i) => expect(f).toBeLessThanOrEqual(c.deploys7d[i]!));
	}
	expect(fleet.totals.failRate7d).toBeGreaterThanOrEqual(0);
});

it('worstOf ranks failing > held > moving > waiting > ok', () => {
	expect(worstOf({ failing: 0, held: 0, moving: 0, waiting: 0, rest: 9 })).toBe('ok');
	expect(worstOf({ failing: 0, held: 0, moving: 1, waiting: 2, rest: 0 })).toBe('moving');
	expect(worstOf({ failing: 1, held: 3, moving: 1, waiting: 2, rest: 0 })).toBe('failing');
});

it('a hub cluster that runs rollouts is a normal cluster of its env: listed with places, apps and its env tier', () => {
	const { fleet } = build();
	const hub = fleet.clusters[0]!;
	expect(hub.places).toBeGreaterThan(0);
	expect(hub.envs.length).toBeGreaterThan(0);
	const tier = hub.envs[0]!.tier;
	expect(fleet.envs.find((e) => e.tier === tier)!.clusters).toContain(hub.name);
	expect(hub.rolloutsHref).toBe(`/rollouts?opt=r6&cluster=${hub.name}`);
});
