import { describe, it, expect, afterEach, vi } from 'vitest';
import {
	labelMenu, clearWord,
	isToolLabel, visibleLabels, labelUniverse, labelKeys, valuesFromLabels, groupByLabel, countWord, noWord, loadGroupBy, saveGroupBy,
	groupRollup, rollupText, toggleLabelValue, parseLabelClauses, withLabelParams, filterByLabels, filterByLabelParams, labelFacetDefs, tokenKeyOf, labelKeyOf, rememberKeyOrder, orderKeys, unappliedClauses, appliedClauses
} from './labels';
import { parseQuery, queryParams } from '$lib/components/filter/filter-model';

type R = { n: string; labels?: Record<string, string> };
const r = (n: string, labels?: Record<string, string>): R => ({ n, labels });
const labelsOf = (e: R) => e.labels;
const vOf = valuesFromLabels(labelsOf);

describe('hidden keys', () => {
	it.each([
		'kubernetes.io/metadata.name', 'k8s.io/x', 'node.kubernetes.io/instance-type', 'topology.k8s.io/zone', 'helm.sh/chart',
		'kustomize.toolkit.fluxcd.io/name', 'kustomize.toolkit.fluxcd.io/namespace', 'toolkit.fluxcd.io/tenant', 'app.kubernetes.io/managed-by'
	])('%s is hidden', (k) => expect(isToolLabel(k)).toBe(true));
	it.each(['team', 'tier', 'app', 'app.kubernetes.io/part-of', 'app.kubernetes.io/name', 'app.kubernetes.io/component', 'kuberik.com/owner', 'environment'])('%s is visible', (k) => expect(isToolLabel(k)).toBe(false));
	it('visibleLabels drops only the tool keys', () => {
		expect(visibleLabels({ team: 'a', 'helm.sh/chart': 'x', 'app.kubernetes.io/part-of': 'shop', 'app.kubernetes.io/managed-by': 'Helm' })).toEqual({ team: 'a', 'app.kubernetes.io/part-of': 'shop' });
		expect(visibleLabels(undefined)).toEqual({});
	});
});

describe('universe', () => {
	const rows = [r('a', { team: 'payments', tier: 'backend', 'helm.sh/chart': 'x' }), r('b', { team: 'search' }), r('c', { team: 'payments' }), r('d')];
	it('visible keys busiest first, values busiest first', () => {
		const u = labelUniverse(rows, labelsOf);
		expect(u.map((k) => k.key)).toEqual(['team', 'tier']);
		expect(u[0]!.values).toEqual([{ value: 'payments', rows: 2 }, { value: 'search', rows: 1 }]);
	});
	it('several values per row count each once', () => {
		const u = labelKeys([{ t: ['x', 'y'] }, { t: ['x'] }], (e, k) => (k === 't' ? e.t : []), () => ['t']);
		expect(u[0]!.values).toEqual([{ value: 'x', rows: 2 }, { value: 'y', rows: 1 }]);
	});
});

describe('groupByLabel', () => {
	const rows = [r('a', { team: 'search' }), r('b', { team: 'payments' }), r('c', { team: 'payments' }), r('d'), r('e', { team: 'checkout' })];
	it('size desc then name, "No team" last', () => {
		const g = groupByLabel(rows, 'team', vOf);
		expect(g.map((x) => [x.title, x.rows.length])).toEqual([['payments', 2], ['checkout', 1], ['search', 1], ['No team', 1]]);
		expect(g[3]!.value).toBe('');
	});
	it('no "No" group when every row has a value', () => expect(groupByLabel(rows.filter((x) => x.labels), 'team', vOf).some((x) => x.value === '')).toBe(false));
	it('a multi-valued row sits in each group', () => {
		const g = groupByLabel([{ n: 'app', t: ['a', 'b'] }, { n: 'x', t: ['a'] }], 't', (e, k) => (k === 't' ? e.t : []));
		expect(g.map((x) => [x.title, x.rows.length])).toEqual([['a', 2], ['b', 1]]);
	});
	it('names the missing group by the key tail', () => expect(noWord('app.kubernetes.io/part-of')).toBe('No part-of'));
});

describe('countWord', () => {
	it('spells out', () => {
		expect(countWord(1, 'rollout')).toBe('1 rollout');
		expect(countWord(0, 'rollout')).toBe('0 rollouts');
		expect(countWord(12, 'rollout')).toBe('12 rollouts');
		expect(countWord(1200, 'app')).toBe('1,200 apps');
		expect(countWord(2, 'delivery', 'deliveries')).toBe('2 deliveries');
	});
});

describe('URL filter', () => {
	const taken = new Set(['state', 'env', 'ns']);
	it('round-trips is / not and a colliding key', () => {
		const p = new URLSearchParams('label.team=payments,search&label.tier!=data&label.env=blue&q=x');
		const clauses = parseLabelClauses(p, taken);
		expect(clauses).toEqual([
			{ key: 'team', op: 'is', values: ['payments', 'search'] },
			{ key: 'tier', op: 'not', values: ['data'] },
			{ key: 'label.env', op: 'is', values: ['blue'] }
		]);
		const out = withLabelParams(new URLSearchParams('label.old=1&q=x&env=prod'), { q: '', clauses: [...clauses, { key: 'env', op: 'is', values: ['prod'] }] }, taken);
		expect(out.get('label.team')).toBe('payments,search');
		expect(out.get('label.tier!')).toBe('data');
		expect(out.get('label.env')).toBe('blue');
		expect(out.has('label.old')).toBe(false);
		expect(out.get('q')).toBe('x');
		expect(out.get('env')).toBe('prod');
		expect(parseLabelClauses(out, taken)).toEqual(clauses);
	});
	it('token keys', () => {
		expect(tokenKeyOf('team', taken)).toBe('team');
		expect(tokenKeyOf('env', taken)).toBe('label.env');
		expect(labelKeyOf('label.env', taken)).toBe('env');
		expect(labelKeyOf('team', taken)).toBe('team');
	});
	it('filters rows: any-of within a key, all keys, not', () => {
		const rows = [r('a', { team: 'payments', tier: 'backend' }), r('b', { team: 'search', tier: 'backend' }), r('c', { team: 'payments', tier: 'data' }), r('d')];
		expect(filterByLabels(rows, [{ key: 'team', op: 'is', values: ['payments', 'search'] }, { key: 'tier', op: 'is', values: ['backend'] }], vOf).map((x) => x.n)).toEqual(['a', 'b']);
		expect(filterByLabels(rows, [{ key: 'team', op: 'not', values: ['payments'] }], vOf).map((x) => x.n)).toEqual(['b', 'd']);
		expect(filterByLabelParams(rows, new URLSearchParams('label.team=payments'), vOf).map((x) => x.n)).toEqual(['a', 'c']);
		expect(filterByLabels(rows, [], vOf)).toBe(rows);
	});
	it('label facet defs read and write through the shared model', () => {
		const defs = labelFacetDefs<R>(['team', 'env', 'helm.sh/chart'], vOf, taken);
		expect(defs.map((d) => [d.key, d.param])).toEqual([['team', 'label.team'], ['label.env', 'label.env']]);
		const q = parseQuery(new URLSearchParams('label.team=payments'), defs);
		expect(q.clauses).toEqual([{ key: 'team', op: 'is', values: ['payments'] }]);
		expect(queryParams(new URLSearchParams(), q, defs).get('label.team')).toBe('payments');
		expect(defs[0]!.of(r('a', { team: 'x' }))).toBe('x');
	});
});

describe('remembered group-by', () => {
	const mem = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
	afterEach(() => vi.unstubAllGlobals());
	it('stores per page and clears on none', () => {
		const st = mem();
		vi.stubGlobal('localStorage', st);
		saveGroupBy('rollouts', 'team');
		expect(st.m.get('kuberik.groupBy.rollouts')).toBe('team');
		expect(loadGroupBy('rollouts')).toBe('team');
		expect(loadGroupBy('apps')).toBe('');
		saveGroupBy('rollouts', '');
		expect(loadGroupBy('rollouts')).toBe('');
	});
	it('tolerates a storage that throws', () => {
		vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } });
		expect(loadGroupBy('rollouts')).toBe('');
		expect(() => saveGroupBy('rollouts', 'team')).not.toThrow();
		expect(() => saveGroupBy('rollouts', '')).not.toThrow();
	});
	it('tolerates no storage at all', () => {
		vi.stubGlobal('localStorage', undefined);
		expect(loadGroupBy('x')).toBe('');
		expect(() => saveGroupBy('x', 'team')).not.toThrow();
	});
});

describe('groupRollup', () => {
	it('lists the adverse states in words (non-zero only, fixed order) then the spelled-out total', () => {
		const p = groupRollup({ held: 1, failing: 2, moving: 0 }, 25, 'rollout');
		expect(p.map((x) => x.text)).toEqual(['2 failing', '1 held', '25 rollouts']);
		expect(p.map((x) => x.state)).toEqual(['failing', 'held', 'total']);
		expect(rollupText(p)).toBe('2 failing · 1 held · 25 rollouts');
	});
	it('a calm group is only its total; one is singular; the noun is the page\'s', () => {
		expect(rollupText(groupRollup({}, 1, 'app'))).toBe('1 app');
		expect(rollupText(groupRollup({ failing: 0, held: 0, moving: 0, waiting: 0 }, 3, 'change'))).toBe('3 changes');
		expect(rollupText(groupRollup({ moving: 1200, waiting: 2 }, 1300, 'rollout'))).toBe('1,200 moving · 2 waiting · 1,300 rollouts');
	});
});

describe('toggleLabelValue (R1-QA-6)', () => {
	const q = (op: 'is' | 'not', values: string[]) => ({ q: '', clauses: [{ key: 'team', op, values }] });
	it('an is clause toggles a value in and out', () => {
		expect(toggleLabelValue(q('is', ['payments']), 'team', 'search').clauses[0]!.values).toEqual(['payments', 'search']);
		expect(toggleLabelValue(q('is', ['payments']), 'team', 'payments').clauses).toEqual([]);
	});
	it('a not clause: an excluded value comes back out of the list', () => {
		expect(toggleLabelValue(q('not', ['search', 'platform']), 'team', 'search').clauses).toEqual([{ key: 'team', op: 'not', values: ['platform'] }]);
		expect(toggleLabelValue(q('not', ['search']), 'team', 'search').clauses).toEqual([]);
	});
	it('a not clause: another value is not added to the NOT list, it becomes the one value shown', () => {
		expect(toggleLabelValue(q('not', ['search']), 'team', 'payments').clauses).toEqual([{ key: 'team', op: 'is', values: ['payments'] }]);
	});
	it('no clause yet: it adds an is clause', () => {
		expect(toggleLabelValue({ q: '', clauses: [] }, 'team', 'payments').clauses).toEqual([{ key: 'team', op: 'is', values: ['payments'] }]);
	});
});

describe('labelUniverseOver (R3 s5)', () => {
	it('counts each value once per drawn row, over the labels of the row\'s items', async () => {
		const { labelUniverseOver } = await import('./labels');
		const items: Record<string, { l: Record<string, string> }[]> = { a: [{ l: { team: 'pay', tier: 'x' } }, { l: { team: 'pay' } }], b: [{ l: { team: 'search' } }, { l: { team: 'pay' } }], c: [] };
		const u = labelUniverseOver(['a', 'b', 'c'], (r) => items[r], (i) => i.l);
		const team = u.find((k) => k.key === 'team')!;
		expect(team.rows).toBe(2);
		expect(team.values).toEqual([{ value: 'pay', rows: 2 }, { value: 'search', rows: 1 }]);
		expect(u.find((k) => k.key === 'tier')!.values).toEqual([{ value: 'x', rows: 1 }]);
	});
});

describe('orderKeys (R3-DES-3)', () => {
	const k = (key: string, rows: number) => ({ key, rows, values: [] });
	it('sorts by the fleet rollout coverage on every page, whatever the page counted', () => {
		rememberKeyOrder([k('team', 40), k('tier', 60), k('environment', 20)]);
		expect(orderKeys([k('environment', 15), k('tier', 17), k('team', 3)]).map((x) => x.key)).toEqual(['tier', 'team', 'environment']);
		expect(orderKeys([k('team', 9), k('environment', 5), k('tier', 1)]).map((x) => x.key)).toEqual(['tier', 'team', 'environment']);
	});
	it('a key the rollouts do not know sorts after, by the page coverage then name', () => {
		rememberKeyOrder([k('tier', 60)]);
		expect(orderKeys([k('zeta', 2), k('alpha', 2), k('big', 9), k('tier', 1)]).map((x) => x.key)).toEqual(['tier', 'big', 'alpha', 'zeta']);
	});
});

describe('unknown label keys (R3-UX-3)', () => {
	const rows = [r('a', { team: 'payments' }), r('b', { team: 'search' })];
	it('a clause for a key no row carries filters nothing', () => {
		expect(filterByLabels(rows, [{ key: 'squad', op: 'is', values: ['x'] }], vOf)).toHaveLength(2);
		expect(filterByLabels(rows, [{ key: 'squad', op: 'is', values: ['x'] }, { key: 'team', op: 'is', values: ['search'] }], vOf).map((x) => x.n)).toEqual(['b']);
		expect(filterByLabels(rows, [{ key: 'team', op: 'is', values: ['zzz'] }], vOf)).toHaveLength(0);
	});
	it('unappliedClauses names them, only once the rows are ready', () => {
		const cs = [{ key: 'squad', op: 'is' as const, values: ['x'] }, { key: 'team', op: 'is' as const, values: ['zzz'] }];
		const applied = new Set(labelUniverse(rows, labelsOf).map((k) => k.key));
		expect(unappliedClauses(cs, applied).map((c) => c.key)).toEqual(['squad']);
		expect(unappliedClauses(cs, new Set(), new Set(), false)).toEqual([]);
	});
	/* R4-QA-1 / R4-QA-2: ONE rule over the unfiltered fleet's visible keys, the same for the filter and the "not applied" mark */
	it('a tool key is never applied: it does not filter and it is marked, on every page', () => {
		const fleet = [r('a', { team: 'payments', 'helm.sh/chart': 'edge-1' }), r('b', { team: 'search', 'helm.sh/chart': 'edge-2' })];
		const applied = new Set(labelUniverse(fleet, labelsOf).map((k) => k.key));
		const cs = [{ key: 'helm.sh/chart', op: 'is' as const, values: ['edge-1'] }];
		expect(applied.has('helm.sh/chart')).toBe(false);
		expect(filterByLabels(fleet, cs, vOf, new Set(), applied)).toHaveLength(2);
		expect(filterByLabels(fleet, cs, vOf)).toHaveLength(2);
		expect(unappliedClauses(cs, applied).map((c) => c.key)).toEqual(['helm.sh/chart']);
		expect(appliedClauses(cs, applied)).toEqual([]);
	});
	it('a key the fleet carries applies on a page whose own rows lack it (it empties the page, never "not applied")', () => {
		const fleetApplied = new Set(['team', 'squad']);
		const pageRows = [r('a', { team: 'payments' })];
		const cs = [{ key: 'squad', op: 'is' as const, values: ['x'] }];
		expect(filterByLabels(pageRows, cs, vOf, new Set(), fleetApplied)).toHaveLength(0);
		expect(unappliedClauses(cs, fleetApplied)).toEqual([]);
	});
});

/* R5-QA-1 / R5-QA-2 / R5-UX-3: the one menu rule */
describe('labelMenu', () => {
	const U = [
		{ key: 'team', rows: 5, values: [{ value: 'search', rows: 3 }, { value: 'payments', rows: 2 }] },
		{ key: 'tier', rows: 5, values: [{ value: 'backend', rows: 4 }, { value: 'frontend', rows: 1 }] }
	];
	it('keeps every key and value of the universe, counts 0 when nothing is kept', () => {
		const m = labelMenu(U, () => []);
		expect(m.map((k) => k.key)).toEqual(['team', 'tier']);
		expect(m[0]!.values.map((v) => [v.value, v.rows])).toEqual([['search', 0], ['payments', 0]]);
	});
	it('counts each key over the rows kept by every clause but its own, in the universe order', () => {
		const seen: string[] = [];
		const m = labelMenu(U, (tk) => { seen.push(tk); return tk === 'team' ? [{ key: 'team', rows: 2, values: [{ value: 'payments', rows: 2 }] }] : [{ key: 'tier', rows: 1, values: [{ value: 'frontend', rows: 1 }] }]; });
		expect(seen).toEqual(['team', 'tier']);
		expect(m[0]!.values).toEqual([{ value: 'search', rows: 0 }, { value: 'payments', rows: 2 }]);
		expect(m[1]!.values).toEqual([{ value: 'backend', rows: 0 }, { value: 'frontend', rows: 1 }]);
	});
	it('a key that collides with a facet is asked for as label.<key>', () => {
		const seen: string[] = [];
		labelMenu([{ key: 'env', rows: 1, values: [{ value: 'a', rows: 1 }] }], (tk) => { seen.push(tk); return []; }, new Set(['env']));
		expect(seen).toEqual(['label.env']);
	});
});
describe('clearWord', () => {
	it('names the label, or clears all when other filters are on', () => {
		expect(clearWord(['team'], false)).toBe('Clear team filter');
		expect(clearWord(['team', 'tier'], false)).toBe('Clear label filters');
		expect(clearWord(['team'], true)).toBe('Clear filters');
	});
});
