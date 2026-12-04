import { it, expect } from 'vitest';
import { r6Page, activeView, viewQuery, selectedKey, moveSel, previewTrack, CAP } from './r6-model';
import { EMPTY_QUERY } from '$lib/components/filter/filter-model';
import { NOW } from '../data';

const now = NOW.getTime();
for (const hs of ['incident', 'calm'] as const) {
	it(`${hs}: view counts agree with the rows the view lists`, () => {
		const P = r6Page(hs, now, EMPTY_QUERY, null);
		expect(P.views[0].count).toBe(P.D.total);
		for (const v of P.views) {
			const q = viewQuery(v.id);
			const R = r6Page(hs, now, q.f, q.view);
			expect(R.matched, v.id).toBe(v.count);
			expect(R.views.find((x) => x.active)?.id).toBe(v.id);
		}
	});
}
it('prod and held views are real filter tokens; needs and mine ride ?view=', () => {
	expect(viewQuery('prod').f.clauses[0]).toEqual({ key: 'env', op: 'is', values: ['prod'] });
	expect(viewQuery('held').f.clauses[0].key).toBe('state');
	expect(viewQuery('mine')).toEqual({ f: EMPTY_QUERY, view: 'mine' });
	expect(activeView(null, { q: 'x', clauses: viewQuery('prod').f.clauses })).toBe('all');
});
it('selection: URL key when listed, else first; arrows clamp', () => {
	const rows = r6Page('incident', now, EMPTY_QUERY, null).rows;
	expect(selectedKey(rows, 'nope')).toBe(rows[0].key);
	expect(selectedKey(rows, rows[1].key)).toBe(rows[1].key);
	expect(moveSel(rows, rows[0].key, -1)).toBe(rows[0].key);
	expect(moveSel(rows, rows[0].key, 1)).toBe(rows[1].key);
	expect(moveSel(rows, null, 1)).toBe(rows[0].key);
});
it('cap: never more than CAP rows unless expanded', () => {
	const P = r6Page('incident', now, EMPTY_QUERY, null);
	expect(P.rows.length).toBeLessThanOrEqual(CAP + 2);
});
it('preview track marks this rollout tier as here', () => {
	const P = r6Page('incident', now, EMPTY_QUERY, null);
	for (const i of P.rows) { const t = previewTrack('incident', i); if (i.state === 'waiting' || i.state === 'held') expect(t.gateAfter).not.toBeNull(); else expect(t.stops.find((s) => s.tier === i.tier)?.kind).toBe('here'); }
});
