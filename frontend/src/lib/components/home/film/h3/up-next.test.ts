import { describe, it, expect } from 'vitest';
import { windowEvents, waveEvents, bakeEvents, bakeEnd, approvalEvents, orderUpNext, capUpNext, type UpNextItem } from './up-next';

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
	it('a Deny window that is active clears at its transition', () => expect(windowEvents(sched({ action: 'Deny', active: true }), [place], NOW)).toHaveLength(1));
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
	const it_ = (kind: UpNextItem['kind'], at: number, dir: 'down' | 'up'): UpNextItem => ({ key: kind + at, kind, app: 'a', tier: 'dev', href: '', word: '', name: null, at, dir, mark: 'done', held: null });
	it('soonest first, approvals last with the longest wait first', () => {
		const o = orderUpNext([it_('approval', 500, 'up'), it_('bake', 900, 'down'), it_('approval', 100, 'up'), it_('window', 300, 'down')]);
		expect(o.map((x) => x.key)).toEqual(['window300', 'bake900', 'approval100', 'approval500']);
	});
	it('caps and counts the rest', () => expect(capUpNext(Array.from({ length: 7 }, (_, i) => it_('bake', i, 'down')), 4)).toMatchObject({ more: 3 }));
	it('approval events count up from waitClock and skip unknown clocks', () => {
		const e = approvalEvents([{ key: 'k', app: 'a', tier: 'prod', href: 'h', since: '2026-12-03T09:00:00Z' }, { key: 'j', app: 'a', tier: 'prod', href: 'h', since: null }]);
		expect(e).toHaveLength(1);
		expect(e[0].dir).toBe('up');
	});
});
