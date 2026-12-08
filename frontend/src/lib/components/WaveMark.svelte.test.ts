import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import { readFileSync } from 'node:fs';
import WaveMark from './WaveMark.svelte';
import { waveMark, type MarkSiteState } from '$lib/view-models/wave-mark';

const draw = (states: MarkSiteState[]) => render(WaveMark, { mark: waveMark(states.map((state) => ({ state })), 'Wave 1') }).container.querySelector('svg')!;

describe('WaveMark: a recovered place is the failed disc with its fill taken out', () => {
	const ring = (recovered: boolean) => render(WaveMark, { mark: waveMark([{ state: 'failed', recovered }], 'prod') }).container.querySelector('svg')!;
	it('a 1.5px danger ring, no fill, no filled path', () => {
		const svg = ring(true);
		expect(svg.getAttribute('data-kinds')).toBe('recovered');
		const c = svg.querySelector('circle[stroke-width="1.5"]')!;
		expect([c.getAttribute('fill'), c.getAttribute('stroke'), c.getAttribute('r')]).toEqual(['none', 'var(--k-danger-solid)', '2.25']);
		expect(svg.querySelector('path[fill]:not([fill="none"])')).toBeNull();
		// Luka 2026-12-04 13:27: no glyph inside the mark, so no "!" (the small ring is the whole mark)
		expect(svg.querySelector('path[data-bang]')).toBeNull();
	});
	it('a failing place is still the solid disc', () => {
		const svg = ring(false);
		expect(svg.getAttribute('data-kinds')).toBe('failed');
		// failed = the small solid danger dot, no glyph (Luka 2026-12-04 13:27: no icons in env pills)
		expect(svg.querySelector('path[data-badge="failed"][fill="var(--k-danger-solid)"]')).not.toBeNull();
		expect(svg.querySelector('path[stroke="#fff"], path[fill="#fff"]')).toBeNull();
		expect(svg.querySelector('circle[stroke-width="1.5"]')).toBeNull();
	});
	it('in a pie the ring is clipped to its slice', () => {
		const svg = render(WaveMark, { mark: waveMark([{ state: 'failed' }, { state: 'failed', recovered: true }]) }).container.querySelector('svg')!;
		expect(svg.querySelector('circle[stroke-width="1.5"]')!.getAttribute('clip-path')).toMatch(/^url\(#wm\d+-c1\)$/);
		expect(svg.querySelector('path[fill="var(--k-danger-solid)"]')).not.toBeNull();
	});
});

describe('WaveMark', () => {
	it('is the same 16px box in every state (0px rule)', () => {
		for (const st of ['done', 'checking', 'deploying', 'held', 'failed', 'notreached'] as MarkSiteState[]) {
			const svg = draw([st]);
			expect([svg.getAttribute('width'), svg.getAttribute('height'), svg.getAttribute('viewBox')]).toEqual(['16', '16', '0 0 16 16']);
		}
		const mixed = draw(['done', 'checking']);
		expect([mixed.getAttribute('width'), mixed.getAttribute('height')]).toEqual(['16', '16']);
	});
	it('carries an accessible label that sums its sites', () => {
		expect(draw(['done', 'checking']).getAttribute('aria-label')).toBe('Wave 1: 1 deployed, 1 checking');
	});
	it('draws a pie slice per state and no icon glyph', () => {
		const svg = draw(['done', 'checking']);
		expect(svg.getAttribute('data-kinds')).toBe('done checking');
		expect(svg.querySelector('.wm-solid')).not.toBeNull();
		expect(svg.querySelector('line, polyline, text')).toBeNull();
	});
	it('only checking breathes and only deploying sweeps', () => {
		expect(draw(['done']).querySelector('.wm-breathe, .wm-sweep')).toBeNull();
		expect(draw(['checking']).querySelector('.wm-breathe')).not.toBeNull(); // checking breathes inside its dot
		/* the sweep is an HTML overlay beside the mark's svg (composited), in the same 16px box */
		const box = (states: MarkSiteState[]) => render(WaveMark, { mark: waveMark(states.map((state) => ({ state })), 'Wave 1') }).container;
		expect(box(['deploying']).querySelector('.wm-box > .wm-sweep-clip > .wm-sweep')).not.toBeNull(); // a lone deploying place is the small dot with its sweep
		expect(box(['done', 'deploying']).querySelectorAll('.wm-sweep')).toHaveLength(1);
		expect(box(['done']).querySelector('.wm-box')).toBeNull(); // no deploying slice: the bare svg, as before
	});
	it('reduced motion is static: animations exist only inside no-preference, transform and opacity only', () => {
		const src = readFileSync('src/lib/components/WaveMark.svelte', 'utf8');
		const css = src.slice(src.indexOf('<style>'));
		const outside = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\t\}\n/, '');
		expect(outside).not.toMatch(/animation\s*:/);
		expect(css).toMatch(/prefers-reduced-motion: reduce\) \{[\s\S]*\.wm-sweep[\s\S]*opacity: 0[\s\S]*\.wm-track[\s\S]*fill-opacity: 1/);
		expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*animation: wm-breathe[\s\S]*animation: wm-sweep/);
		const keyframes = css.slice(css.indexOf('@keyframes'));
		expect(keyframes.match(/[a-z-]+(?=\s*:)/g)!.filter((p) => !['opacity', 'transform'].includes(p))).toEqual([]);
	});
});
