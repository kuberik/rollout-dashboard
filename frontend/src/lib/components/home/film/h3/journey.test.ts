import { describe, it, expect } from 'vitest';
import { hop, journeyOf, clockOf, type JourneyIn } from './journey';

const base: JourneyIn = { key: 'k', app: 'billing-edge', ref: '#12', title: 'Show saved cards first', href: '/changes/x', mergedAt: '2026-12-03T14:02:00Z', builtAt: '2026-12-03T14:08:00Z', tiers: ['dev', 'staging', 'prod'], col: 'staging', state: 'checking', tierAt: { dev: '2026-12-03T14:10:00Z', staging: '2026-12-03T14:25:00Z', prod: null } };

describe('hop', () => {
	it('formats compactly', () => {
		expect(hop(0, 45_000)).toBe('+45s');
		expect(hop(0, 6 * 60_000)).toBe('+6m');
		expect(hop(0, 65 * 60_000)).toBe('+1h 5m');
		expect(hop(0, 3 * 3600_000)).toBe('+3h');
		expect(hop(0, 51 * 3600_000)).toBe('+2d 3h');
	});
	it('null when an end is unknown or the order is wrong', () => { expect(hop(null, 1)).toBeNull(); expect(hop(1, null)).toBeNull(); expect(hop(5, 1)).toBeNull(); });
});

describe('journeyOf', () => {
	it('merged, built, then the tiers; marks from trackOf', () => {
		const j = journeyOf(base);
		expect(j.stops.map((s) => s.id)).toEqual(['merged', 'built', 'dev', 'staging', 'prod']);
		expect(j.stops.map((s) => s.kind)).toEqual(['done', 'done', 'done', 'here', 'next']);
		expect(j.stops[3].mark).toBe('checking');
	});
	it('hops only where both ends are known', () => {
		expect(journeyOf(base).hops).toEqual(['+6m', '+2m', '+15m', null]);
		expect(journeyOf({ ...base, builtAt: null }).hops).toEqual([null, null, '+15m', null]);
	});
	it('a build time is never invented: Built keeps no time but is done once a tier was reached', () => {
		const b = journeyOf({ ...base, builtAt: null }).stops[1];
		expect(b.at).toBeNull();
		expect(b.kind).toBe('done');
	});
	it('merged but nowhere yet and no build time: Built is hollow, every tier next', () => {
		const j = journeyOf({ ...base, builtAt: null, col: 'merged', state: 'healthy', tierAt: {} });
		expect(j.stops.map((s) => s.kind)).toEqual(['done', 'next', 'next', 'next', 'next']);
		expect(j.stops[1].mark).toBe('notreached');
	});
	it('a change waiting for approval before prod: prod has no time', () => {
		const j = journeyOf({ ...base, col: 'staging', state: 'approval-yours', tierAt: { ...base.tierAt, prod: '2026-12-03T15:00:00Z' } });
		expect(j.stops[4].at).toBeNull();
		expect(j.track.gateAfter).toBe(1);
	});
});

describe('clockOf', () => {
	it('time today, weekday and time on another day', () => {
		const now = Date.parse('2026-12-03T15:00:00Z');
		expect(clockOf(Date.parse('2026-12-03T14:02:00Z'), now, 'UTC')).toBe('14:02');
		expect(clockOf(Date.parse('2026-12-01T09:30:00Z'), now, 'UTC')).toBe('Tue 09:30');
	});
});
