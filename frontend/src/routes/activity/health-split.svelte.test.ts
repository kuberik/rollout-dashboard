/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect, vi, afterEach, beforeAll } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, waitFor } from '@testing-library/svelte';
import WithQueryClient from '$lib/testing/WithQueryClient.svelte';
import Activity from './+page.svelte';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { install } from '$lib/demo/health-failures-fixtures';

beforeAll(() => install(true));
afterEach(() => vi.unstubAllGlobals());

function stub(opts: { hold?: boolean; fail?: boolean } = {}) {
	resetDemoState('calm');
	vi.stubGlobal('fetch', vi.fn(async (input: any, init?: any) => {
		const url = String(typeof input === 'string' ? input : (input?.url ?? input));
		const path = url.replace(/^https?:\/\/[^/]+/, '');
		if (opts.hold && path.includes('/health-checks')) return new Promise<Response>(() => {});
		if (opts.fail && path.includes('/health-checks')) return new Response('boom', { status: 500 });
		const r = respond((init?.method ?? 'GET') as string, path);
		return new Response(r.body ?? '', { status: r.status, headers: r.headers });
	}));
}
const rollups = () => [...document.querySelectorAll('[data-rollup]')].map((e) => e.textContent!.replace(/\s+/g, ' ').trim());

const part = (rollup: Element, re: RegExp) => [...rollup.children].find((c) => re.test(c.textContent ?? ''))!;
/* round 5: the word is neutral ("Failed"); the mark (data-mark) carries failing / recovered / resolved */
const failedRows = () => [...document.querySelectorAll('[data-feed-row]')].filter((r) => r.querySelector('[data-feed-word]')?.textContent === 'Failed');
const markOf = (app: string) => failedRows().filter((r) => r.querySelector('.flr-nm')?.textContent === app).map((r) => r.getAttribute('data-mark'));
const loaded = async () => waitFor(() => expect(rollups().some((t) => /deploys?/.test(t))).toBe(true), { timeout: 10_000 });

describe('Activity: the failing / failed split', { timeout: 30_000 }, () => {
	test('the Deploys header and a day-card rollup ink only the failing part', async () => {
		stub();
		render(WithQueryClient, { props: { component: Activity as any } });
		await loaded();
		await waitFor(() => expect(rollups()[0]).toContain('failed'), { timeout: 10_000 });
		// the facts row states the count (colour only on failed), the day card inks the failing part
		expect(document.querySelector('[data-act-facts]')?.textContent?.replace(/\s+/g, ' ')).toMatch(/^ ?176 deploys/);
		for (const r of [...document.querySelectorAll('[data-rollup]')].slice(0, 1)) {
			expect(part(r, /\d+ failing/).className).toMatch(/(?:^|\s)text-fg(?:\s|$)/);
			expect(part(r, /\d+ failed/).className).not.toMatch(/(?:^|\s)text-fg(?:\s|$)/);
		}
	});
	test('day-card rows: a failure no longer failing takes a quiet mark, a failure failing now the danger disc; the word never colours', async () => {
		stub();
		render(WithQueryClient, { props: { component: Activity as any } });
		await loaded();
		await waitFor(() => expect(rollups()[0]).toContain('failed'), { timeout: 10_000 });
		for (const app of ['catalog-api', 'search-indexer']) {
			expect(markOf(app).length).toBeGreaterThan(0);
			expect(markOf(app)[0]).not.toBe('failed');
		}
		for (const app of ['orders-hub', 'checkout-gateway']) expect(markOf(app)[0]).toBe('failed');
		for (const w of document.querySelectorAll('[data-feed-word]')) expect(w.className).not.toMatch(/danger|warning|success|accent/);
	});
	test('before the fleet health checks answer, the rollups show only the count', async () => {
		stub({ hold: true });
		render(WithQueryClient, { props: { component: Activity as any } });
		await loaded();
		await new Promise((r) => setTimeout(r, 1000));
		/* 176: bypass-demo.ts adds pricing-api prod (the cooldown-held rollout), one deploy. 175 (was 216): history-depth.ts moves the older deploys of short-span apps back to when their change merged, so 41 of them leave the 30-day window. Before that: search-indexer carries one build newer than its failed prod head (live in dev and staging), two more deploys in the window; recommender-svc's next build (9d1f7a3, containment mock) adds two more */
		expect(document.querySelector('[data-act-facts]')?.textContent?.replace(/\s+/g, ' ')).toMatch(/^ ?176 deploys/);
		expect(rollups()[0]).toBe('49 deploys');
	});
	test('before the fleet health checks answer, a current failure stays the solid disc (never a ring that later turns red)', async () => {
		stub({ hold: true });
		render(WithQueryClient, { props: { component: Activity as any } });
		await loaded();
		await new Promise((r) => setTimeout(r, 1000));
		expect(failedRows().length).toBeGreaterThan(0);
		expect(failedRows().some((r) => r.getAttribute('data-mark') === 'recovered')).toBe(false);
		expect(markOf('catalog-api')[0]).toBe('failed');
	});
	test('when the health-check query fails, the history snapshot answers: failed rows read failing, the rollup counts them failing', async () => {
		stub({ fail: true });
		render(WithQueryClient, { props: { component: Activity as any } });
		await loaded();
		await waitFor(() => expect(rollups()[0]).toContain('failing'), { timeout: 10_000 });
		expect(rollups()[0]).not.toContain(' failed');
		expect(markOf('catalog-api')[0]).toBe('failed');
		expect(markOf('orders-hub')[0]).toBe('failed');
	});
	test('a recovered current failure draws the ring, a failing one the solid disc', async () => {
		stub();
		render(WithQueryClient, { props: { component: Activity as any } });
		await loaded();
		await waitFor(() => expect(rollups()[0]).toContain('failed'), { timeout: 10_000 });
		const kinds = (app: string) => failedRows().find((r) => r.querySelector('.flr-nm')?.textContent === app)!.querySelector('[data-wave-mark]')!.getAttribute('data-kinds');
		expect(kinds('catalog-api')).toBe('recovered');
		expect(kinds('orders-hub')).toBe('failed');
	});
});
