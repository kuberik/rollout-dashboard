/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, waitFor, fireEvent } from '@testing-library/svelte';
import WithQueryClient from '$lib/testing/WithQueryClient.svelte';
import Activity from './+page.svelte';
import { gotoCalls, resetPage } from './page-state-mock.svelte';
import { respond } from '../../lib/messages/fleet-fixture';

vi.mock('$app/state', async () => ({ page: (await import('./page-state-mock.svelte')).page }));
vi.mock('$app/navigation', async () => ({ goto: (await import('./page-state-mock.svelte')).goto, beforeNavigate: () => {}, afterNavigate: () => {}, onNavigate: () => {}, invalidate: async () => {}, invalidateAll: async () => {} }));

/**
 * The failure banner's action is on the SET. One failure: "Open rollout" (it names one object) and the service is in the title.
 * Several: no single-rollout link as the action; the failures are chips (each its own link, three at most, then "+N more"),
 * the button filters the feed to Failed and pressing it again clears the filter; Details lists every failure.
 */
beforeEach(() => {
	resetPage();
	vi.useFakeTimers({ shouldAdvanceTime: true });
	vi.setSystemTime(new Date('2026-09-02T12:00:00Z'));
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

const rollout = (name: string) => ({
	metadata: { name, namespace: `${name}-ns` },
	spec: {},
	status: {
		availableReleases: [],
		releaseCandidates: [],
		gates: [],
		conditions: [],
		history: [{ id: 1, version: { tag: 'v1', version: 'v1' }, timestamp: '2026-09-02T11:00:00Z', bakeStatus: 'Failed' }]
	}
});

async function mount(n: number, extra: any[] = []) {
	const names = Array.from({ length: n }, (_, i) => `svc-${i + 1}`);
	vi.stubGlobal(
		'fetch',
		vi.fn(
			respond({
				rollouts: { items: [...names.map(rollout), ...extra] },
				environments: { items: [] },
				rolloutDependencies: { items: [] },
				clusters: [{ name: 'rollout-a', url: 'https://rollout-a' }],
				clusterErrors: []
			})
		)
	);
	render(WithQueryClient, { props: { component: Activity as any } });
	await waitFor(() => expect(document.querySelector('[data-banner-title]')).toBeTruthy(), { timeout: 5000 });
	await vi.advanceTimersByTimeAsync(300);
	return names;
}
const banner = () => document.querySelector('[data-tour="deploys-failed"]') as HTMLElement;
const title = () => banner().querySelector('[data-banner-title]')!.textContent ?? '';

describe('failure banner: the action acts on the whole set', () => {
	test('N=1: names the service and "Open rollout" links to it', async () => {
		await mount(1);
		expect(title()).toMatch(/^svc-1.* failed$/);
		const open = banner().querySelector('[data-action="open"]') as HTMLAnchorElement;
		expect(open).toBeTruthy();
		expect(open.getAttribute('href')).toContain('svc-1');
		expect(banner().querySelector('[data-action="show-failed"]')).toBeNull();
		expect(banner().querySelectorAll('[data-failed-chip]').length).toBe(0);
	});

	test.each([3, 7])('N=%i: no single-rollout action, chips link each, the button is the Failed filter', async (n) => {
		const names = await mount(n);
		expect(title()).toBe(`${n} deploys failed`);
		expect(banner().querySelector('[data-action="open"]')).toBeNull();
		const chips = [...banner().querySelectorAll<HTMLAnchorElement>('[data-failed-chip]')];
		expect(chips.length).toBe(Math.min(3, n));
		for (const c of chips) expect(names.some((nm) => c.getAttribute('href')!.includes(nm))).toBe(true);
		expect(new Set(chips.map((c) => c.getAttribute('href'))).size).toBe(chips.length);
		const more = banner().querySelector('[data-failed-more]');
		if (n > 3) expect(more?.textContent).toBe(`+${n - 3} more`);
		else expect(more).toBeNull();
		expect(banner().querySelector('[data-action="show-failed"]')?.textContent).toMatch(/Show failed/);
	});

	test('N=7: Details lists all seven, each a link to its own rollout', async () => {
		const names = await mount(7);
		const links = [...banner().querySelectorAll<HTMLAnchorElement>('[data-banner-panel] a')];
		expect(links.length).toBe(7);
		for (const nm of names) expect(links.some((l) => l.getAttribute('href')!.includes(nm))).toBe(true);
	});

	test('the button filters to Failed and pressing again clears it', async () => {
		await mount(3);
		const btn = () => banner().querySelector('[data-action="show-failed"]') as HTMLButtonElement;
		expect(btn().getAttribute('aria-pressed')).toBe('false');
		await fireEvent.click(btn());
		expect(gotoCalls.at(-1)).toContain('kind=failed');
		expect(gotoCalls.at(-1)).toContain('unresolved=1');
		await waitFor(() => expect(btn().getAttribute('aria-pressed')).toBe('true'));
		expect(btn().textContent).toMatch(/Show all/);
		await fireEvent.click(btn());
		expect(gotoCalls.at(-1)).not.toContain('kind');
		await waitFor(() => expect(btn().getAttribute('aria-pressed')).toBe('false'));
	});

	test('Show failed shows exactly the failures the banner counts: a recovered failure leaves the feed', async () => {
		const recovered = rollout('svc-rec');
		recovered.status.history = [
			{ id: 2, version: { tag: 'v2', version: 'v2' }, timestamp: '2026-09-02T11:30:00Z', bakeStatus: 'Succeeded' },
			{ id: 1, version: { tag: 'v1', version: 'v1' }, timestamp: '2026-09-02T11:00:00Z', bakeStatus: 'Failed' }
		];
		await mount(3, [recovered]);
		const feed = () => document.querySelector('[data-section="day"]')?.textContent ?? '';
		await waitFor(() => expect(feed()).toContain('svc-rec'));
		await fireEvent.click(banner().querySelector('[data-action="show-failed"]')!);
		await waitFor(() => expect(feed()).not.toContain('svc-rec'));
		expect(feed()).toContain('svc-1');
		expect(banner().querySelector('[data-action="show-failed"]')?.textContent).toBe('Show all');
	});
});
