import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import WaveMark from './WaveMark.svelte';
import { waveMark } from '$lib/view-models/wave-mark';
import { feedMark } from '$lib/view-models/feed-row-state';

/** Held and rolled back share the film's amber, so they must differ by SHAPE on every strip / feed mark. */
const draw = (state: 'held' | 'rolledBack' | 'stuck') => render(WaveMark, { mark: waveMark([{ state }], 'prod') }).container.querySelector('svg')!;

describe('held vs rolled back mark shapes', () => {
	it('held is the solid disc; rolled back is a ring badge with a back arrow, never a plain disc', () => {
		const held = draw('held');
		const rb = draw('rolledBack');
		expect(held.querySelector('[data-rolled-back]')).toBeNull();
		expect(held.querySelector('path[fill]:not([fill="none"])')).not.toBeNull();
		expect(rb.querySelector('circle[data-rolled-back]')).not.toBeNull();
		expect(rb.querySelector('path[fill]:not([fill="none"])')).toBeNull();
		expect(rb.querySelector('path[stroke]')).not.toBeNull();
		expect(held.innerHTML).not.toBe(rb.innerHTML);
		expect(rb.getAttribute('data-kinds')).toBe('rolledBack');
	});
	it('the feed row maps rolled back to its own mark kind, not held', () => {
		expect(feedMark('rolledBack', { markLive: true, recovered: false })).toBe('rolledBack');
		expect(feedMark('held', { markLive: true, recovered: false })).toBe('held');
	});
});

describe('paused is its own shape too', () => {
	it('paused = ring badge with bars; not the held disc, not the rolled-back arrow', () => {
		const p = render(WaveMark, { mark: waveMark([{ state: 'paused' as never }], 'prod') }).container.querySelector('svg')!;
		const h = draw('held');
		const rb = draw('rolledBack');
		expect(p.getAttribute('data-kinds')).toBe('paused');
		expect(p.querySelector('circle[data-paused]')).not.toBeNull();
		expect(p.innerHTML).not.toBe(h.innerHTML);
		expect(p.innerHTML).not.toBe(rb.innerHTML);
	});
});
