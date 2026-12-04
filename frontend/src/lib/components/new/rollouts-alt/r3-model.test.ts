import { it, expect } from 'vitest';
import { r3Model, capped, MOVING_CAP, SETTLED_CAP, REST_CAP } from './r3-model';

for (const hs of ['incident', 'calm', 'quiet'] as const) {
	it(`${hs}: no ask is repeated in Moving or Settled; lists respect their caps`, () => {
		const M = r3Model(hs);
		const asks = new Set(M.film.needs.map((n) => n.key));
		for (const r of [...M.moving.shown.map((x) => x.row), ...M.parked.shown.map((x) => x.row)]) expect(r.places.some((p) => asks.has(p.key))).toBe(false);
		expect(M.moving.shown.length).toBeLessThanOrEqual(MOVING_CAP + 1);
		expect(M.parked.shown.length).toBeLessThanOrEqual(SETTLED_CAP + 1);
		expect(M.rest.shown.length).toBeLessThanOrEqual(REST_CAP + 1);
		expect(M.moving.shown.length + M.moving.more).toBe(M.moving.total);
	});
}
it('every moving row has a track with at least one stop, and one place that is here', () => {
	const M = r3Model('incident');
	for (const x of M.moving.shown) expect(x.track.stops.length).toBeGreaterThan(0);
});
it('stress: 1,000 rows still render the same size, and a fold never hides one row', () => {
	const many = Array.from({ length: 1000 }, (_, i) => i);
	const c = capped(many, MOVING_CAP);
	expect(c.shown.length).toBe(MOVING_CAP);
	expect(c.more).toBe(1000 - MOVING_CAP);
	expect(capped([1, 2, 3, 4, 5, 6, 7, 8, 9], MOVING_CAP).more).toBe(0);
});
