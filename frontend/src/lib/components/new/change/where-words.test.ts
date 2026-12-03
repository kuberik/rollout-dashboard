import { describe, it, expect } from 'vitest';
import { whereWords } from './where-words';
import { heldUnion } from '../data';

describe('whereWords: one phrasing for held scope', () => {
	it('names envs as their tags show them, never "production"', () => {
		expect(whereWords([{ tier: 'prod', label: 'production' }, { tier: 'staging', label: 'staging' }])).toBe('prod and staging');
		expect(whereWords([{ tier: 'staging', label: 'staging' }, { tier: 'prod', label: 'production' }])).toBe('staging and prod');
	});
	it('counts a tier with several places', () => {
		expect(whereWords([{ tier: 'staging', label: 'staging' }, { tier: 'prod', label: 'a' }, { tier: 'prod', label: 'b' }, { tier: 'prod', label: 'c' }])).toBe('staging and 3 prod regions');
		expect(whereWords([{ tier: 'prod', label: 'a' }, { tier: 'prod', label: 'b' }])).toBe('2 prod regions');
	});
	it('the app banner (heldUnion) uses the same words', () => {
		const pl = [{ tier: 'prod', label: 'production', state: 'held-by-rule', pinned: false }, { tier: 'staging', label: 'staging', state: 'held-by-rule', pinned: false }];
		expect(heldUnion({ placeList: pl } as never)?.sentence).toBe('Held in prod and staging');
	});
});
