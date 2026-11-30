/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor } from '@testing-library/svelte';

/**
 * exp/overview-film fix 2 (Luka, 2026-11-30): Resources and Recent events are compact side cards under Health checks, the film's
 * right column; the full-width "Details" disclosure is gone. In its own file because `vi.mock` is hoisted per file.
 */
const state = vi.hoisted(() => ({
	page: {
		params: {} as Record<string, string>,
		url: new URL('http://localhost/'),
		route: { id: null as string | null },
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
import RolloutDetail from './+page.svelte';
import { fleet, respond } from '$lib/messages/fleet-fixture';

afterEach(() => vi.unstubAllGlobals());

const DETAIL = /\/api\/(?:clusters\/[^/]+\/)?rollouts\/[^/]+\/[^/]+(\?|$)/;
const EVENTS = /\/rollouts\/[^/]+\/[^/]+\/events/;
const NOW = Date.now();
const events = Array.from({ length: 5 }, (_, i) => ({
	type: 'Normal',
	reason: `Reason${i}`,
	message: `message ${i}`,
	lastTimestamp: new Date(NOW - i * 60_000).toISOString(),
	involvedObject: { kind: 'Deployment', name: `app-${i}` }
}));

async function mount() {
	state.page.params = { cluster: 'rollout-a', namespace: 'alpha-dev', name: 'alpha-app' };
	const payload = fleet();
	const one: any = JSON.parse(JSON.stringify(payload.rollouts.items[0]));
	one.spec = { ...(one.spec ?? {}), healthCheckSelector: { matchLabels: { app: 'alpha' } } };
	const list = respond(payload) as any;
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: any) => {
			const url = String(typeof input === 'string' ? input : (input?.url ?? input));
			const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
			if (url.includes('/permissions')) return json({ permissions: { update: true, patch: true } });
			if (/\/health-checks/.test(url))
				return json({ healthChecks: [{ metadata: { name: 'error-rate', namespace: 'alpha-dev' }, spec: { class: 'datadog' }, status: { status: 'Healthy' } }] });
			if (/managed-resources/.test(url))
				return json({ managedResources: [{ name: 'web', namespace: 'alpha-dev', groupVersionKind: 'apps/v1/Deployment', status: 'Ready' }] });
			if (EVENTS.test(url)) return json({ events });
			if (DETAIL.test(url)) return json({ rollout: one, kustomizations: { items: [{ metadata: { name: 'alpha-app', namespace: 'alpha-dev' }, status: {} }] }, environment: payload.environments.items[0], rolloutGates: { items: [] } });
			return list(input);
		})
	);
	const r = render(WithQueryClient, { props: { component: RolloutDetail as any } });
	await waitFor(() => expect(screen.getAllByText(/alpha-app/i).length).toBeGreaterThan(0), { timeout: 5000 });
	return r.container;
}

const titleOf = (c: HTMLElement, t: string) =>
	[...c.querySelectorAll('h2, h3')].find((e) => e.textContent?.trim() === t) as HTMLElement | undefined;

describe('Resources and Recent events are side cards under Health checks', () => {
	test('no Details disclosure; Health checks, Resources, Recent events share one column in that order', { timeout: 30000 }, async () => {
		const c = await mount();
		await waitFor(() => { for (const t of ['Health checks', 'Resources', 'Recent events']) expect(titleOf(c, t), t).toBeDefined(); }, { timeout: 25000 });
		expect(c.querySelector('[data-overview-details]')).toBeNull();
		expect(c.querySelector('details.ov-more')).toBeNull();
		expect([...c.querySelectorAll('summary')].some((e) => e.textContent?.includes('Details'))).toBe(false);
		const [hc, res, ev] = ['Health checks', 'Resources', 'Recent events'].map((t) => titleOf(c, t)!);
		expect(hc && res && ev).toBeTruthy();
		const rail = hc.closest('.ov-split > div:last-child') as HTMLElement;
		expect(rail).not.toBeNull();
		expect(rail.contains(res) && rail.contains(ev)).toBe(true);
		expect(hc.compareDocumentPosition(res) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(res.compareDocumentPosition(ev) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	test('Recent events shows three rows at most and All events links to the Logs tab', { timeout: 30000 }, async () => {
		const c = await mount();
		await waitFor(() => expect(titleOf(c, 'Recent events')).toBeDefined(), { timeout: 25000 });
		const card = titleOf(c, 'Recent events')!.closest('section, div.card, [data-card]') ?? titleOf(c, 'Recent events')!.parentElement!.parentElement!.parentElement!;
		await waitFor(() => expect(card.textContent).toContain('Reason0'));
		expect([...card.querySelectorAll('p')].filter((p) => /^message \d$/.test(p.textContent ?? '')).length).toBe(3);
		expect(card.textContent).not.toContain('Reason3');
		const link = card.querySelector('a[data-all-events]') as HTMLAnchorElement;
		expect(link.textContent).toContain('All events');
		expect(link.getAttribute('href')).toMatch(/\/rollouts\/rollout-a\/alpha-dev\/alpha-app\/logs$/);
	});

	test('Resources opens collapsed', { timeout: 30000 }, async () => {
		const c = await mount();
		await waitFor(() => expect(titleOf(c, 'Resources')).toBeDefined(), { timeout: 25000 });
		const card = titleOf(c, 'Resources')!.parentElement!.parentElement!.parentElement!;
		expect(card.querySelector('[aria-expanded="true"]')).toBeNull();
	});
});
