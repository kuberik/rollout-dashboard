import { describe, it, expect } from 'vitest';
import { chooseMoving, placesRollup, nowMoving } from './now-moving';
import { homeFilm } from '../home-film';

const r = (app: string, regions: number, since: string, mine = false, group = 'moving') => ({ app, group, regions: Array(regions).fill('x'), since, change: { mine } });

describe('now moving: which rollout', () => {
	it('the viewer’s own moving change wins over a bigger one', () => {
		expect(chooseMoving([r('a', 5, '2026-01-01T10:00:00Z'), r('b', 1, '2026-01-01T09:00:00Z', true)]).pick?.app).toBe('b');
	});
	it('else the app with the most places; ties go to the newest start', () => {
		expect(chooseMoving([r('a', 1, '2026-01-01T10:00:00Z'), r('b', 3, '2026-01-01T09:00:00Z')]).pick?.app).toBe('b');
		expect(chooseMoving([r('a', 2, '2026-01-01T09:00:00Z'), r('b', 2, '2026-01-01T10:00:00Z')]).pick?.app).toBe('b');
	});
	it('counts the other moving apps; ignores rows that do not move; a folded row counts its regions', () => {
		const c = chooseMoving([r('a', 3, '2026-01-01T10:00:00Z'), r('a', 1, '2026-01-01T10:00:00Z'), r('b', 1, '2026-01-01T10:00:00Z'), r('c', 9, '2026-01-01T10:00:00Z', false, 'failed')]);
		expect(c.pick).toMatchObject({ app: 'a', places: 4 });
		expect(c.more).toBe(1);
	});
	it('nothing moving: no pick', () => { expect(chooseMoving([r('c', 1, '2026-01-01T10:00:00Z', false, 'held')])).toEqual({ pick: null, more: 0 }); });
	it('parses the Stages rollup', () => {
		expect(placesRollup('4 of 7 places on 4.46.0 · 1 checking')).toEqual({ n: 4, m: 7, build: '4.46.0' });
		expect(placesRollup('No releases yet')).toBeNull();
	});
	for (const hs of ['incident', 'calm', 'quiet'] as const) it(`${hs}: the default mock decides without throwing`, () => {
		const m = nowMoving(hs as never, homeFilm(hs as never));
		expect(m.more).toBeGreaterThanOrEqual(0);
		if (!m.pick) expect(m.calm === null || typeof m.calm.age === 'string').toBe(true);
	});
});
