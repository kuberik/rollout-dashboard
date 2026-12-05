import { it, expect } from 'vitest';
import { earlierLanded, earlierBound, inFlightHeight, EARLIER_MAX } from './changes-landed';
import { plumbOf } from './changes-plumb';

it('earlier rows are landed changes older than a day, newest first, none of today\'s', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const e = earlierLanded(hs);
		const today = new Set(plumbOf(hs).landed.slice(0, plumbOf(hs).landedToday).map((l) => l.key));
		expect(e.some((x) => today.has(x.key))).toBe(false);
		for (let i = 1; i < e.length; i++) expect(e[i - 1].at).toBeGreaterThanOrEqual(e[i].at);
		expect(new Set(e.map((x) => x.key)).size).toBe(e.length);
	}
});
it('the bound fills In flight\'s height with 56px rows, never above 12 or the rows available', () => {
	const h = inFlightHeight([1, 2, 0, 3, 1], 4); // In flight: 7 live + 4 at rest
	expect(h).toBe(47 + 12 + (40 + 56) + (40 + 112) + 24 + (40 + 168) + (40 + 56) + 4 * 4 + 53 + 4 * 56 + 4);
	const n = earlierBound({ todayRows: 3, stopRows: [1, 2, 0, 3, 1], restRows: 4, available: 99 });
	expect(n).toBeGreaterThan(0);
	expect(n).toBeLessThanOrEqual(EARLIER_MAX);
	const landedH = 47 + 8 + 3 * 56 + 45 + n * 56;
	expect(landedH).toBeLessThanOrEqual(h);
	expect(h - landedH).toBeLessThan(56); // ends level: less than one row of slack
	expect(earlierBound({ todayRows: 3, stopRows: [1, 2, 0, 3, 1], restRows: 4, available: 2 })).toBe(2);
	expect(earlierBound({ todayRows: 3, stopRows: [30], restRows: 0, available: 99 })).toBe(EARLIER_MAX);
});
it('In flight shorter than today\'s rows: no earlier rows, no stretch', () => {
	expect(earlierBound({ todayRows: 6, stopRows: [1, 0, 0, 0, 1], restRows: 0, available: 9 })).toBe(0);
});
it('a stacked layout shows at most `fixed`', () => {
	expect(earlierBound({ todayRows: 2, stopRows: [9], restRows: 5, available: 9, fixed: 3 })).toBe(3);
});

{
	it('r2d: a closed At rest fold leaves its rows out of In flight height', async () => {
		const { inFlightHeight, REST_FOLD_PX, ROW_PX, REST_TAIL_PX } = await import('./changes-landed');
		const open = inFlightHeight([2, 0], 3, true);
		const closed = inFlightHeight([2, 0], 3, false);
		expect(open - closed).toBe(3 * ROW_PX + REST_TAIL_PX);
		expect(closed - inFlightHeight([2, 0], 0)).toBe(REST_FOLD_PX);
	});
}
