/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect, vi, afterEach, beforeAll } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, waitFor } from '@testing-library/svelte';

/**
 * A History row's outcome word ("Failed after 10m of checks") follows the health rule: a check failing now reads in danger ink, the head
 * deploy whose checks are all OK again reads neutral. Renders the real page on the health-failures demo: catalog-api (failed, its check
 * recovered) and orders-hub (failed, checks still failing).
 */
const store = vi.hoisted(() => ({ value: null as any }));
vi.mock('$app/stores', async () => {
	const { writable } = await import('svelte/store');
	const page = writable({
		params: { cluster: 'prod', namespace: 'catalog-api-prod-default', name: 'catalog-api' },
		url: new URL('http://localhost/rollouts/prod/catalog-api-prod-default/catalog-api/history'),
		route: { id: null },
		status: 200,
		error: null,
		data: {},
		form: null,
		state: {}
	});
	store.value = page;
	return { page, navigating: writable(null), updated: { subscribe: writable(false).subscribe, check: async () => false } };
});
vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	invalidateAll: vi.fn(),
	pushState: vi.fn(),
	replaceState: vi.fn(),
	beforeNavigate: vi.fn(),
	afterNavigate: vi.fn()
}));

import WithQueryClient from '$lib/testing/WithQueryClient.svelte';
import History from './+page.svelte';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { install } from '$lib/demo/health-failures-fixtures';

beforeAll(() => install(true));
afterEach(() => vi.unstubAllGlobals());

function open(app: string) {
	resetDemoState('calm');
	const ns = `${app}-prod-default`;
	store.value.update((p: any) => ({
		...p,
		params: { cluster: 'prod', namespace: ns, name: app },
		url: new URL(`http://localhost/rollouts/prod/${ns}/${app}/history`)
	}));
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: any, init?: any) => {
			const url = String(typeof input === 'string' ? input : (input?.url ?? input));
			const r = respond((init?.method ?? 'GET') as string, url.replace(/^https?:\/\/[^/]+/, ''));
			return new Response(r.body ?? '', { status: r.status, headers: r.headers });
		})
	);
	render(WithQueryClient, { props: { component: History as any } });
}

/** the head row's outcome word, once the live checks have answered (the header's own failing/failed word appears with them) */
async function headOutcome(): Promise<HTMLElement> {
	let el: HTMLElement | null = null;
	await waitFor(
		() => {
			el = document.querySelector('[data-outcome-word]');
			expect(el?.textContent).toBe('Failed');
		},
		{ timeout: 10_000 }
	);
	return el!;
}

describe('History: the outcome word follows failing vs failed', { timeout: 30_000 }, () => {
	test('a recovered head deploy reads Failed in neutral ink', async () => {
		open('catalog-api');
		const el = await headOutcome();
		await waitFor(() => expect(el.className).toContain('text-fg-muted'), { timeout: 10_000 });
		expect(el.className).not.toContain('text-danger');
	});
	test('a head deploy whose check is failing now keeps danger ink', async () => {
		open('orders-hub');
		const el = await headOutcome();
		await new Promise((r) => setTimeout(r, 1000));
		expect(el.className).toContain('text-danger');
	});
});

// Ship lane tabs (2026-11-30): the Summary rail is gone; the Deploys card rollup carries the failed count, with the same ink rule.
describe('History: the Deploys rollup failed count follows failing vs failed', { timeout: 30_000 }, () => {
	const count = async (): Promise<HTMLElement> => {
		await headOutcome();
		let el: HTMLElement | null = null;
		await waitFor(() => { el = document.querySelector('[data-deploys-failed]'); expect(el).not.toBeNull(); }, { timeout: 10_000 });
		await new Promise((r) => setTimeout(r, 1000));
		return el!;
	};
	test('a recovered head deploy: the count is not in danger ink', async () => {
		open('catalog-api');
		expect((await count()).querySelector('.text-danger')).toBeNull();
	});
	test('a head deploy failing now: the count is in danger ink', async () => {
		open('orders-hub');
		expect((await count()).querySelector('.text-danger')).not.toBeNull();
	});
});

describe('History: the head row glyph follows failing vs failed', { timeout: 30_000 }, () => {
	test('a recovered head deploy draws the ring', async () => {
		open('catalog-api');
		await headOutcome();
		await waitFor(() => expect(document.querySelector('[data-head-recovered] span.rounded-full')!.className).toContain('ring-[1.5px]'), { timeout: 10_000 });
	});
	test('a head deploy failing now keeps the solid glyph', async () => {
		open('orders-hub');
		await headOutcome();
		await new Promise((r) => setTimeout(r, 1000));
		expect(document.querySelector('[data-head-recovered]')).toBeNull();
	});
});

// Ship lane tabs (2026-11-30): History is one focal column; commit titles wrap, never truncate.
describe('History: one column below 1920, titles never truncate', { timeout: 30_000 }, () => {
	test('no Summary or Recent events rail; row titles carry no truncate', async () => {
		open('orders-hub');
		await headOutcome();
		expect(document.querySelectorAll('.deploy-ledger .deploy-row').length).toBeGreaterThan(0);
		expect(document.querySelectorAll('.deploy-ledger .t-body.truncate').length).toBe(0);
		// Rail rule (2026-11-30 11:50): the Summary may appear only in the 1920+ rail, hidden below it; Recent events never.
		const rail = document.querySelector<HTMLElement>('[data-history-rail]');
		expect(rail?.className).toMatch(/(^|\s)hidden(\s|$)/);
		expect(rail?.className).toContain('rail:flex');
		const outside = [...document.querySelectorAll('h2, h3')].filter((h) => !rail?.contains(h)).map((h) => h.textContent?.trim());
		expect(outside).not.toContain('Summary');
		expect(document.body.textContent).not.toMatch(/Recent events/);
	});
});
