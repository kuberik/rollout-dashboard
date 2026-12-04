import { it, expect } from 'vitest';
import { allChanges, legacyScope, capRows, changesRollup, STOP_CAP } from './changes-scope';
import { plumbOf, STOPS } from './changes-plumb';
import { classifyChanges } from './changes-page';

for (const hs of ['incident', 'calm'] as const) {
	it(`${hs}: everyone's list is mine (plumbOf) plus the others' in-flight changes`, () => {
		const all = allChanges(hs);
		const teamN = classifyChanges(hs).teamP.filter((p) => p.state !== 'landed').length;
		expect(all.total).toBe(plumbOf(hs).total + teamN);
		expect(all.stops.map((s) => s.col)).toEqual([...STOPS]);
		expect(all.landed.length).toBeGreaterThanOrEqual(plumbOf(hs).landed.length);
	});
	it(`${hs}: author=me keeps exactly the viewer's rows; pinMine puts them first in a stop`, () => {
		const me = allChanges(hs, (c) => c.author === 'me');
		expect(me.total).toBe(plumbOf(hs).total);
		expect(me.stops.flatMap((s) => s.rows).every((r) => r.mine)).toBe(true);
		for (const s of allChanges(hs, undefined, { pinMine: true }).stops) {
			const live = s.rows.filter((r) => !r.rest);
			const firstOther = live.findIndex((r) => !r.mine);
			if (firstOther >= 0) expect(live.slice(firstOther).some((r) => r.mine)).toBe(false);
		}
	});
}
it('legacy ?scope= links: mine becomes author=me, team / all just drop the param', () => {
	expect(legacyScope(new URLSearchParams('q=a'))).toBeNull();
	expect(legacyScope(new URLSearchParams('scope=mine&q=a'))!.toString()).toBe('q=a&author=me');
	expect(legacyScope(new URLSearchParams('scope=team'))!.toString()).toBe('');
	expect(legacyScope(new URLSearchParams('scope=all&repo=x'))!.toString()).toBe('repo=x');
});
it('bounded per stop, folds open whole batches', () => {
	const rows = Array.from({ length: 23 }, (_, i) => i);
	expect(capRows(rows)).toEqual({ shown: rows.slice(0, STOP_CAP), more: 23 - STOP_CAP });
	expect(capRows(rows, 1).shown.length).toBe(STOP_CAP * 2);
	expect(capRows(rows, 9).more).toBe(0);
});
it('the rollup names the unit', () => {
	expect(changesRollup({ total: 1, people: 0 })).toEqual(['1 change']);
	expect(changesRollup({ total: 7, people: 3 })).toEqual(['7 changes', '3 people']);
});
