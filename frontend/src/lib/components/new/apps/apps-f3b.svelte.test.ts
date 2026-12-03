/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, waitFor } from '@testing-library/svelte';

const st = vi.hoisted(() => ({ page: { params: {} as Record<string, string>, url: new URL('http://localhost/apps?opt=f3b'), route: { id: '/apps' as string | null }, status: 200, error: null, data: {}, form: null } }));
vi.mock('$app/state', () => st);

import WithQueryClient from '$lib/testing/WithQueryClient.svelte';
import Apps from '../../../../routes/apps/+page.svelte';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { filmBandOf } from './apps-index';

/** round 8: /apps?opt=f3b, the refinement of f3 (same bands, same order; every section a Card; the held cause said once) */
afterEach(() => vi.unstubAllGlobals());

describe.each(['calm', 'incident', 'wide'] as const)('/apps?opt=f3b — %s', (scenario) => {
	async function mount() {
		resetDemoState(scenario);
		vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => { const r = respond('GET', typeof input === 'string' ? input : input.toString()); return new Response(r.body ?? '{}', { status: r.status ?? 200 }); }));
		const { container } = render(WithQueryClient, { props: { component: Apps as any } });
		await waitFor(() => expect(container.querySelector('[data-app-card]')).toBeTruthy(), { timeout: 5000 });
		return container;
	}

	test('f3b draws f3\'s bands in f3\'s order, every section a Card, each app once', async () => {
		const c = await mount();
		expect(c.querySelector('[data-apps-film]')?.getAttribute('data-apps-film')).toBe('f3b');
		const bands = [...c.querySelectorAll('[data-apps-band]')].map((s) => s.getAttribute('data-apps-band'));
		expect(bands).toEqual(['failing', 'moving', 'held', 'rest'].filter((b) => bands.includes(b)));
		for (const s of c.querySelectorAll('[data-apps-band]')) {
			expect(s.querySelector('.card-header'), 'every section is a Card').toBeTruthy();
			for (const e of s.querySelectorAll('[data-app-card]')) expect(filmBandOf(e.getAttribute('data-app-word')!)).toBe(s.getAttribute('data-apps-band'));
		}
		const apps = [...c.querySelectorAll('[data-app-card]')].map((e) => e.getAttribute('data-app-card'));
		expect(new Set(apps).size).toBe(apps.length);
	});

	test('the held cause is said once: a group row, then its apps; no row repeats "Held by"', async () => {
		const c = await mount();
		const list = c.querySelector('[data-held-list]');
		if (!list) return;
		const items = [...list.children];
		expect(items[0]?.hasAttribute('data-held-group')).toBe(true);
		const keys = items.filter((e) => e.hasAttribute('data-held-group')).map((e) => e.getAttribute('data-held-group'));
		expect(new Set(keys).size).toBe(keys.length);
		expect(list.textContent).not.toMatch(/Held by/);
	});

	test('time in state is one form ("for …") wherever it is shown', async () => {
		const c = await mount();
		for (const e of c.querySelectorAll('[data-apl-age]')) { const t = e.textContent?.trim() ?? ''; if (t) expect(t).toMatch(/^for \S+$/); }
	});

	test('exactly one primary Roll back when anything fails, none otherwise', async () => {
		const c = await mount();
		const rb = c.querySelectorAll('[data-action="rollback"]');
		expect(c.querySelectorAll('.btn-primary').length).toBe(rb.length ? 1 : 0);
		if (rb.length) expect(rb[0]).toHaveClass('btn-primary');
	});
});
