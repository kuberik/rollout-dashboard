/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, waitFor } from '@testing-library/svelte';

const st = vi.hoisted(() => ({ page: { params: {} as Record<string, string>, url: new URL('http://localhost/apps?opt=f3c'), route: { id: '/apps' as string | null }, status: 200, error: null, data: {}, form: null } }));
vi.mock('$app/state', () => st);

import WithQueryClient from '$lib/testing/WithQueryClient.svelte';
import Apps from '../../../../routes/apps/+page.svelte';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { filmBandOf } from './apps-index';

/** round 8: /apps?opt=f3c, f3b with the env lanes named ONCE per card and a mark per lane on every row */
afterEach(() => vi.unstubAllGlobals());

describe.each(['calm', 'incident', 'wide'] as const)('/apps?opt=f3c — %s', (scenario) => {
	async function mount() {
		resetDemoState(scenario);
		vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => { const r = respond('GET', typeof input === 'string' ? input : input.toString()); return new Response(r.body ?? '{}', { status: r.status ?? 200 }); }));
		const { container } = render(WithQueryClient, { props: { component: Apps as any } });
		await waitFor(() => expect(container.querySelector('[data-app-card]')).toBeTruthy(), { timeout: 5000 });
		return container;
	}

	test('f3c keeps f3\'s bands and order; every card names its lanes once, and every row has one lane cell per named lane', async () => {
		const c = await mount();
		expect(c.querySelector('[data-apps-film]')?.getAttribute('data-apps-film')).toBe('f3c');
		const bands = [...c.querySelectorAll('[data-apps-band]')].map((s) => s.getAttribute('data-apps-band'));
		expect(bands).toEqual(['failing', 'moving', 'held', 'rest'].filter((b) => bands.includes(b)));
		for (const s of c.querySelectorAll('[data-apps-band]')) {
			const heads = s.querySelectorAll('[data-lane-head]');
			expect(heads.length, 'one lane head per card').toBe(1);
			const n = heads[0].querySelectorAll('.ar-lane').length;
			for (const row of s.querySelectorAll('[data-app-card]')) {
				expect(filmBandOf(row.getAttribute('data-app-word')!)).toBe(s.getAttribute('data-apps-band'));
				expect(row.querySelectorAll('[data-lanes] [data-lane]').length).toBe(n);
			}
		}
	});

	test('no row repeats a lane name: the names live in the card\'s lane head only', async () => {
		const c = await mount();
		for (const row of c.querySelectorAll('[data-app-card] [data-lanes]')) expect(row.textContent?.trim()).toBe('');
		expect(c.querySelector('[data-app-card] .env-row')).toBeNull();
	});

	test('exactly one primary Roll back when anything fails, none otherwise', async () => {
		const c = await mount();
		const rb = c.querySelectorAll('[data-action="rollback"]');
		expect(c.querySelectorAll('.btn-primary').length).toBe(rb.length ? 1 : 0);
	});
});
