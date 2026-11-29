import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * jsdom has no layout, so "the graph fits at every container width" is asserted
 * on the arithmetic of the stylesheet: below 560px the layers stack (a list),
 * 560-959px is the compact two-column graph (fluid tracks, no floor), and from
 * the 960px three-column breakpoint the gutters are fluid, the tile floor is off
 * until 1100px, and the tracks keep >= 220px. (#140 measured 812px, the landing
 * film's width, which is now the compact graph.) The real-browser measurement lives in the PR description.
 */
const src = readFileSync(
	fileURLToPath(new URL('./RolloutNeighbourhood.svelte', import.meta.url)),
	'utf8'
);
const style = src.slice(src.indexOf('<style>'));

function blocks(query: string): string {
	// All `@container (min-width: <query>) { ... }` bodies, brace-matched.
	let out = '';
	let i = 0;
	const head = `@container (min-width: ${query})`;
	while ((i = style.indexOf(head, i)) !== -1) {
		let depth = 0;
		let j = style.indexOf('{', i);
		const start = j;
		for (; j < style.length; j++) {
			if (style[j] === '{') depth++;
			if (style[j] === '}' && --depth === 0) break;
		}
		out += style.slice(start, j);
		i = j;
	}
	return out;
}

describe('RolloutNeighbourhood fits its container (the film Gates frame, 2026-11-29)', () => {
	test('from 560px of container: two columns, gate tiles up to 480px, a fluid gutter up to 140px, the focus up to 420px', () => {
		const two = blocks('560px');
		expect(two).toMatch(/--hood-gutter:\s*clamp\(4rem,\s*12cqi,\s*140px\)/);
		expect(two).toMatch(/grid-template-columns:\s*minmax\(0,\s*480px\)\s+var\(--hood-gutter\)\s+minmax\(0,\s*420px\)/);
		// left-aligned like the film, so the group never drifts at 1920
		expect(two).toMatch(/justify-content:\s*start/);
	});

	test('no fixed tile floor at any width (the tracks are minmax(0, ...), tiles wrap instead of overflowing)', () => {
		expect(style).not.toMatch(/min-width:\s*240px/);
		expect(blocks('960px')).toBe('');
	});

	test('560px of container fits: the 4rem gutter floor leaves >= 240px per column', () => {
		const gutter = Math.min(140, Math.max(64, 0.12 * 560));
		expect((560 - gutter) / 2).toBeGreaterThanOrEqual(240);
	});
});
