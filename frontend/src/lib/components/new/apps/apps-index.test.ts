import { describe, test, it, expect } from 'vitest';
import { keyOfWord, filmBandOf, primaryRollbackIndex, dropWhere } from './apps-index';
import { STATE_WORD } from '$lib/view-models/app-state-word';

describe('state words come from app-state-word', () => {
	test('every STATE_WORD maps back to its own key, and only those words are non-calm', () => {
		for (const [k, w] of Object.entries(STATE_WORD)) expect(keyOfWord(w)).toBe(k);
		expect(keyOfWord('Failed')).toBe('failed');
		for (const w of ['Deployed', 'Not deployed', 'No releases', 'Healthy']) expect(filmBandOf(w)).toBe('rest');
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
