import { describe, it, expect } from 'vitest';
import { windowOpensAt, windowFor } from './window-clock';

const NOW = Date.parse('2026-12-03T10:00:00Z');
const wrap = (items: object[], cluster = false) => new Map([['', cluster ? { clusterRolloutSchedules: { items } } : { rolloutSchedules: { items } }]]) as never;
const s = (o: { ns?: string; action?: 'Allow' | 'Deny'; active?: boolean; next?: string; gates?: string[] } = {}) => ({ metadata: { name: 'biz', namespace: o.ns ?? 'p' }, spec: { action: o.action ?? 'Allow' }, status: { active: o.active ?? false, nextTransition: o.next ?? '2026-12-03T12:00:00Z', managedGates: o.gates ?? ['g'] } });
const place = { ns: 'p', gates: [{ name: 'g', passing: false }] };

describe('windowOpensAt', () => {
	it('the transition of a closed Allow window managing a failing gate', () => expect(windowOpensAt(wrap([s()]), place, NOW)).toBe(Date.parse('2026-12-03T12:00:00Z')));
	it('the soonest of several', () => expect(windowOpensAt(wrap([s({ next: '2026-12-03T15:00:00Z' }), s({ next: '2026-12-03T11:00:00Z' })]), place, NOW)).toBe(Date.parse('2026-12-03T11:00:00Z')));
	it('null for open, past, unmanaged, passing gate, other namespace, no schedules', () => {
		expect(windowOpensAt(wrap([s({ active: true })]), place, NOW)).toBeNull();
		expect(windowOpensAt(wrap([s({ next: '2026-12-03T09:00:00Z' })]), place, NOW)).toBeNull();
		expect(windowOpensAt(wrap([s({ gates: ['x'] })]), place, NOW)).toBeNull();
		expect(windowOpensAt(wrap([s()]), { ns: 'p', gates: [{ name: 'g', passing: true }] }, NOW)).toBeNull();
		expect(windowOpensAt(wrap([s({ ns: 'other' })]), place, NOW)).toBeNull();
		expect(windowOpensAt(null, place, NOW)).toBeNull();
	});
	it('cluster schedules by plain or namespaced name; Deny active clears', () => {
		expect(windowOpensAt(wrap([{ ...s({ gates: ['p/g'] }), metadata: { name: 'c' } }], true), place, NOW)).not.toBeNull();
		expect(windowFor(wrap([s({ action: 'Deny', active: true })]), place, NOW)?.schedule.metadata?.name).toBe('biz');
	});
});
