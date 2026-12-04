import { it, expect } from 'vitest';
import { dirPage, dirItems } from './dir-model';
import { rolloutsList } from '../rollouts-page';
import { EMPTY_QUERY } from '$lib/components/filter/filter-model';
import { NOW } from '../data';

const now = NOW.getTime();
it('one item per rollout: banner lead + every group row + every place at rest, no duplicates', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const P = rolloutsList(hs);
		const items = dirItems(hs, now);
		const n = (P.banner ? 1 : 0) + P.groups.reduce((a, g) => a + g.rows.length, 0) + P.rest.length;
		expect(items.length).toBe(n);
		expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
		for (const i of items) { expect(i.spark.length).toBe(7); expect(i.name).toBeTruthy(); expect(i.tier).toBeTruthy(); }
	}
});
it('state counts sum to the total and agree with the current page groups', () => {
	const D = dirPage('incident', now, EMPTY_QUERY);
	const sum = Object.values(D.counts.state).reduce((a, b) => a + b, 0);
	expect(sum).toBe(D.total);
	const P = rolloutsList('incident');
	expect(D.counts.state.rest).toBe(P.rest.length);
	expect(D.counts.state.failing).toBe((P.banner ? 1 : 0) + (P.groups.find((g) => g.key === 'failing')?.rows.length ?? 0));
});
it('search narrows by name; state filter by state; trouble sorts first', () => {
	const D = dirPage('incident', now, EMPTY_QUERY);
	const name = D.all[0].name;
	const S = dirPage('incident', now, { ...EMPTY_QUERY, q: name });
	expect(S.shown.length).toBeGreaterThan(0);
	expect(S.shown.every((i) => i.name.includes(name) || i.ns.includes(name) || i.version.includes(name))).toBe(true);
	const R = dirPage('incident', now, { ...EMPTY_QUERY, clauses: [{ key: 'state', op: 'is', values: ['rest'] }] } as never);
	expect(R.shown.every((i) => i.state === 'rest')).toBe(true);
	const ranks = D.shown.map((i) => ['failing', 'waiting', 'held', 'progress', 'rest'].indexOf(i.state));
	expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
});
