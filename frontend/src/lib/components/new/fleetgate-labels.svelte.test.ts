// label-grouping: a list route's `labels` FleetGate must own the live-source slot although the layout's bare gate installed first
// (otherwise the URL label filter never reaches the page), and the nav's Home badge must keep the app-wide (unfiltered) count.
import { test, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, waitFor } from '@testing-library/svelte';

const state = vi.hoisted(() => ({
	page: { params: {} as Record<string, string>, url: new URL('http://localhost/apps'), route: { id: null as string | null }, status: 200, error: null, data: {}, form: null }
}));
vi.mock('$app/state', () => state);
vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidateAll: vi.fn(), pushState: vi.fn(), replaceState: vi.fn(), beforeNavigate: vi.fn(), afterNavigate: vi.fn() }));

import Harness from '$lib/testing/LabelGatesHarness.svelte';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { installLiveSource, liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { homeAskCount } from './home-page';

afterEach(() => { installLiveSource(null); vi.unstubAllGlobals(); });

function stubFetch() {
	vi.stubGlobal('fetch', vi.fn(async (req: unknown) => {
		const url = String(typeof req === 'string' ? req : ((req as { url?: string })?.url ?? req));
		const r = respond('GET', url.replace(/^https?:\/\/[^/]+/, ''));
		return new Response(r.body ?? '{}', { status: r.status ?? 200, headers: { 'Content-Type': 'application/json' } });
	}));
}

test('the labels gate takes the slot from the bare gate and narrows rollouts by the URL label filter', async () => {
	resetDemoState('calm');
	stubFetch();
	const all = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}').rollouts.items as { metadata: { labels?: Record<string, string> } }[];
	const payments = all.filter((r) => r.metadata.labels?.team === 'payments').length;
	expect(payments).toBeGreaterThan(0);
	expect(payments).toBeLessThan(all.length);
	state.page.url = new URL('http://localhost/apps?label.team=payments');
	render(Harness);
	await waitFor(() => expect(liveSource()?.labelFiltered).toBe(true), { timeout: 8000 });
	const s = liveSource()!;
	expect(s.rollouts.length).toBe(payments);
	expect(s.rollouts.every((r) => r.metadata?.labels?.team === 'payments')).toBe(true);
	// the menus' universe is the unfiltered fleet's
	expect(s.labelUniverse?.find((k) => k.key === 'team')?.values.length).toBeGreaterThan(1);
});

test('the Home badge is the app-wide count on a filtered page, including a deep link with no earlier unfiltered read (R1-QA-5)', async () => {
	resetDemoState('incident');
	stubFetch();
	state.page.url = new URL('http://localhost/apps');
	const first = render(Harness);
	await waitFor(() => expect(liveSource()).not.toBeNull(), { timeout: 8000 });
	const unfiltered = homeAskCount();
	expect(unfiltered).not.toBeNull();
	first.unmount();
	installLiveSource(null);
	state.page.url = new URL('http://localhost/apps?label.team=no-such-team');
	render(Harness);
	await waitFor(() => expect(liveSource()?.labelFiltered).toBe(true), { timeout: 8000 });
	expect(liveSource()!.rollouts.length).toBe(0);
	expect(liveSource()!.unfiltered?.rollouts.length).toBeGreaterThan(0);
	expect(homeAskCount()).toBe(unfiltered);
});
