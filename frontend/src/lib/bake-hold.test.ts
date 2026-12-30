import { describe, it, expect } from 'vitest';
import { bakeElapsedMs } from './bake-hold';
import { computeBakeProgress } from './view-models/bake-progress';

const now = new Date('2026-01-01T12:10:00Z');
const start = '2026-01-01T12:00:00Z';

describe('the bake clock', () => {
	it('absent fields change nothing', () => {
		expect(bakeElapsedMs({ bakeStartTime: start }, now)).toBe(600_000);
	});
	it('what an older controller left on an entry is ignored', () => {
		const e = { bakeStartTime: start, bakeHeldDuration: '1m30s', bakeHoldStartTime: '2026-01-01T12:05:00Z' };
		expect(bakeElapsedMs(e, now)).toBe(600_000);
	});
	it('computeBakeProgress runs on whatever an older controller left on the entry', () => {
		const p = computeBakeProgress(start, '20m', now, { bakeHoldStartTime: '2026-01-01T12:05:00Z' });
		expect(p).toMatchObject({ elapsedMs: 600_000, totalMs: 1_200_000 });
	});
});
