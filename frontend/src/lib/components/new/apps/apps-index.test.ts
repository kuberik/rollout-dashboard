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
