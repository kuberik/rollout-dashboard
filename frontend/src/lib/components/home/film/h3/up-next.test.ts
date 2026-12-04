import { describe, it, expect } from 'vitest';
import { upcoming, foldWindows, windowEvents, waveEvents, bakeEvents, bakeEnd, orderUpNext, capUpNext, type UpNextItem } from './up-next';

const NOW = Date.parse('2026-12-03T10:00:00Z');
const sched = (o: Partial<{ action: 'Allow' | 'Deny'; active: boolean; next: string; gates: string[]; ns: string }> = {}) => new Map([['', { rolloutSchedules: { items: [{ metadata: { name: 'biz', namespace: o.ns ?? 'prod-ns', annotations: { 'gate.kuberik.com/pretty-name': 'Business hours' } }, spec: { action: o.action ?? 'Allow' }, status: { active: o.active ?? false, nextTransition: o.next ?? '2026-12-03T12:00:00Z', managedGates: o.gates ?? ['biz-gate'] } }] } }]]);
const place = { app: 'billing-edge', tier: 'prod', href: '/rollouts/x/prod-ns/billing-edge', ns: 'prod-ns', gates: [{ name: 'biz-gate', passing: false }], held: 2 };

describe('windowEvents', () => {
	it('a closed Allow window that manages a failing gate opens at its transition', () => {
		const [e] = windowEvents(sched(), [place], NOW);
		expect(e).toMatchObject({ kind: 'window', app: 'billing-edge', tier: 'prod', at: Date.parse('2026-12-03T12:00:00Z'), held: 2, name: 'Business hours', dir: 'down' });
	});
	it('counts held only when there are held builds', () => expect(windowEvents(sched(), [{ ...place, held: 0 }], NOW)[0].held).toBeNull());
	it('an open window, a past transition or an unmanaged gate yields nothing', () => {
		expect(windowEvents(sched({ active: true }), [place], NOW)).toEqual([]);
		expect(windowEvents(sched({ next: '2026-12-03T09:00:00Z' }), [place], NOW)).toEqual([]);
		expect(windowEvents(sched({ gates: ['other'] }), [place], NOW)).toEqual([]);
		expect(windowEvents(null, [place], NOW)).toEqual([]);
	});
	it('a ClusterRolloutSchedule lists plain gate names', () => {
		const m = new Map([['', { clusterRolloutSchedules: { items: [{ metadata: { name: 'bh' }, spec: { action: 'Allow' as const }, status: { active: false, nextTransition: '2026-12-03T12:00:00Z', managedGates: ['biz-gate'] } }] } }]]);
		expect(windowEvents(m, [place], NOW)).toHaveLength(1);
	});
	it('a Deny window that is active clears at its transition', () => expect(windowEvents(sched({ action: 'Deny', active: true }), [place], NOW)).toHaveLength(1));
});

describe('windowEvents (one clock)', () => {
	it('agrees with window-clock for the same place and keeps one row per place at the soonest transition', async () => {
		const { windowOpensAt } = await import('../window-clock');
		const m = new Map([['', { rolloutSchedules: { items: [
			{ metadata: { name: 'late', namespace: 'prod-ns' }, spec: { action: 'Allow' as const }, status: { active: false, nextTransition: '2026-12-03T15:00:00Z', managedGates: ['biz-gate'] } },
			{ metadata: { name: 'soon', namespace: 'prod-ns' }, spec: { action: 'Allow' as const }, status: { active: false, nextTransition: '2026-12-03T11:00:00Z', managedGates: ['biz-gate'] } }] } }]]);
		const ev = windowEvents(m, [place], NOW);
		expect(ev).toHaveLength(1);
		expect(ev[0].at).toBe(windowOpensAt(m, place, NOW));
		expect(ev[0].at).toBe(Date.parse('2026-12-03T11:00:00Z'));
	});
});

describe('foldWindows', () => {
	const p2 = { ...place, app: 'payout-api', href: '/h2', held: 1 };
	it('one schedule, several places: one row, summed held, shared tier kept', () => {
		const f = foldWindows(windowEvents(sched(), [place, p2], NOW));
		expect(f).toHaveLength(1);
		expect(f[0]).toMatchObject({ app: 'Business hours', tier: 'prod', held: 3, places: 2, word: 'Opens', href: '/rollouts?state=held' });
	});
	it('mixed tiers drop the tag; other kinds pass through', () => {
		const f = foldWindows([...windowEvents(sched(), [place, { ...p2, tier: 'staging' }], NOW), ...bakeEvents([{ app: 'a', tier: 'dev', href: 'h', end: NOW + 1 }])]);
		expect(f).toHaveLength(2);
		expect(f.find((x) => x.kind === 'window')!.tier).toBe('');
	});
});

describe('bake', () => {
	it('ends at start + bake time + held time', () => {
		expect(bakeEnd({ bakeStartTime: '2026-12-03T09:50:00Z' }, '30m', NOW)).toBe(Date.parse('2026-12-03T10:20:00Z'));
		expect(bakeEnd({ bakeStartTime: '2026-12-03T09:50:00Z', bakeHeldDuration: '5m' }, '30m', NOW)).toBe(Date.parse('2026-12-03T10:25:00Z'));
	});
	it('null when unknown, finished, paused or past', () => {
		expect(bakeEnd(undefined, '30m', NOW)).toBeNull();
		expect(bakeEnd({ bakeStartTime: '2026-12-03T09:50:00Z' }, undefined, NOW)).toBeNull();
		expect(bakeEnd({ bakeStartTime: '2026-12-03T09:50:00Z', bakeEndTime: '2026-12-03T09:55:00Z' }, '30m', NOW)).toBeNull();
		expect(bakeEnd({ bakeStartTime: '2026-12-03T09:50:00Z', bakeHoldStartTime: '2026-12-03T09:55:00Z' }, '30m', NOW)).toBeNull();
		expect(bakeEnd({ bakeStartTime: '2026-12-03T09:00:00Z' }, '30m', NOW)).toBeNull();
	});
	it('rows only for places with an end', () => expect(bakeEvents([{ app: 'a', tier: 'dev', href: 'h1', end: NOW + 1 }, { app: 'b', tier: 'dev', href: 'h2', end: null }])).toHaveLength(1));
});

describe('waveEvents', () => {
	const w = (o: object) => ({ app: 'a', tier: 'prod', href: 'h', wave: 1, waiting: false, bakeEnd: null, ...o });
	it('wave 2 starts when wave 1 bake ends', () => {
		const [e] = waveEvents([w({ href: 'h1', bakeEnd: NOW + 60_000 }), w({ href: 'h2', wave: 2, waiting: true })]);
		expect(e).toMatchObject({ kind: 'wave', href: 'h2', at: NOW + 60_000 });
	});
	it('nothing without a baking predecessor, and one row per app and tier', () => {
		expect(waveEvents([w({ href: 'h2', wave: 2, waiting: true })])).toEqual([]);
		expect(waveEvents([w({ bakeEnd: NOW + 1 }), w({ href: 'a', wave: 2, waiting: true }), w({ href: 'b', wave: 2, waiting: true })])).toHaveLength(1);
	});
});

describe('order and cap', () => {
	const it_ = (kind: UpNextItem['kind'], at: number, dir: 'down'): UpNextItem => ({ key: kind + at, kind, app: 'a', tier: 'dev', href: '', word: '', name: null, at, dir, mark: 'done', held: null });
	it('soonest first', () => {
		const o = orderUpNext([it_('bake', 900, 'down'), it_('window', 300, 'down'), it_('wave', 500, 'down')]);
		expect(o.map((x) => x.key)).toEqual(['window300', 'wave500', 'bake900']);
	});
	it('caps and counts the rest', () => expect(capUpNext(Array.from({ length: 7 }, (_, i) => it_('bake', i, 'down')), 4)).toMatchObject({ more: 3 }));
});

describe('upcoming', () => {
	const e = (at: number): UpNextItem => ({ key: String(at), kind: 'bake', app: 'a', tier: 'dev', href: '', word: '', name: null, at, dir: 'down', mark: 'done', held: null });
	it('drops events under a minute away (and past ones); the count follows', () => {
		const r = upcoming([e(NOW + 4_000), e(NOW + 59_999), e(NOW + 60_000), e(NOW - 1), e(NOW + 3_600_000)], NOW);
		expect(r.map((x) => x.at)).toEqual([NOW + 60_000, NOW + 3_600_000]);
	});
});
