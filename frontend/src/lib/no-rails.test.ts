import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** The retired rail mechanism stays retired (Luka 2026-11-30: no fixed-width side rails; layouts scale with the viewport). The browser-level rule is e2e/layout.test.ts. */
describe('no fixed-width rails', () => {
	it('the rail breakpoint token and the shared rail shell are gone', () => {
		const lang = readFileSync(new URL('../styles/language.css', import.meta.url), 'utf8');
		const app = readFileSync(new URL('../app.css', import.meta.url), 'utf8');
		expect(lang).not.toMatch(/--breakpoint-rail\s*:/);
		expect(app).not.toMatch(/\.rail-grid\s*\{/);
	});
});
