import { describe, expect, it } from 'vitest';
import { bakeFraction, fraction } from './check-progress';

const T0 = Date.parse('2026-12-07T10:00:00Z');
const at = (s: number) => new Date(T0 + s * 1000);
const iso = (s: number) => new Date(T0 + s * 1000).toISOString();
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
	it('counts the whole elapsed: nothing is held', () => {
		const e = { bakeStartTime: iso(0), bakeHeldDuration: '1m' };
		expect(bakeFraction(e, '10m', at(150))).toBeCloseTo(150 / 600);
	});
	it('is null (unknown) without a bake time', () => {
		expect(bakeFraction({ bakeStartTime: iso(0) }, undefined, at(10))).toBeNull();
		expect(bakeFraction({ bakeStartTime: iso(0) }, '', at(10))).toBeNull();
	});
});
