import { describe, it, expect } from 'vitest';
import { appLabelIndex, changeValuesOf, changeLabelDefs, changeLabelKeys, groupScope, CHANGE_KEYS } from './changes-labels';
import { applyQuery, setValues, EMPTY_QUERY } from '../filter/filter-model';
import type { ChangeEntry } from './changes-filter';

const ro = (name: string, labels: Record<string, string>) => ({ metadata: { name, labels } }) as never;
/* checkout-api runs in two environments whose team label disagrees (dev: payments, prod: platform) */
const index = appLabelIndex([
	ro('checkout-api', { team: 'payments', tier: 'critical', 'helm.sh/chart': 'x' }), ro('checkout-api', { team: 'platform' }),
	ro('search-api', { team: 'search', tier: 'critical' }), ro('docs', { tier: 'low', env: 'prod' }), { metadata: { name: 'bare' } } as never
]);
const e = (ref: string, apps: string[]): ChangeEntry => ({ repo: 'o/r', ref, title: ref, apps });
const entries = [e('one', ['checkout-api']), e('two', ['checkout-api', 'search-api']), e('three', ['docs']), e('four', ['bare']), e('five', [])];

describe('changes x labels', () => {
	it('a change carries the union of its apps\' values, across environments', () => {
		const v = changeValuesOf(index);
		expect(v(entries[0]!, 'team').sort()).toEqual(['payments', 'platform']);
		expect(v(entries[1]!, 'team').sort()).toEqual(['payments', 'platform', 'search']);
		expect(v(entries[2]!, 'team')).toEqual([]);
		expect(v(entries[4]!, 'team')).toEqual([]);
	});
	it('the bar facet matches a change when ANY app carries the value, and `not` when none does', () => {
		const defs = changeLabelDefs(['team', 'helm.sh/chart'], index);
		expect(defs.map((d) => [d.key, d.param])).toEqual([['team', 'label.team']]);
		const f = (v: string, op?: 'not') => applyQuery(entries, setValues(EMPTY_QUERY, 'team', [v], op), defs, () => []).map((x) => x.ref);
		expect(f('search')).toEqual(['two']);
		expect(f('payments')).toEqual(['one', 'two']);
		expect(f('search', 'not')).toEqual(['one', 'three', 'four', 'five']);
	});
	it('a label key equal to a page facet is spelt label.<key> (env)', () => {
		expect(changeLabelDefs(['env'], index)[0]!.key).toBe('label.env');
		expect(CHANGE_KEYS.has('env')).toBe(true);
	});
	it('key universe counts changes and hides tool keys', () => {
		const k = changeLabelKeys(entries, index);
		expect(k.map((x) => x.key)).toEqual(['tier', 'team', 'env']);
		expect(k[1]!.values.map((v) => [v.value, v.rows])).toEqual([['payments', 2], ['platform', 2], ['search', 1]]);
	});
	it('groupScope puts a change in each group it touches, keeps stop order, "No team" last', () => {
		const stops = [{ col: 'dev', rows: [{ col: 'dev', ...entries[0]! }, { col: 'dev', ...entries[2]! }] }, { col: 'prod', rows: [{ col: 'prod', ...entries[1]! }] }];
		const landed = [entries[3]!];
		const g = groupScope(stops, landed, 'team', (r) => r, (l) => l, changeValuesOf(index));
		expect(g.map((x) => [x.group.title, x.total, x.stops.map((s) => s.rows.map((r) => r.ref))])).toEqual([
			['payments', 2, [['one'], ['two']]], ['platform', 2, [['one'], ['two']]], ['search', 1, [[], ['two']]], ['No team', 1, [['three'], []]]
		]);
		expect(g.find((x) => x.group.title === 'No team')!.landed.map((l) => l.ref)).toEqual(['four']);
	});
});
