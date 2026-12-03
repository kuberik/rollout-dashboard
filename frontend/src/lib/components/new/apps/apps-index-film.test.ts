import { describe, test, expect } from 'vitest';
import { filmBands, filmBandOf, heldGroupOf, type OrderFacts } from './apps-index';

/** round 7 (Luka 2026-12-03 "mixing held and things in progress is weird"): four bands, never mixed, each with one order */
const f = (app: string, word: string, o: Partial<OrderFacts> = {}): OrderFacts => ({ app, word, since: null, last: null, tier: 0, reach: 0, cause: null, ...o });

describe('round 7 bands', () => {
	test('held never sits with in progress; paused is in progress; rolled back is with held', () => {
		expect(filmBandOf('Held')).toBe('held');
		expect(filmBandOf('Waiting')).toBe('held');
		expect(filmBandOf('Rolled back')).toBe('held');
		expect(filmBandOf('Paused')).toBe('moving');
		expect(filmBandOf('Deploying')).toBe('moving');
		expect(filmBandOf('Checking')).toBe('moving');
		expect(filmBandOf('Failing')).toBe('failing');
		expect(filmBandOf('Failed')).toBe('failing');
		expect(filmBandOf('Stuck')).toBe('failing');
		expect(filmBandOf('Deployed')).toBe('rest');
	});
});

describe('round 7 order', () => {
	const items = [
		f('fail-new', 'Failing', { since: '2026-12-03T10:10:00Z' }),
		f('fail-old', 'Failing', { since: '2026-12-03T10:00:00Z' }),
		f('fail-rec', 'Failed', { since: '2026-12-03T09:00:00Z' }),
		f('dev-dep', 'Deploying', { tier: 3, since: '2026-12-03T09:00:00Z' }),
		f('prod-late', 'Deploying', { tier: 0, since: '2026-12-03T10:00:00Z' }),
		f('prod-early', 'Checking', { tier: 0, since: '2026-12-03T09:30:00Z' }),
		f('stg-paused', 'Paused', { tier: 1 }),
		f('bh-new', 'Held', { cause: 'by Business hours', since: '2026-12-03T10:00:00Z' }),
		f('bh-old', 'Held', { cause: 'by Business hours', since: '2026-12-03T08:00:00Z' }),
		f('dep', 'Held', { cause: 'by payments-svc', since: '2026-12-03T07:00:00Z' }),
		f('rb', 'Rolled back', { since: '2026-12-03T06:00:00Z' }),
		f('calm-none', 'No releases', { reach: 9 }),
		f('calm-a', 'Deployed')
	];
	const b = filmBands(items, (x) => x);
	const names = (l: OrderFacts[]) => l.map((x) => x.app);
	test('failing: longest failing first, a recovered failure after the live ones', () => {
		expect(names(b.failing)).toEqual(['fail-old', 'fail-new', 'fail-rec']);
	});
	test('in progress: pipeline order, prod first, the one that started first leads its tier', () => {
		expect(names(b.moving)).toEqual(['prod-early', 'prod-late', 'stg-paused', 'dev-dep']);
	});
	test('held: largest cause group first, longest held first inside it, rolled back closes the band', () => {
		expect(names(b.held)).toEqual(['bh-old', 'bh-new', 'dep', 'rb']);
		expect(heldGroupOf(f('x', 'Rolled back', { cause: 'whatever' }))).toBe('Rolled back');
	});
	test('at rest: by name, never-released last', () => {
		expect(names(b.rest)).toEqual(['calm-a', 'calm-none']);
	});
	test('every app lands once', () => {
		expect(b.failing.length + b.moving.length + b.held.length + b.rest.length).toBe(items.length);
	});
});

import { heldGroups, targetWords } from './apps-index';
describe('round 8 (?opt=f3b): the held cause said once, the target env first', () => {
	test('held apps group by cause in the band order, nothing reordered, Rolled back stays last', () => {
		const held = [f('a', 'Held', { cause: 'by Business hours' }), f('b', 'Held', { cause: 'by Business hours' }), f('c', 'Held', { cause: 'by payments-svc' }), f('d', 'Rolled back')];
		const g = heldGroups(held, heldGroupOf);
		expect(g.map((x) => [x.key, x.items.map((i) => i.app)])).toEqual([['by Business hours', ['a', 'b']], ['by payments-svc', ['c']], ['Rolled back', ['d']]]);
		expect(g.flatMap((x) => x.items)).toEqual(held);
	});
	test('a target reads env first, then the site; a site that repeats the env is dropped', () => {
		expect(targetWords({ tier: 'prod', env: 'prod', label: 'us-east-1' })).toEqual({ env: 'prod', site: 'us-east-1' });
		expect(targetWords({ tier: 'prod', env: 'production', label: 'production' })).toEqual({ env: 'prod', site: null });
		expect(targetWords({ tier: 'dev', env: 'dev', label: 'dev' })).toEqual({ env: 'dev', site: null });
		expect(targetWords(null, 'staging')).toEqual({ env: 'staging', site: null });
	});
});
