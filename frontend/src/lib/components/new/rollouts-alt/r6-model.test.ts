import { it, expect } from 'vitest';
import { r6Page, activeView, viewQuery, selectedKey, moveSel, previewTrack, parseR6, r6Params, CAP } from './r6-model';
import { EMPTY_QUERY } from '$lib/components/filter/filter-model';
import { NOW } from '../data';

const now = NOW.getTime();
for (const hs of ['incident', 'calm'] as const) {
	it(`${hs}: view counts agree with the rows the view lists`, () => {
		const P = r6Page(hs, now, EMPTY_QUERY);
		expect(P.views[0].count).toBe(P.D.total);
		for (const v of P.views) {
			const R = r6Page(hs, now, viewQuery(v.id));
			expect(R.matched, v.id).toBe(v.count);
			expect(R.views.find((x) => x.active)?.id).toBe(v.id);
		}
	});
}
it('every saved view is a real token in the bar, and the URL round-trips it', () => {
	expect(viewQuery('failing').clauses[0]).toEqual({ key: 'state', op: 'is', values: ['failing'] });
	expect(viewQuery('held').clauses[0].key).toBe('state');
	expect(viewQuery('needs').clauses[0]).toEqual({ key: 'needs', op: 'is', values: ['you'] });
	expect(viewQuery('mine').clauses[0]).toEqual({ key: 'by', op: 'is', values: ['me'] });
	for (const id of ['needs', 'failing', 'mine', 'held'] as const) {
		const back = parseR6(r6Params(new URLSearchParams(), viewQuery(id)));
		expect(activeView(back)).toBe(id);
	}
	expect(activeView({ q: 'x', clauses: viewQuery('held').clauses })).toBeNull();
	expect(activeView(EMPTY_QUERY)).toBe('all');
});
it('selection: URL key when listed, else first; arrows clamp', () => {
	const rows = r6Page('incident', now, EMPTY_QUERY).rows;
	expect(selectedKey(rows, 'nope')).toBe(rows[0].key);
	expect(selectedKey(rows, rows[1].key)).toBe(rows[1].key);
	expect(moveSel(rows, rows[0].key, -1)).toBe(rows[0].key);
	expect(moveSel(rows, rows[0].key, 1)).toBe(rows[1].key);
	expect(moveSel(rows, null, 1)).toBe(rows[0].key);
});
it('cap: never more than CAP rows unless expanded', () => {
	const P = r6Page('incident', now, EMPTY_QUERY);
	expect(P.rows.length).toBeLessThanOrEqual(CAP + 2);
});
it('preview track marks this rollout tier as here', () => {
	const P = r6Page('incident', now, EMPTY_QUERY);
	for (const i of P.rows) { const t = previewTrack('incident', i); if (i.state === 'waiting' || i.state === 'held') expect(t.gateAfter).not.toBeNull(); else expect(t.stops.find((s) => s.tier === i.tier)?.kind).toBe('here'); }
});
it('Needs you is Home\'s asks: same count, same rollouts', async () => {
	const { asksOf } = await import('../home-page');
	for (const hs of ['incident', 'calm'] as const) {
		const P = r6Page(hs, now, viewQuery('needs'));
		const asks = new Set(asksOf(hs).map((a) => a.row.href));
		expect(P.matched).toBe(asks.size);
		expect(new Set(P.rows.map((r) => r.href))).toEqual(asks);
	}
});
it('Held counts exactly the rows drawn with the held mark (a held ask files under Waiting with the ask mark)', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const P = r6Page(hs, now, viewQuery('held'));
		expect(P.rows.every((r) => r.mark === 'held')).toBe(true);
		expect(P.matched).toBe(P.all.filter((i) => i.mark === 'held').length);
	}
});
