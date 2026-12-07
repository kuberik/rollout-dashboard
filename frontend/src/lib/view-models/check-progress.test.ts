import { describe, expect, it } from 'vitest';
import { bakeFraction, fraction, runningTestsFraction, testFraction, testStartMs } from './check-progress';

const T0 = Date.parse('2026-12-07T10:00:00Z');
const at = (s: number) => new Date(T0 + s * 1000);
const iso = (s: number) => new Date(T0 + s * 1000).toISOString();
const test = (phase: string, o: { deadline?: number; transitions?: number[] } = {}) =>
	({
		metadata: { name: 't' },
		spec: { rolloutName: 'r', stepIndex: 1, jobTemplate: { ...(o.deadline ? { activeDeadlineSeconds: o.deadline } : {}), template: {} } },
		status: { phase, conditions: (o.transitions ?? []).map((s) => ({ type: 'Running', status: 'True', reason: 'x', lastTransitionTime: iso(s) })) }
	}) as any;

describe('fraction', () => {
	it('is elapsed over total, clamped to 0..1', () => {
		expect(fraction(30_000, 120_000)).toBe(0.25);
		expect(fraction(-5, 100)).toBe(0);
		expect(fraction(500, 100)).toBe(1);
	});
	it('is null with no positive total or a non-finite elapsed', () => {
		expect(fraction(10, 0)).toBeNull();
		expect(fraction(10, -1)).toBeNull();
		expect(fraction(NaN, 10)).toBeNull();
	});
});

describe('bakeFraction', () => {
	it('is counted bake time over spec.bakeTime', () => {
		expect(bakeFraction({ bakeStartTime: iso(0) }, '10m', at(150))).toBeCloseTo(0.25);
	});
	it('leaves held time out of the elapsed', () => {
		const e = { bakeStartTime: iso(0), bakeHeldDuration: '1m' };
		expect(bakeFraction(e, '10m', at(150))).toBeCloseTo(90 / 600);
	});
	it('is null (unknown) without a bake time', () => {
		expect(bakeFraction({ bakeStartTime: iso(0) }, undefined, at(10))).toBeNull();
		expect(bakeFraction({ bakeStartTime: iso(0) }, '', at(10))).toBeNull();
	});
});

describe('test progress', () => {
	it('starts at the latest condition transition', () => {
		expect(testStartMs(test('Running', { transitions: [0, 20, 10] }))).toBe(T0 + 20_000);
		expect(testStartMs(test('Running'))).toBeNull();
	});
	it('is time since start over activeDeadlineSeconds', () => {
		expect(testFraction(test('Running', { deadline: 100, transitions: [0] }), at(25))).toBe(0.25);
	});
	it('is unknown (null) without a deadline or without a start', () => {
		expect(testFraction(test('Running', { transitions: [0] }), at(25))).toBeNull();
		expect(testFraction(test('Running', { deadline: 100 }), at(25))).toBeNull();
	});
	it('a step of tests takes the furthest running one with a known duration; done tests do not count', () => {
		const a = test('Running', { deadline: 100, transitions: [0] });
		const b = test('Running', { deadline: 100, transitions: [50] });
		const done = test('Succeeded', { deadline: 10, transitions: [0] });
		expect(runningTestsFraction([a, b, done], at(60))).toBe(0.6);
		expect(runningTestsFraction([done], at(60))).toBeNull();
		expect(runningTestsFraction([test('Running', { transitions: [0] })], at(60))).toBeNull();
	});
});
