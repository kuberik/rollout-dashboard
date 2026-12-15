import { describe, it, expect } from 'vitest';
import { toggleLabelParam, clearLabelParam, appLabelValues, groupApps, lookCountsByGroup, appLabelUniverse, appLabelMenu, appsMatching, knownValues, liveGroupKey, rolloutsHref, clausesOfParams } from './label-page';

const R = (name: string, labels: Record<string, string>) => ({ metadata: { name, labels } });
describe('label params', () => {
	it('ticks, adds a second value, unticks and keeps other params', () => {
		let p = toggleLabelParam(new URLSearchParams('scenario=x'), 'team', 'payments');
		expect(p.get('label.team')).toBe('payments');
		expect(p.get('scenario')).toBe('x');
		p = toggleLabelParam(p, 'team', 'search');
		expect(p.get('label.team')).toBe('payments,search');
		p = toggleLabelParam(p, 'team', 'payments');
		expect(p.get('label.team')).toBe('search');
		p = toggleLabelParam(p, 'team', 'search');
		expect(p.has('label.team')).toBe(false);
	});
	it('clears one key and leaves the others', () => {
		const p = clearLabelParam(new URLSearchParams('label.team=a&label.tier=b&x=1'), 'team');
		expect(p.has('label.team')).toBe(false);
		expect(p.get('label.tier')).toBe('b');
		expect(p.get('x')).toBe('1');
	});
});
describe('app groups', () => {
	const rollouts = [R('api', { team: 'payments' }), R('api', { team: 'search' }), R('web', { team: 'payments' }), R('docs', {}), R('docs', { 'helm.sh/chart': 'x' })];
	it('an app takes the union of its rollouts values', () => {
		expect(appLabelValues(rollouts, 'team').get('api')?.sort()).toEqual(['payments', 'search']);
		expect(appLabelValues(rollouts, 'team').get('docs')).toEqual([]);
	});
	it('an app whose rollouts disagree sits in each group; unlabelled apps in "No team" last', () => {
		const g = groupApps(['api', 'web', 'docs'], (a) => a, rollouts, 'team');
		expect(g.map((x) => [x.title, x.rows])).toEqual([['payments', ['api', 'web']], ['search', ['api']], ['No team', ['docs']]]);
	});
	it('counts each app once on its worst state per group', () => {
		const looks = new Map([['api', 'failing'], ['web', 'healthy'], ['docs', 'moving']] as const);
		const c = lookCountsByGroup(looks, [{ apps: ['api', 'web'] }, { apps: ['api'] }, { apps: ['docs', 'gone'] }]);
		expect(c).toEqual([
			{ failing: 1, held: 0, moving: 0, healthy: 1, total: 2 },
			{ failing: 1, held: 0, moving: 0, healthy: 0, total: 1 },
			{ failing: 0, held: 0, moving: 1, healthy: 0, total: 1 }
		]);
	});
});

describe('apps universe and scope (r2)', () => {
	const rs = [R('a', { team: 'pay', tier: '1' }), R('a', { team: 'pay', tier: '2' }), R('b', { team: 'pay' }), R('c', { team: 'search', 'helm.sh/chart': 'x' }), R('d', {})];
	it('counts apps, not rollouts, once per app, and hides tool keys', () => {
		const u = appLabelUniverse(rs);
		expect(u.map((k) => k.key)).toEqual(['team', 'tier']);
		expect(u[0]!.values).toEqual([{ value: 'pay', rows: 2 }, { value: 'search', rows: 1 }]);
		expect(u[1]!.values.map((v) => v.rows)).toEqual([1, 1]);
	});
	it('apps matching the clauses; none = all', () => {
		expect([...appsMatching(rs, clausesOfParams(new URLSearchParams('label.team=pay')))].sort()).toEqual(['a', 'b']);
		expect([...appsMatching(rs, clausesOfParams(new URLSearchParams('label.team!=pay')))].sort()).toEqual(['c', 'd']);
		expect(appsMatching(rs, []).size).toBe(4);
	});
	it('a remembered key nobody carries is ignored', () => {
		const u = appLabelUniverse(rs);
		expect(liveGroupKey('team', u)).toBe('team');
		expect(liveGroupKey('gone', u)).toBe('');
		expect(liveGroupKey('team', [])).toBe('');
	});
	it('View all keeps the label scope and nothing else', () => {
		expect(rolloutsHref(new URLSearchParams('label.team=pay&scenario=x&label.tier!=2'))).toBe('/rollouts?label.team=pay&label.tier%21=2');
		expect(rolloutsHref(new URLSearchParams('scenario=x'))).toBe('/rollouts');
		expect(rolloutsHref(new URLSearchParams('label.team=pay'), undefined, 'failing')).toBe('/rollouts?state=failing&label.team=pay');
		expect(rolloutsHref(new URLSearchParams('label.team=pay'), { key: 'team', value: 'search' })).toBe('/rollouts?label.team=search');
	});
});

describe('appLabelUniverse drawn (R2-QA-1)', () => {
	const rs = [
		{ metadata: { name: 'a', labels: { team: 'payments' } } },
		{ metadata: { name: 'b', labels: { team: 'payments' } } },
		{ metadata: { name: 'c', labels: { team: 'search' } } }
	];
	it('counts only the apps the page draws', () => {
		const u = appLabelUniverse(rs, new Set(['a', 'c']));
		const t = u.find((k) => k.key === 'team')!;
		expect(Object.fromEntries(t.values.map((v) => [v.value, v.rows]))).toEqual({ payments: 1, search: 1 });
	});
	it('no drawn set = every app', () => {
		expect(appLabelUniverse(rs).find((k) => k.key === 'team')!.values.find((v) => v.value === 'payments')!.rows).toBe(2);
	});
});

describe('knownValues (R3-QA-5)', () => {
	it('lists every value on any rollout, drawn or not, so "No team" excludes them all', () => {
		const rs = [R('a', { team: 'payments' }), R('b', { team: 'search' }), R('undrawn', { team: 'ghosts' }), R('c', { tier: '1' })];
		expect(knownValues(rs, 'team').sort()).toEqual(['ghosts', 'payments', 'search']);
		const href = rolloutsHref(new URLSearchParams(), { key: 'team', value: '', not: knownValues(rs, 'team') });
		expect(decodeURIComponent(href)).toMatch(/^\/rollouts\?label\.team!=.*ghosts/);
		expect(knownValues(rs, 'nope')).toEqual([]);
	});
});

describe('appLabelMenu: the one count rule (rows kept by every clause but the menu key\'s own)', () => {
	const rs = [R('a', { team: 'pay', tier: '1' }), R('b', { team: 'pay', tier: '2' }), R('c', { team: 'search', tier: '1' }), R('d', { team: 'search' })];
	const val = (m: ReturnType<typeof appLabelMenu>, k: string) => Object.fromEntries(m.find((x) => x.key === k)!.values.map((v) => [v.value, v.rows]));
	it('no clause = the plain universe', () => {
		expect(appLabelMenu(rs, [])).toEqual(appLabelUniverse(rs));
	});
	it('the picked key keeps its other values, the other keys narrow to the kept apps', () => {
		const m = appLabelMenu(rs, clausesOfParams(new URLSearchParams('label.team=pay')));
		expect(val(m, 'team')).toEqual({ pay: 2, search: 2 });
		expect(val(m, 'tier')).toEqual({ '1': 1, '2': 1 });
	});
	it('two clauses: each key counts under the other one only; a value no kept app carries is 0', () => {
		const m = appLabelMenu(rs, clausesOfParams(new URLSearchParams('label.team=search&label.tier=1')));
		expect(val(m, 'team')).toEqual({ pay: 1, search: 1 });
		expect(val(m, 'tier')).toEqual({ '1': 1, '2': 0 });
	});
	it('apps the page does not draw never count', () => {
		const m = appLabelMenu(rs, clausesOfParams(new URLSearchParams('label.tier=1')), new Set(['a', 'b', 'd']));
		expect(val(m, 'team')).toEqual({ pay: 1, search: 0 });
	});
});
