/**
 * /dependencies prints the range the Gates tab names for each held checkout-api
 * edge (home-incident). A graph edge drops its range when the held builds ask
 * for different ones; the page reads the per-build contract hold instead.
 *//* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * /dependencies names the Gates tab's cause per environment (home-incident).
 * The staging row reads the staging hold; no row reads another environment's
 * clause for its own.
 */
import { describe, test, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, waitFor } from '@testing-library/svelte';

const state = vi.hoisted(() => ({
	page: {
		params: {} as Record<string, string>,
		url: new URL('http://localhost/dependencies'),
		route: { id: '/dependencies' as string | null },
		status: 200,
		error: null,
		data: {},
		form: null
	}
}));
vi.mock('$app/state', () => state);
vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	invalidateAll: vi.fn(),
	pushState: vi.fn(),
	replaceState: vi.fn(),
	beforeNavigate: vi.fn(),
	afterNavigate: vi.fn()
}));

import WithQueryClient from '$lib/testing/WithQueryClient.svelte';
import Dependencies from './+page.svelte';
import { respondHomeIncident } from '$lib/demo/home-incident';
import { fixture, now, gatesTabCause } from '$lib/view-models/gates-tab-reference.testkit';

afterEach(() => vi.unstubAllGlobals());

const rangeOf = (cause: string) => /until it ships (\S+)/.exec(cause)?.[1] ?? null;

/*
 * THE FILM MAP (exp/overview-film-deps): one card per service, held contracts as chips at the consumer's door. What the page promises,
 * pinned here:
 *  1. a held chip's range is the Gates tab's range for the same rollout (the most specific one any held place asks);
 *  2. the banner's named blocker is drawn on the map;
 *  3. the banner's count is the map's held count (one list, `heldRollouts`).
 * The map measures its own width; jsdom has none, so clientWidth is stubbed to a desktop width.
 */
const chipFor = (container: HTMLElement, consumer: string) => [...container.querySelectorAll(`[data-map-gate][data-consumer="${consumer}"]`)].map((e) => e.textContent?.trim() ?? '');

describe('/dependencies agrees with the Gates tab and its own banner', () => {
	test('held chips print the Gates tab range; the banner blocker is on the map; one held count', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async (input: RequestInfo | URL) => {
				const r = respondHomeIncident('GET', typeof input === 'string' ? input : input.toString(), fixture, now);
				return new Response(r?.body ?? '{}', { status: r?.status ?? 200 });
			})
		);
		const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
		Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1100 });
		try {
			const { container } = render(WithQueryClient, { props: { component: Dependencies as any } });
			await waitFor(() => expect(container.querySelector('[data-map-node]')).not.toBeNull(), { timeout: 15000 });

			// 1. prod: every held region's Gates tab asks ~2.9.0; staging names no range. The service's chip prints the range.
			const prodRanges = ['checkout-api-prod-ap-southeast-2', 'checkout-api-prod-us-east-2'].map((ns) => rangeOf(gatesTabCause(ns)));
			expect(prodRanges).toEqual(['~2.9.0', '~2.9.0']);
			expect(rangeOf(gatesTabCause('checkout-api-staging'))).toBeNull();
			expect(chipFor(container, 'checkout-api')).toContain('~2.9.0');

			// 2. the banner names the top blocker; that blocker is a card on the map
			const banner = container.textContent ?? '';
			const m = /Unblocks the most: (\S+) in (\S+), freeing (\d+) rollouts?/.exec(banner);
			expect(m).not.toBeNull();
			expect(container.querySelector(`[data-map-node="${m![1]}"]`)).not.toBeNull();

			// 3. one held count: the banner's number is the map's
			const held = /(\d+) rollouts? (?:is|are) held by another deploy/.exec(banner)?.[1];
			expect(held).toBe(container.querySelector('[data-map-held]')?.getAttribute('data-map-held'));
		} finally {
			if (desc) Object.defineProperty(HTMLElement.prototype, 'clientWidth', desc);
		}
	}, 30000);
});
