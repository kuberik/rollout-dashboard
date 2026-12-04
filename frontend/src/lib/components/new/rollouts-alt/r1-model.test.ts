import { it, expect } from 'vitest';
import { trackFor, hourBuckets, foldOf, r1Page, CAP } from './r1-model';

it('track: below the lowest place is done, places are here, above is next', () => {
	const t = trackFor(['dev', 'staging', 'prod'], [{ tier: 'staging' }, { tier: 'staging' }]);
	expect(t.stops.map((s) => s.kind)).toEqual(['done', 'here', 'next']);
	expect(t.stops[1].n).toBe(2);
});
it('track: landed is all done; a tier the app lacks is not drawn', () => {
	expect(trackFor(['dev', 'prod'], [], true).stops.map((s) => s.kind)).toEqual(['done', 'done']);
});
it('hourBuckets: 24 bars, window edges, future and junk ignored', () => {
	const now = Date.parse('2026-12-04T12:00:00Z');
	const b = hourBuckets(['2026-12-04T11:30:00Z', '2026-12-04T11:59:00Z', '2026-12-03T12:30:00Z', '2026-12-03T11:00:00Z', '2027-01-01T00:00:00Z', null, 'x'], now);
	expect(b.length).toBe(24);
	expect(b[23]).toBe(2);
	expect(b[0]).toBe(1);
	expect(b.reduce((s, n) => s + n, 0)).toBe(3);
});
it('fold: never hides one or two rows; stress stays capped', () => {
	expect(foldOf(Array(CAP + 2).fill(0)).more).toBe(0);
	const f = foldOf(Array(1000).fill(0));
	expect(f.shown.length).toBe(CAP);
	expect(f.more).toBe(1000 - CAP);
});
for (const hs of ['incident', 'calm'] as const) {
	it(`${hs}: five constant-size tiles of 24 bars; counts equal the rows`, () => {
		const P = r1Page(hs, Date.now());
		expect(P.tiles.map((t) => t.bars.length)).toEqual([24, 24, 24, 24, 24]);
		const att = P.groups.find((g) => g.key === 'attention')?.rows.length ?? 0;
		expect(P.counts.failing + P.counts.waiting + P.counts.held).toBe(att);
		expect(P.groups.find((g) => g.key === 'landed')?.rows.length ?? 0).toBeLessThanOrEqual(CAP);
	});
}
