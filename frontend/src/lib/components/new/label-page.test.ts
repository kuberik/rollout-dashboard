import { describe, it, expect } from 'vitest';
import { toggleLabelParam, clearLabelParam, appLabelValues, groupApps, lookCountsByGroup } from './label-page';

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
