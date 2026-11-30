/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Round 5 (lane activity): the feed row is a ledger row. State = one neutral word + a small filled mark; the change title (GitHub's
 * answer for the build's own sha, the History tab's lookup) sits over build → build; no coloured clause, no "manual" tag.
 */
import { describe, test, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, waitFor } from '@testing-library/svelte';
import WithQueryClient from '$lib/testing/WithQueryClient.svelte';
import Activity from './+page.svelte';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';

afterEach(() => vi.unstubAllGlobals());

function stub() {
	resetDemoState('incident');
	vi.stubGlobal('fetch', vi.fn(async (input: any, init?: any) => {
		const url = String(typeof input === 'string' ? input : (input?.url ?? input));
		const path = url.replace(/^https?:\/\/[^/]+/, '');
		const r = respond((init?.method ?? 'GET') as string, path);
		return new Response(r.body ?? '', { status: r.status, headers: r.headers });
	}));
}

describe('/activity ledger rows', { timeout: 30_000 }, () => {
	test('each row: one capitalised state word in neutral ink, a filled mark, no sentence clause', async () => {
		stub();
		render(WithQueryClient, { props: { component: Activity as any } });
		await waitFor(() => expect(document.querySelectorAll('[data-feed-row]').length).toBeGreaterThan(3), { timeout: 10_000 });
		for (const r of document.querySelectorAll('[data-feed-row]')) {
			const w = r.querySelector('[data-feed-word]')!;
			expect(w.textContent).toMatch(/^(Deployed|Promoted|Rolled back|Failed|Deploying|Checking|Paused|Held|Approved|Pinned)$/);
			expect(w.className).not.toMatch(/text-(danger|warning|success|accent|held|progress)/);
			expect(r.querySelector('[data-wave-mark], .flr-dot')).toBeTruthy();
		}
		expect(document.body.textContent).not.toMatch(/failed its health check|is deploying|is checking/);
		expect(document.querySelector('[data-feed-row] [data-deploy-mark]')).toBeNull();
	});
	test('a failure keeps its kind as a neutral second word; a rollback is the amber dot, never the held orange', async () => {
		stub();
		render(WithQueryClient, { props: { component: Activity as any } });
		await waitFor(() => expect(document.querySelectorAll('[data-feed-row]').length).toBeGreaterThan(3), { timeout: 10_000 });
		const rows = [...document.querySelectorAll('[data-feed-row]')];
		const failed = rows.filter((r) => r.querySelector('[data-feed-word]')?.textContent === 'Failed');
		expect(failed.length).toBeGreaterThan(0);
		for (const r of failed) {
			const k = r.querySelector('[data-feed-kind]')!;
			expect(k.textContent).toMatch(/^ ?· (health check|deploy)$/);
			expect(k.className).not.toMatch(/text-(danger|warning|success|accent|held|progress)/);
		}
		for (const r of rows.filter((r) => r.querySelector('[data-feed-word]')?.textContent === 'Rolled back')) {
			expect(r.getAttribute('data-mark')).toBe('rolledBack');
			expect(r.querySelector('.flr-dot-rb')).toBeTruthy();
			expect(r.querySelector('[data-wave-mark]')).toBeNull();
		}
		for (const r of rows.filter((r) => r.querySelector('[data-feed-word]')?.textContent !== 'Failed')) expect(r.querySelector('[data-feed-kind]')).toBeNull();
	});
	test('the change title comes from the build\'s own commit', async () => {
		stub();
		render(WithQueryClient, { props: { component: Activity as any } });
		await waitFor(() => expect(document.querySelectorAll('[data-feed-title]').length).toBeGreaterThan(0), { timeout: 15_000 });
		const t = document.querySelector('[data-feed-title]')!.textContent!.trim();
		expect(t.length).toBeGreaterThan(5);
		expect(t).not.toMatch(/^[0-9a-f]{7,40}$/);
	});
});
