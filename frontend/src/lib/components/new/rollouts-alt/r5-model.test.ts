import { it, expect } from 'vitest';
import { parseView, envGroups, rollup, cap } from './r5-model';
import { dirPage } from './dir-model';
import { EMPTY_QUERY } from '$lib/components/filter/filter-model';
import { NOW } from '../data';

const now = NOW.getTime();
it('parseView: known values, anything else is list', () => {
	expect(parseView(new URLSearchParams('view=envs'))).toBe('envs');
	expect(parseView(new URLSearchParams('view=cards'))).toBe('cards');
	expect(parseView(new URLSearchParams('view=x'))).toBe('list');
	expect(parseView(new URLSearchParams(''))).toBe('list');
});
it('envGroups: every shown rollout once, pipeline order, counts agree', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const D = dirPage(hs, now, EMPTY_QUERY);
		const G = envGroups(D.shown);
		expect(G.reduce((n, g) => n + g.items.length, 0)).toBe(D.shown.length);
		const order = ['dev', 'test', 'staging', 'prod'];
		const known = G.map((g) => order.indexOf(g.tier)).filter((i) => i >= 0);
		expect(known).toEqual([...known].sort((a, b) => a - b));
		for (const g of G) expect(g.failing).toBe(g.items.filter((i) => i.state === 'failing').length);
	}
});
it('envGroups follows the filter (same set as List)', () => {
	const D = dirPage('incident', now, { ...EMPTY_QUERY, q: dirPage('incident', now, EMPTY_QUERY).all[0].name });
	expect(envGroups(D.shown).reduce((n, g) => n + g.items.length, 0)).toBe(D.shown.length);
});
it('rollup words and cap never hide a single row', () => {
	expect(rollup(12, 1)).toBe('12 rollouts · 1 failing');
	expect(rollup(1, 0)).toBe('1 rollout');
	expect(cap([1, 2, 3], 2, false).more).toBe(0);
	expect(cap([1, 2, 3, 4], 2, false)).toEqual({ shown: [1, 2], more: 2 });
	expect(cap([1, 2, 3, 4], 2, true).shown.length).toBe(4);
});
