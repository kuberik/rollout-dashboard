import { describe, expect, it } from 'vitest';
import { windowLine } from './app-model';

/** Luka 2026-12-05 21:08 ("a bit weird how time is displayed on hover"): a window reads "Thu 4 Dec, 06:00–12:00 · 3 deploys · 1 failed" */
describe('bars2 hover line', () => {
	it('day and date, a comma, the 24-hour window, then the facts', () => {
		const w = { startMs: 0, endMs: 0, deploys: 3, failed: 1, rolledBack: 0, future: false };
		expect(windowLine(w, 'Thu 4 Dec', '06:00', '12:00')).toBe('Thu 4 Dec, 06:00–12:00 · 3 deploys · 1 failed');
		expect(windowLine({ ...w, deploys: 0, failed: 0 }, 'Thu 4 Dec', '18:00', 'midnight')).toBe('Thu 4 Dec, 18:00–midnight · no deploys');
	});
});
