import { it, expect, describe } from 'vitest';
import { allChanges, legacyScope, withMineDefault, hasExplicitQuery, capRows, changesRollup, STOP_CAP } from './changes-scope';
import { plumbOf, STOPS } from './changes-plumb';
import { classifyChanges } from './changes-page';

for (const hs of ['incident', 'calm'] as const) {
	it(`${hs}: everyone's list is mine (plumbOf) plus every other in-flight change (the team's and the ones waiting on me that others wrote)`, () => {
		const all = allChanges(hs);
		const { mineP, teamP } = classifyChanges(hs);
		const teamN = [...teamP, ...mineP.filter((p) => !p.authored)].filter((p) => p.state !== 'landed').length;
		/* the resting ones (deployed, nothing moving) are not on the page: everyone's list is the in-flight ones only */
		expect(all.total).toBeLessThanOrEqual(plumbOf(hs).total + teamN);
		expect('rest' in all).toBe(false);
		expect(all.stops.flatMap((s) => s.rows).every((r) => !r.rest)).toBe(true);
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
	const row = (state: string, recovered = false) => ({ state, recovered }) as any;
	expect(changesRollup({ total: 1, stops: [{ col: 'dev', rows: [row('checking')] }], landed: [] } as any)).toEqual(['1 change']);
	expect(changesRollup({ total: 3, stops: [{ col: 'prod', rows: [row('failed'), row('failed', true), row('checking')] }], landed: [{}, {}] } as any)).toEqual([{ text: '1 failing', ink: 'danger' }, '5 changes']);
});

import { PRESETS, presetActive, togglePreset, presetCounts, stateFacet } from './changes-scope';
it('quick filters: a preset is only a query token; pressing it again takes the token out', () => {
	const mine = PRESETS.find((p) => p.id === 'mine')!;
	const failing = PRESETS.find((p) => p.id === 'failing')!;
	let f = { q: '', clauses: [] as { key: string; op: 'is' | 'not'; values: string[] }[] };
	f = togglePreset(f, mine);
	expect(f.clauses).toEqual([{ key: 'author', op: 'is', values: ['me'] }]);
	expect(presetActive(f, mine)).toBe(true);
	f = togglePreset(f, failing);
	expect(presetActive(f, failing) && presetActive(f, mine)).toBe(true);
	f = togglePreset(f, mine);
	expect(f.clauses).toEqual([{ key: 'state', op: 'is', values: ['failing'] }]);
	expect(PRESETS.length).toBeLessThanOrEqual(5);
});
it('quick filters: counts and one state word per row', () => {
	expect(stateFacet({ state: 'failed', col: 'prod' })).toBe('failing');
	expect(stateFacet({ state: 'failed', recovered: true, col: 'prod' })).toBe('failed');
	expect(stateFacet({ state: 'approval-yours', col: 'prod' })).toBe('waiting');
	expect(stateFacet({ state: 'checking', col: 'merged' })).toBe('queued');
	const c = presetCounts([{ repo: 'a', ref: '#1', title: 't', author: 'me', state: 'failing', env: 'prod' }, { repo: 'a', ref: '#2', title: 'u', author: 'Nick Keller', state: 'landed', landed: 'today' }]);
	expect(c).toEqual({ mine: 1, failing: 1, waiting: 0, prod: 1, today: 1 });
});

describe('plain /changes opens on Mine', () => {
	const qs = (s: string) => new URLSearchParams(s);
	it('adds author=me when connected and the address has no query', () => {
		expect(withMineDefault(qs(''), true).toString()).toBe('author=me');
		expect(withMineDefault(qs('opt=before'), true).get('author')).toBe('me');
		expect(withMineDefault(qs('rest=1'), true).get('author')).toBe('me');
	});
	it('an explicit query wins; ?all shows everyone', () => {
		for (const s of ['q=a', 'repo=x', 'author=ana', 'author!=me', 'state=failing', 'landed=today', 'all=1']) {
			expect(hasExplicitQuery(qs(s))).toBe(true);
			expect(withMineDefault(qs(s), true).toString()).toBe(s.replace('!', '%21'));
		}
	});
	it('a label param never replaces the default scope (R5)', () => {
		for (const s of ['label.squad=x', 'label.team!=a', 'label.team=a,b&label.tier=1']) {
			expect(hasExplicitQuery(qs(s))).toBe(false);
			expect(withMineDefault(qs(s), true).get('author')).toBe('me');
			expect(withMineDefault(qs(s), true).toString()).toContain(s.split('=')[0]!.replace('!', '%21'));
		}
	});
	it('no GitHub identity: opens on everyone', () => {
		expect(withMineDefault(qs(''), false).toString()).toBe('');
	});
});
