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

import { r6Base, r6Filter, r6Matches, wordsOf, placesOf, stateWord, reasonOf } from './r6-model';
it('free text is word-AND over name, env and region', () => {
	const B = r6Base('incident', now);
	const withPlace = B.all.find((i) => i.place && i.tier === 'prod') ?? B.all.find((i) => i.place)!;
	expect(withPlace, 'fixture has a rollout with a region').toBeTruthy();
	const both = `${withPlace.name} ${withPlace.place}`;
	const R = r6Filter(B, { q: both, clauses: [] });
	expect(R.rows.some((r) => r.key === withPlace.key)).toBe(true);
	expect(R.rows.every((r) => r6Matches(r, { q: both, clauses: [] }, B.defs))).toBe(true);
	const tierQ = `${withPlace.name.slice(0, 5)} ${withPlace.tier}`;
	expect(r6Filter(B, { q: tierQ, clauses: [] }).rows.some((r) => r.key === withPlace.key)).toBe(true);
	expect(r6Filter(B, { q: `${withPlace.name} zzzz-nope`, clauses: [] }).matched).toBe(0);
	expect(wordsOf('  checkout-api   us-east-1 ')).toEqual(['checkout-api', 'us-east-1']);
});
it('words match the literal spec cases on a synthetic item', () => {
	const B = r6Base('incident', now);
	const base = B.all[0]!;
	const it1 = { ...base, name: 'checkout-api', tier: 'prod', place: 'us-east-1', ns: 'shop', version: 'v1' };
	for (const q of ['checkout-api us-east-1', 'checkout prod', 'prod checkout', 'US-EAST-1 checkout-api']) expect(r6Matches(it1, { q, clauses: [] }, B.defs), q).toBe(true);
	expect(r6Matches(it1, { q: 'checkout staging', clauses: [] }, B.defs)).toBe(false);
});
it('sel beyond the cap raises the limit to include it', () => {
	const B = r6Base('incident', now);
	if (B.all.length <= CAP + 3) return; // fixture too small to need a cap
	const far = B.all[CAP + 1]!;
	const R = r6Filter(B, EMPTY_QUERY, CAP, far.key);
	expect(R.rows.some((r) => r.key === far.key)).toBe(true);
	expect(r6Filter(B, EMPTY_QUERY, CAP, null).rows.some((r) => r.key === far.key)).toBe(false);
});
it('sel beyond the cap, built from a long synthetic list', () => {
	const B0 = r6Base('incident', now);
	const many = Array.from({ length: 200 }, (_, i) => ({ ...B0.all[0]!, key: `k${i}`, name: `app-${i}` }));
	const B = { ...B0, all: many };
	expect(r6Filter(B, EMPTY_QUERY, CAP, null).rows).toHaveLength(CAP);
	const R = r6Filter(B, EMPTY_QUERY, CAP, 'k120');
	expect(R.rows).toHaveLength(121);
	expect(R.rows.at(-1)!.key).toBe('k120');
	expect(R.more).toBe(79);
});
it('preselect: the top needs-you row, else the first', () => {
	const rows = r6Page('incident', now, EMPTY_QUERY).rows;
	const asks = new Set([rows[2]!.href]);
	expect(selectedKey(rows, null, asks)).toBe(rows[2]!.key);
	expect(selectedKey(rows, null, new Set())).toBe(rows[0]!.key);
});
it('state word is one word; reason only for failing / waiting', () => {
	for (const i of r6Page('incident', now, EMPTY_QUERY).rows) {
		if (i.state === 'held') expect(stateWord(i)).toBe('Held');
		expect(stateWord(i)).not.toContain(' · ');
		if (i.state !== 'failing' && i.state !== 'waiting') expect(reasonOf(i)).toBe('');
	}
});
it('places: one mark per wave, k of N', () => {
	const node = (state: string, wave: number | null) => ({ state, card: { wave } });
	const w = placesOf({ byTier: { prod: [node('newest', 1), node('newest', 1), node('behind', 2), node('none', 3), node('checking', 3), node('newest', 3)] } }, 'prod')!;
	expect(w.marks).toHaveLength(3);
	expect(w.n).toBe(6);
	expect(w.k).toBe(4);
	expect(placesOf({ byTier: {} }, 'dev')).toBeNull();
	expect(placesOf({ byTier: { dev: [node('newest', null)] } }, 'dev')).toBeNull();
});

it('?cluster= round-trips and the bar always has the cluster facet', () => {
	const f = parseR6(new URLSearchParams('cluster=x'));
	expect(f.clauses).toEqual([{ key: 'cluster', op: 'is', values: ['x'] }]);
	expect(r6Params(new URLSearchParams(), f).get('cluster')).toBe('x');
	expect(r6Base('calm', now).defs.some((d) => d.key === 'cluster')).toBe(true);
});
