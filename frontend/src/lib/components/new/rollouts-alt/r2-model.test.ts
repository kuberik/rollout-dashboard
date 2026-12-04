import { it, expect } from 'vitest';
import { r2Page, countdown, shown, QUEUE_CAP, STAGE_CAP } from './r2-model';

for (const hs of ['incident', 'calm'] as const) {
	it(`${hs}: stages in pipeline order, queue capped, lead first`, () => {
		const P = r2Page(hs);
		const order = ['dev', 'test', 'staging', 'prod'];
		const idx = P.stages.map((s) => order.indexOf(s.tier));
		expect(idx).toEqual([...idx].sort((a, b) => a - b));
		expect(P.queue.rows.length).toBeLessThanOrEqual(QUEUE_CAP);
		expect(P.queue.rows.length + P.queue.more).toBe(P.queue.total);
		if (hs === 'incident') expect(P.queue.rows[0].mark).toBe('failed');
		for (const s of P.stages) {
			expect(shown(s.items).length).toBeLessThanOrEqual(Math.max(STAGE_CAP, STAGE_CAP + 1));
			const r = s.items.map((i) => ['failed', 'approval', 'held', 'deploying', 'checking'].indexOf(i.mark));
			expect(r).toEqual([...r].sort((a, b) => a - b));
		}
	});
}
it('countdown', () => {
	const t = Date.parse('2026-12-04T10:00:00Z');
	expect(countdown('2026-12-04T11:12:00Z', t)).toBe('1h 12m');
	expect(countdown('2026-12-06T22:00:00Z', t)).toBe('2d 12h');
	expect(countdown('2026-12-04T09:00:00Z', t)).toBe('now');
	expect(countdown(null, t)).toBeNull();
});
it('a fold never hides one row', () => {
	expect(shown([1, 2, 3, 4, 5, 6, 7]).length).toBe(7);
	expect(shown([1, 2, 3, 4, 5, 6, 7, 8]).length).toBe(6);
});
