/* eslint-disable @typescript-eslint/no-explicit-any */
/** Home truth fix (2026-12-04): while its sources load, a Home card prints no count and no "Nothing"/"None" sentence; it draws skeletons. */
import { it, expect, afterEach, vi } from 'vitest';
import { render } from '@testing-library/svelte';
import YourChanges from './h2b/YourChanges.svelte';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));
afterEach(() => installLiveSource(null));
const WORDS = /nothing|none|no change|\d+ (in flight|coming|landed)/i;

it('Your changes: loading prints no count and no "Nothing"/"None", and draws skeleton rows', () => {
	const F: any = { needs: [], tracks: [], landedToday: null, loading: true, fleet: { trouble: [], deploys: [] }, counts: {} };
	const { container } = render(YourChanges, { props: { F, calmPrefix: true } });
	expect(container.textContent).toContain('Your changes');
	expect(container.textContent).not.toMatch(WORDS);
	expect(container.textContent).not.toMatch(/needs you/i);
	expect(container.querySelectorAll('[data-yc-loading] li').length).toBe(3);
});

it('Your changes: loaded and empty says so', () => {
	const F: any = { needs: [], tracks: [], landedToday: null, loading: false, fleet: { trouble: [], deploys: [] }, counts: {} };
	const { container } = render(YourChanges, { props: { F } });
	expect(container.textContent).toContain('Nothing of yours in flight');
});
