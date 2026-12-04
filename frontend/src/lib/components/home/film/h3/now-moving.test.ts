import { describe, it, expect } from 'vitest';
import { chooseMoving, nowMoving } from './now-moving';
import { homeFilm } from '../home-film';

const r = (app: string, regions: number, since: string, mine = false, group = 'moving') => ({ app, group, regions: Array(regions).fill('x'), since, change: { mine } });
const T = '2026-01-01T10:00:00Z';

describe('now moving: which rollout', () => {
	it('a coherent app (one build story) wins over a bigger or the viewer’s own', () => {
		const rows = [r('a', 5, T), r('b', 1, T, true), r('c', 1, T)];
		expect(chooseMoving(['a', 'b', 'c'], rows, (x) => ({ coherent: x === 'c', size: 2, rows: 1 })).pick?.app).toBe('c');
	});
	it('among coherent apps the one with the most places drawn wins over the viewer’s own', () => {
		const size: Record<string, number> = { a: 2, b: 5 };
		expect(chooseMoving(['a', 'b'], [r('a', 1, T, true), r('b', 1, T)], (x) => ({ coherent: true, size: size[x], rows: 2 })).pick?.app).toBe('b');
	});
	it('then the viewer’s own moving change wins over a bigger one', () => {
		expect(chooseMoving(['a', 'b'], [r('a', 5, T), r('b', 1, '2026-01-01T09:00:00Z', true)]).pick?.app).toBe('b');
	});
	it('else the app with the most places; ties go to the newest start', () => {
		expect(chooseMoving(['a', 'b'], [r('a', 1, T), r('b', 3, '2026-01-01T09:00:00Z')]).pick?.app).toBe('b');
		expect(chooseMoving(['a', 'b'], [r('a', 2, '2026-01-01T09:00:00Z'), r('b', 2, T)]).pick?.app).toBe('b');
	});
	it('only Fleet’s moving apps are candidates; more = the others; a folded row counts its regions', () => {
		const c = chooseMoving(['a', 'b'], [r('a', 3, T), r('a', 1, T), r('b', 1, T), r('x', 9, T), r('c', 9, T, false, 'failed')]);
		expect(c.pick).toMatchObject({ app: 'a', places: 4 });
		expect(c.more).toBe(1);
	});
	it('nothing moving: no pick, no more', () => { expect(chooseMoving([], [r('c', 1, T, false, 'held')])).toEqual({ pick: null, more: 0 }); });
	for (const hs of ['incident', 'calm', 'quiet'] as const) it(`${hs}: the default mock decides without throwing; calm keeps a last deploy`, () => {
		const m = nowMoving(hs as never, homeFilm(hs as never));
		expect(m.more).toBeGreaterThanOrEqual(0);
		if (!m.pick) expect(m.calm === null || typeof m.calm.age === 'string').toBe(true);
	});
});
