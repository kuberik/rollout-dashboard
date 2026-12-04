import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import WaveMark from './WaveMark.svelte';
import { waveMark } from '$lib/view-models/wave-mark';
import { feedMark } from '$lib/view-models/feed-row-state';

/** Held and rolled back share the film's amber, so they must differ by SHAPE on every strip / feed mark. */
const draw = (state: 'held' | 'rolledBack' | 'stuck') => render(WaveMark, { mark: waveMark([{ state }], 'prod') }).container.querySelector('svg')!;

describe('held, paused and rolled back marks (Luka 2026-12-04 13:27: no glyphs in env pills)', () => {
	it('each is the small amber dot with no glyph; the kind and the state word tell them apart', () => {
		for (const k of ['held', 'rolledBack', 'paused'] as const) {
			const m = render(WaveMark, { mark: waveMark([{ state: k as never }], 'prod') }).container.querySelector('svg')!;
			expect(m.getAttribute('data-kinds')).toBe(k);
			expect(m.querySelector('path[stroke]')).toBeNull();
			expect(m.querySelectorAll('path[fill="var(--k-held-solid)"], path[fill]:not([fill="none"])').length).toBe(1);
		}
		expect(draw('held').querySelector('[data-held]')).not.toBeNull();
		expect(draw('rolledBack').querySelector('[data-rolled-back]')).not.toBeNull();
	});
	it('the feed row maps rolled back to its own mark kind, not held', () => {
		expect(feedMark('rolledBack', { markLive: true, recovered: false })).toBe('rolledBack');
		expect(feedMark('held', { markLive: true, recovered: false })).toBe('held');
	});
});

describe('a mixed wave keeps its pie', () => {
	it('done + held draws wedges, never a badge over the done slice', () => {
		const m = render(WaveMark, { mark: waveMark([{ state: 'done' }, { state: 'held' }], 'prod') }).container.querySelector('svg')!;
		expect(m.querySelector('[data-badge]')).toBeNull();
		expect(m.querySelectorAll('path[fill]:not([fill="none"])').length).toBe(2);
	});
});
