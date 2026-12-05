import { describe, it, expect } from 'vitest';
import { pulseFacts, hasLead, sinceNote, pulseCells, envToday, fmtMinutes, fmtPercent, fmtPerDay, median, failureRateSeries, leadSeries, deploysToday, barHeights, dayBuckets } from './pulse';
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
	it('failure series: a day with no deploys is null, not 0', () => { expect(failureRateSeries(S).values).toEqual([null, 0.05, 0]); });
	it('lead series keeps null (no null to 0 coercion)', () => { expect(leadSeries({ ...S, days: [day(1, 0, null, null), day(1, 0, 5, null)] }).values).toEqual([null, 5]); });
	it('cells: three, each names its window', () => {
		const c = pulseCells(S);
		expect(c.map((x) => x.key)).toEqual(['failure', 'lead', 'recover']);
		expect(c.map((x) => x.value)).toEqual(['3.3%', '1h 10m', '20m']);
		expect(c.map((x) => x.window)).toEqual(['3 days', '3-day median', '3-day median']);
		expect(c.every((x) => x.series.values.length === 3)).toBe(true);
	});
	it('env today', () => {
		const e = envToday(S);
		expect(e.map((x) => x.env)).toEqual(['dev', 'prod']);
		expect(e[0].deploys).toBe(20);
		expect(e[1].series.values).toEqual([0, 2, 0]);
		expect(deploysToday(S)).toBe(20);
	});
	it('MiniBars: a null or 0 day yields no bar (no stub, no sliver); others are 2..height', () => {
		const h = barHeights([null, 0, 5, 10, undefined as unknown as null, Number.NaN], 40);
		expect(h[0]).toBeNull();
		expect(h[1]).toBeNull();
		expect(h[4]).toBeNull();
		expect(h[5]).toBeNull();
		expect(h[3]).toBe(40);
		expect(h[2]).toBe(20);
		expect(barHeights([0, 0], 32)).toEqual([null, null]);
		expect(barHeights([0.001, 1000], 32)[0]).toBe(2);
	});
	it('the number said three times is one: rollup, chips, last bucket', () => {
		const T: DeliveryStats = { now: '', envs: ['dev', 'prod'], days: [day(9, 0, 1, null), { ...day(0, 3, 1, null), deploys: 7, byEnv: { dev: { deploys: 3, failed: 0 }, prod: { deploys: 4, failed: 3 } } }] };
		expect(dayBuckets(T).at(-1)?.count).toBe(deploysToday(T));
		expect(envToday(T).reduce((n, e) => n + e.deploys, 0)).toBe(deploysToday(T));
		expect(dayBuckets(T)).toHaveLength(2);
		expect(dayBuckets(T)[0].endMs).toBeGreaterThan(dayBuckets(T)[0].startMs);
	});
});

describe('real route: omitted lead time, partial window', () => {
	const noLead: DeliveryStats = { ...S, days: S.days.map(({ leadMinutes: _l, ...d }) => d) };
	it('lead time absent on every day: its cell and fact are hidden, not dashed', () => {
		expect(hasLead(noLead)).toBe(false);
		expect(pulseCells(noLead).map((x) => x.key)).toEqual(['failure', 'recover']);
		expect(pulseFacts(noLead).map((x) => x.key)).toEqual(['deploys', 'failure']);
		expect(hasLead(S)).toBe(true);
	});
	it('a window shorter than 7 days reads "since <date>", a full one says nothing', () => {
		const first = Date.parse('2026-12-03T00:00:00Z');
		const short = { ...S, days: S.days.map((d) => ({ ...d, startMs: first })), from: '2026-12-03T08:00:00Z', to: '2026-12-05T10:00:00Z' };
		/* a full 7-day request: from is the first day's start, the span is 6.4 days, and that is NOT partial */
		expect(sinceNote({ ...short, from: '2026-12-03T00:00:00Z' }, 'UTC')).toBeNull();
		expect(sinceNote(short, 'UTC')).toBe('since 3 Dec');
		expect(pulseCells(short, 'UTC').every((x) => x.window === 'since 3 Dec')).toBe(true);
		expect(sinceNote({ ...S, from: '2026-11-28T00:00:00Z', to: '2026-12-05T10:00:00Z' }, 'UTC')).toBeNull();
		expect(sinceNote(S, 'UTC')).toBeNull();
	});
});
