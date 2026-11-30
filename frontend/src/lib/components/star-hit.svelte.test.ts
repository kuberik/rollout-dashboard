import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/svelte';
import StarToggle from './StarToggle.svelte';
import { STAR_GLYPH, STAR_HIT } from './star-hit';

/** The header star looks 16px and is hit at 44x44, without reaching into the 12px gap's neighbour. */
describe('header star hit area', () => {
	it('is at least 44x44 around a 16px glyph', () => {
		expect(STAR_GLYPH).toBe(16);
		expect(STAR_HIT.size).toBeGreaterThanOrEqual(44);
		expect(STAR_HIT.reachLeft + STAR_GLYPH + STAR_HIT.reachRight).toBeGreaterThanOrEqual(44);
	});
	it('is 44 tall around the glyph, clear of the commit link 12px under the glyph', () => {
		expect(STAR_HIT.reachUp + STAR_GLYPH + STAR_HIT.reachDown).toBeGreaterThanOrEqual(44);
		expect(STAR_HIT.reachDown).toBeLessThanOrEqual(12);
	});
	it('stays inside the 12px gap to the title on its left', () => {
		expect(STAR_HIT.reachLeft).toBeLessThanOrEqual(12);
	});
	it('hit44 hands the size to the component; the default keeps .hit-32', () => {
		const a = render(StarToggle, { app: 'x', hit44: true }).getByRole('button');
		expect(a.className).toContain('star-hit');
		expect(a.getAttribute('style')).toMatch(/--star-hit:\s*44px/);
		const b = render(StarToggle, { app: 'y' }).getByRole('button', { name: 'Star y' });
		expect(b.className).toContain('hit-32');
		expect(b.getAttribute('style')).toBeNull();
	});
});
