import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('the rail breakpoint', () => {
	it('is one token at 1920px in the shared theme', () => {
		const css = readFileSync(new URL('../styles/language.css', import.meta.url), 'utf8');
		expect(css.match(/--breakpoint-rail:\s*([^;]+);/)?.[1].trim()).toBe('120rem');
	});
});
