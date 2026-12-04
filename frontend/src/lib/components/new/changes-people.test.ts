import { it, expect } from 'vitest';
import { teamPeople, teamView, stripSplit, toggleLogin, STOP_CAP, LANDED_CAP } from './changes-people';
import { classifyChanges } from './changes-page';

for (const hs of ['incident', 'calm'] as const) {
	it(`${hs}: the whole-team list holds every team change once; people moving counts add up`, () => {
		const teamP = classifyChanges(hs).teamP;
		const v = teamView(hs, null, { stopCap: 999, landedCap: 999 });
		expect(v.stops.reduce((n, s) => n + s.rows.length, 0)).toBe(teamP.filter((p) => p.state !== 'landed').length);
		expect(v.landed.length).toBeLessThanOrEqual(teamP.filter((p) => p.state === 'landed').length);
		const people = teamPeople(hs);
		expect(people.reduce((n, p) => n + p.moving, 0)).toBe(v.moving);
	});
	it(`${hs}: a person narrows the list to their changes; capped stops fold the rest`, () => {
		for (const p of teamPeople(hs)) {
			const v = teamView(hs, p.login, { stopCap: 999 });
			expect(v.stops.flatMap((s) => s.rows).every((r) => r.who === p.login)).toBe(true);
		}
		for (const s of teamView(hs).stops) { expect(s.shown.length).toBeLessThanOrEqual(STOP_CAP); expect(s.shown.length + s.more).toBe(s.rows.length); }
		const v = teamView(hs);
		expect(v.landedShown.length).toBeLessThanOrEqual(LANDED_CAP);
	});
}
it('strip keeps the selected person visible and folds the rest', () => {
	const ps = Array.from({ length: 12 }, (_, i) => ({ login: `p${i}`, name: `P${i}`, src: null, moving: 12 - i, failing: 0, landed: 0 }));
	const s = stripSplit(ps, 'p11');
	expect(s.shown.length).toBe(8);
	expect(s.shown.some((p) => p.login === 'p11')).toBe(true);
	expect(s.shown.length + s.more.length).toBe(12);
	expect(stripSplit(ps.slice(0, 5), null).more).toEqual([]);
});
it('toggleLogin clears on a second press', () => { expect(toggleLogin(null, 'a')).toBe('a'); expect(toggleLogin('a', 'a')).toBeNull(); expect(toggleLogin('a', 'b')).toBe('b'); });
