import { describe, it, expect } from 'vitest';
import { pulseCells, envToday, fmtMinutes, fmtPercent, fmtPerDay, median, failureRateSeries, deploysToday } from './pulse';
import type { DeliveryStats } from '$lib/api/delivery-stats';

const day = (deploys: number, failed: number, lead: number | null, rec: number | null, dev = deploys): DeliveryStats['days'][0] => ({
	date: '2026-12-01', deploys, failed, rolledBack: 0, leadMinutes: lead, recoverMinutes: rec, byEnv: { dev: { deploys: dev, failed: 0 }, prod: { deploys: failed, failed } }
});
const S: DeliveryStats = { now: '', envs: ['dev', 'prod'], days: [day(0, 0, null, null), day(40, 2, 60, 20), day(20, 0, 80, null)] };

describe('pulse', () => {
	it('formats compactly', () => {
		expect(fmtPerDay(38)).toBe('38');
		expect(fmtPercent(0.041)).toBe('4.1%');
		expect(fmtPercent(null)).toBe('–');
		expect(fmtMinutes(72)).toBe('1h 12m');
		expect(fmtMinutes(18)).toBe('18m');
		expect(fmtMinutes(120)).toBe('2h');
		expect(fmtMinutes(1500)).toBe('1d 1h');
	});
	it('median ignores nulls', () => { expect(median([null, 60, 80])).toBe(70); expect(median([null])).toBeNull(); });
	it('failure series is null-safe', () => { expect(failureRateSeries(S).values).toEqual([0, 0.05, 0]); });
	it('cells', () => {
		const c = pulseCells(S);
		expect(c.map((x) => x.value)).toEqual(['20', '3.3%', '1h 10m', '20m']);
		expect(c[0].series.values).toHaveLength(3);
	});
	it('env today', () => {
		const e = envToday(S);
		expect(e.map((x) => x.env)).toEqual(['dev', 'prod']);
		expect(e[0].deploys).toBe(20);
		expect(e[1].series.values).toEqual([0, 2, 0]);
		expect(deploysToday(S)).toBe(20);
	});
});
