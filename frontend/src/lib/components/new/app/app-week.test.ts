import { describe, expect, it } from 'vitest';
import { weekDays, weekSentence, dayLine } from './app-model';

/** ?opt=film&stats= (Luka 2026-12-04 18:36): the week's buckets and the one sentence read the SAME numbers. */
const NOW = new Date(2026, 11, 4, 18, 0).getTime();
const at = (daysAgo: number, h = 10) => new Date(2026, 11, 4 - daysAgo, h, 0).toISOString();
const end = (iso: string, min: number) => new Date(new Date(iso).getTime() + min * 60_000).toISOString();

describe('weekDays / weekSentence', () => {
	it('buckets by calendar day (today last); the sentence sums the buckets', () => {
		const a = at(0), b = at(1), c = at(6), old = at(9);
		const w = weekDays([{ history: [{ timestamp: a, bakeStatus: 'Failed' }, { timestamp: b, bakeStatus: 'Succeeded', bakeEndTime: end(b, 8) }, { timestamp: c, bakeStatus: 'Succeeded', bakeEndTime: end(c, 4) }, { timestamp: old, bakeStatus: 'Succeeded' }], rolledBack: [false, true, false, false] }], NOW);
		expect(w.days).toHaveLength(7);
		expect(w.days.map((d) => d.deploys)).toEqual([1, 0, 0, 0, 0, 1, 1]);
		expect(w.days[6].failed).toBe(1);
		expect(w.days[5].rolledBack).toBe(1);
		expect(w.deploys).toBe(3);
		expect(w.medianHealthyMs).toBe(6 * 60_000);
		expect(weekSentence(w)).toBe('3 deploys · 1 failed · 1 rolled back · healthy in 6m (median)');
		expect(dayLine(w.days[6], 'Fri')).toBe('Fri · 1 deploy · 1 failed');
	});
	it('says empty cases in words, never a dash', () => {
		expect(weekSentence({ deploys: 0, failed: 0, rolledBack: 0, medianHealthyMs: null })).toBe('No deploys in 7 days');
		expect(weekSentence({ deploys: 4, failed: 0, rolledBack: 0, medianHealthyMs: null })).toBe('4 deploys · none failed · healthy time not measured yet');
	});
});

import { niceTicks, weekWindows } from './app-model';
describe('weekWindows / niceTicks (stats=bars2|spark2)', () => {
	it('28 six-hour windows whose sums equal the week; future windows are marked, not zero', () => {
		const ts = at(0, 9), ts2 = at(3, 20);
		const w = weekWindows([{ history: [{ timestamp: ts, bakeStatus: 'Failed' }, { timestamp: ts2, bakeStatus: 'Succeeded' }], rolledBack: [false, true] }], NOW, 6);
		expect(w).toHaveLength(28);
		expect(w.reduce((a, x) => a + x.deploys, 0)).toBe(2);
		expect(w[25]).toMatchObject({ deploys: 1, failed: 1 });
		expect(w[15]).toMatchObject({ deploys: 1, rolledBack: 1 });
		expect(w[27].future).toBe(true);
	});
	it('ticks are 0, a round middle and a round top at or above the busiest window', () => {
		expect(niceTicks(6)).toEqual([0, 3, 6]);
		expect(niceTicks(7)).toEqual([0, 4, 8]);
		expect(niceTicks(43)).toEqual([0, 25, 50]);
		expect(niceTicks(111)).toEqual([0, 60, 120]);
		expect(niceTicks(0)).toEqual([0, 1]);
	});
});
