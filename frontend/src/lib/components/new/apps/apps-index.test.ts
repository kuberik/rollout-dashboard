import { describe, test, it, expect } from 'vitest';
import { bandApps, bandOf, keyOfWord, rankOfWord, primaryRollbackIndex, dropWhere } from './apps-index';
import { STATE_WORD } from '$lib/view-models/app-state-word';

/** apps-v2: the Apps index orders apps by their ONE state word (app-state-word.ts) into failing / active / rest */
describe('the Apps index state order', () => {
	const words: Record<string, string> = { a: 'Deployed', b: 'Checking', c: 'Failing', d: 'Held', e: 'Rolled back', f: 'Waiting', g: 'Failed', h: 'Paused', i: 'Deploying', j: 'No releases', k: 'Stuck' };
	const items = Object.keys(words).map((app) => ({ app }));
	const b = bandApps(items, (t) => words[t.app]);

	test('failing apps lead (a live failure before a recovered one, else the caller order), stuck is a lead too', () => {
		expect(b.failing.map((t) => t.app)).toEqual(['c', 'k', 'g']);
	});
	test('held and moving apps follow in app-state-word precedence: Waiting, Held, Paused, Deploying, Checking, Rolled back', () => {
		expect(b.active.map((t) => words[t.app])).toEqual(['Waiting', 'Held', 'Paused', 'Deploying', 'Checking', 'Rolled back']);
	});
	test('calm apps are the rest, by name', () => {
		expect(b.rest.map((t) => t.app)).toEqual(['a', 'j']);
	});
	test('every app lands in exactly one band', () => {
		expect(b.failing.length + b.active.length + b.rest.length).toBe(items.length);
	});
});

describe('state words come from app-state-word', () => {
	test('every STATE_WORD maps back to its own key, and only those words are non-calm', () => {
		for (const [k, w] of Object.entries(STATE_WORD)) expect(keyOfWord(w)).toBe(k);
		expect(keyOfWord('Failed')).toBe('failed');
		for (const w of ['Deployed', 'Not deployed', 'No releases', 'Healthy']) expect(bandOf(w)).toBe('rest');
	});
	test('the rank is STATE_WORD declaration order', () => {
		const ws = Object.values(STATE_WORD);
		expect([...ws].sort((x, y) => rankOfWord(x) - rankOfWord(y))).toEqual(ws);
	});
});

describe('exactly one primary Roll back', () => {
	test('the first failing app that carries a Roll back; none without one', () => {
		expect(primaryRollbackIndex([{ action: null }, { action: {} }, { action: {} }])).toBe(1);
		expect(primaryRollbackIndex([{ action: null }])).toBe(-1);
	});
});

describe('dropWhere', () => {
	test('drops the place the line already names, keeps any other sentence', () => {
		expect(dropWhere(['Held by Business hours in production'], 'production')).toEqual(['Held by Business hours']);
		expect(dropWhere(['Held by payments-svc in staging'], 'production')).toEqual(['Held by payments-svc in staging']);
	});
});

describe('r5: a hold names its kind', () => {
	it('a window is schedule, a provider is dependency, a check is check; approval gets no mark', async () => {
		const { holdKindIndex } = await import('./apps-index');
		const m = holdKindIndex([
			{ window: { opens: null }, rows: [{ href: '/a' }] },
			{ reason: 'dependency', rows: [{ href: '/b', hrefs: ['/b2'] }] },
			{ reason: 'check', rows: [{ href: '/c' }] },
			{ rows: [{ href: '/d' }] }
		]);
		expect([m.get('/a'), m.get('/b'), m.get('/b2'), m.get('/c'), m.get('/d')]).toEqual(['schedule', 'dependency', 'dependency', 'check', undefined]);
	});
});

import { orderBands, type OrderFacts } from './apps-index';
describe('round 6 order options (?opt=c1|c2|c3)', () => {
	const F: OrderFacts[] = [
		{ app: 'f-new', word: 'Failing', since: '2026-12-03T10:50:00Z', last: null, tier: 0, reach: 0, cause: null },
		{ app: 'f-old', word: 'Failing', since: '2026-12-03T10:40:00Z', last: null, tier: 2, reach: 0, cause: null },
		{ app: 'f-rec', word: 'Failed', since: '2026-12-03T09:00:00Z', last: null, tier: 0, reach: 0, cause: null },
		{ app: 'h-bh2', word: 'Held', since: '2026-12-03T08:00:00Z', last: null, tier: 0, reach: 0, cause: 'Business hours' },
		{ app: 'h-svc', word: 'Held', since: '2026-12-03T07:00:00Z', last: null, tier: 1, reach: 0, cause: 'payments-svc' },
		{ app: 'h-bh1', word: 'Held', since: '2026-12-03T09:00:00Z', last: null, tier: 0, reach: 0, cause: 'Business hours' },
		{ app: 'rb', word: 'Rolled back', since: '2026-12-03T06:00:00Z', last: null, tier: 0, reach: 0, cause: null },
		{ app: 'p', word: 'Paused', since: '2026-12-03T05:00:00Z', last: null, tier: 0, reach: 0, cause: null },
		{ app: 'd-dev', word: 'Deploying', since: '2026-12-03T10:59:00Z', last: null, tier: 2, reach: 0, cause: null },
		{ app: 'd-prod', word: 'Deploying', since: '2026-12-03T10:30:00Z', last: null, tier: 0, reach: 0, cause: null },
		{ app: 'chk', word: 'Checking', since: '2026-12-03T10:45:00Z', last: null, tier: 0, reach: 0, cause: null },
		{ app: 'r-b', word: 'Deployed', since: null, last: '2026-12-01T00:00:00Z', tier: 0, reach: 0, cause: null },
		{ app: 'r-a', word: 'Deployed', since: null, last: '2026-11-01T00:00:00Z', tier: 0, reach: 2, cause: null },
		{ app: 'r-none', word: 'No releases', since: null, last: null, tier: 0, reach: 9, cause: null },
		{ app: 'r-c', word: 'Deployed', since: null, last: '2026-12-02T00:00:00Z', tier: 0, reach: 1, cause: null }
	];
	const by = new Map(F.map((f) => [f.app, f]));
	const b = bandApps(F, (f) => f.word);
	const names = (o: ReturnType<typeof orderBands<OrderFacts>>) => ({ failing: o.failing.map((f) => f.app), active: o.active.map((f) => f.app), rest: o.rest.map((f) => f.app) });
	test('c1 strict urgency: longest failing first, the held family longest first with the (resolved) rollback last, in flight nearest users first, never-released last', () => {
		expect(names(orderBands(b, 'c1', (f) => by.get(f.app)!))).toEqual({
			failing: ['f-old', 'f-new', 'f-rec'],
			active: ['h-svc', 'h-bh2', 'h-bh1', 'p', 'rb', 'd-prod', 'd-dev', 'chk'],
			rest: ['r-a', 'r-b', 'r-c', 'r-none']
		});
	});
	test('c2 by cause and tier: prod failures first, holds grouped by cause (largest group first, then by name), in flight by tier, at rest by reach', () => {
		expect(names(orderBands(b, 'c2', (f) => by.get(f.app)!))).toEqual({
			failing: ['f-new', 'f-old', 'f-rec'],
			active: ['h-bh2', 'h-bh1', 'p', 'h-svc', 'rb', 'd-prod', 'chk', 'd-dev'],
			rest: ['r-b', 'r-c', 'r-a', 'r-none']
		});
	});
	test('c3 by recency: held family longest first, in flight by state then newest first, at rest most recent deploy first', () => {
		expect(names(orderBands(b, 'c3', (f) => by.get(f.app)!))).toEqual({
			failing: ['f-old', 'f-new', 'f-rec'],
			active: ['h-svc', 'h-bh2', 'h-bh1', 'p', 'rb', 'd-dev', 'd-prod', 'chk'],
			rest: ['r-c', 'r-b', 'r-a', 'r-none']
		});
	});
	test('every option keeps every app exactly once in its band', () => {
		for (const o of ['c1', 'c2', 'c3'] as const) { const r = orderBands(b, o, (f) => by.get(f.app)!); expect([...r.failing, ...r.active, ...r.rest].length).toBe(F.length); }
	});
});
