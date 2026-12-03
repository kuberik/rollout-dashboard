import { describe, test, expect } from 'vitest';
import { laneColumns, laneMarks, MARK_STATE } from './lane-columns';
import type { Lane, LaneNode, NodeState, Tier } from '$lib/view-models/promotion-lanes';

/** round 8 (?opt=f3c): the lanes are named once per card; each row is a mark per lane */
const node = (tier: Tier, state: NodeState, o: { env?: string; site?: string; wave?: number } = {}): LaneNode =>
	({ tier, env: o.env ?? tier, state, behind: 0, card: { site: o.site ?? null, wave: o.wave ?? null, role: null } } as unknown as LaneNode);
const lane = (ns: LaneNode[]): Lane => {
	const byTier: Lane['byTier'] = {};
	for (const n of ns) (byTier[n.tier] ??= []).push(n);
	return { app: 'a', byTier, stages: ns.filter((n) => n.tier !== 'prod'), prod: ns.filter((n) => n.tier === 'prod'), state: 'newest', lead: null };
};

describe('lane columns', () => {
	test('a card has the tiers its apps have, in promotion order; a tier nobody has is no column', () => {
		const cols = laneColumns([lane([node('dev', 'newest'), node('prod', 'newest')]), lane([node('staging', 'newest'), node('dev', 'newest')])]);
		expect(cols.map((c) => c.key)).toEqual(['dev', 'staging', 'prod']);
	});
	test('prod splits into named regions only when every prod site is one of 2-4 shared names', () => {
		const two = [lane([node('prod', 'newest', { site: 'us-east-1' }), node('prod', 'failed', { site: 'eu-west-1', wave: 2 })]), lane([node('prod', 'newest', { site: 'us-east-1' })])];
		expect(laneColumns(two).map((c) => c.key)).toEqual(['prod:us-east-1', 'prod:eu-west-1']);
		const many = [lane(['a', 'b', 'c', 'd', 'e'].map((s) => node('prod', 'newest', { site: s })))];
		expect(laneColumns(many).map((c) => c.key)).toEqual(['prod']);
	});
	test('a row is one mark per stage and one per prod wave, in wave order; a missing place is an empty cell', () => {
		const l = lane([node('dev', 'checking'), node('prod', 'deploying', { site: 'x', wave: 1 }), node('prod', 'newest', { site: 'y', wave: 1 }), node('prod', 'newest', { site: 'z', wave: 2 })]);
		const cols = laneColumns([l, lane([node('staging', 'newest'), node('prod', 'newest', { site: 'p' }), node('prod', 'newest', { site: 'q' })])]);
		const m = laneMarks(l, cols);
		expect(cols.map((c) => c.key)).toEqual(['dev', 'staging', 'prod']);
		expect(m[0].map((x) => x.sites.map((s) => s.state))).toEqual([['checking']]);
		expect(m[1]).toEqual([]);
		expect(m[2].map((x) => [x.label, x.sites.map((s) => s.state)])).toEqual([['prod wave 1', ['deploying', 'done']], ['prod wave 2', ['done']]]);
	});
	test('the mark states are the strip\'s: paused draws held, a calm place done, never-released hollow', () => {
		expect([MARK_STATE.paused, MARK_STATE.behind, MARK_STATE.newest, MARK_STATE.none]).toEqual(['held', 'done', 'done', 'notaffected']);
	});
});
