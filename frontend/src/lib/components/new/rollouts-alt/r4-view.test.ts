import { it, expect } from 'vitest';
import { dirPage } from './dir-model';
import { sections, sectionTotals, parseGroup, parseSort, viewParams, toggleState, toggleEnv, isOn } from './dir-view';
import { EMPTY_QUERY } from '$lib/components/filter/filter-model';
import { NOW } from '../data';

const now = NOW.getTime();
const all = dirPage('incident', now, EMPTY_QUERY).all;
it('URL group/sort parse with safe defaults and round-trip', () => {
	expect(parseGroup(new URLSearchParams('group=env'))).toBe('env');
	expect(parseGroup(new URLSearchParams('group=zzz'))).toBe('none');
	expect(parseSort(new URLSearchParams('sort=name'))).toBe('name');
	expect(viewParams(new URLSearchParams('q=a'), 'none', 'state').toString()).toBe('q=a');
	expect(viewParams(new URLSearchParams(), 'ns', 'recent').toString()).toBe('group=ns&sort=recent');
});
it('chips write the same tokens the bar writes and toggle off again', () => {
	const f = toggleState(EMPTY_QUERY, 'held');
	expect(f.clauses).toEqual([{ key: 'state', op: 'is', values: ['held'] }]);
	expect(isOn(f, 'state', 'held')).toBe(true);
	expect(toggleState(f, 'held').clauses).toEqual([]);
	expect(toggleEnv(EMPTY_QUERY, 'PROD').clauses[0].values).toEqual(['prod']);
});
it('sections: none is one headerless section; env is pipeline ordered; every item once', () => {
	const n = sections(all, 'none', 'state');
	expect(n.sections.length).toBe(1);
	const e = sections(all, 'env', 'name', 1000);
	expect(e.sections.reduce((a, s) => a + s.items.length, 0)).toBe(all.length);
	const tot = sectionTotals(all, 'env');
	for (const s of e.sections) expect(tot.get(s.label)).toBe(s.items.length);
	const ns = sections(all, 'ns', 'name', 1000);
	expect(ns.sections.map((s) => s.label)).toEqual([...ns.sections.map((s) => s.label)].sort((a, b) => a.localeCompare(b)));
});
it('cap cuts the list, not the counts', () => {
	const c = sections(all, 'env', 'state', 3);
	expect(c.shown).toBe(3);
	expect(c.sections.reduce((a, s) => a + s.items.length, 0)).toBe(3);
});
