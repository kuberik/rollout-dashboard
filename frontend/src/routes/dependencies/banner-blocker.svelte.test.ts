/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * /dependencies' banner names the blocker that unblocks the most (home-incident). The map replaced the old rail, whose first row was
 * `buildLanes(...).blockers[0]` with `frees.length` rollouts under it; the banner must say exactly that blocker, its environment and that
 * freed count, link to that blocker's rollout, and keep saying it while a search narrows the map (`?q=`).
 */
import { describe, test, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, waitFor } from '@testing-library/svelte';

const state = vi.hoisted(() => ({
	page: {
		params: {} as Record<string, string>,
		url: new URL('http://localhost/dependencies?banner=v1'),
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
import { fixture, now, fleet, environments, list } from '$lib/view-models/gates-tab-reference.testkit';
import { buildLanes, heldSinceByEdge } from '$lib/view-models/dependency-lanes';

afterEach(() => vi.unstubAllGlobals());

/** the old rail's computation, on the same payload the page reads */
const g = fleet.providerNetwork;
const rail = buildLanes({ graph: g, environments, heldSince: heldSinceByEdge(g, list.rolloutDependencies.items) });
const top = rail.blockers[0];

async function renderAt(url: string) {
	state.page.url = new URL(url);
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
		await waitFor(() => expect(container.querySelector('[data-action="open-top"]')).not.toBeNull(), { timeout: 15000 });
		const text = container.textContent ?? '';
		// "freeing N" is said only when N is not already the headline's count (one fact, once)
		const m = /Unblocks the most: (\S+) in ([^\s,.]+)(?:, freeing (\d+) rollouts?)?\./.exec(text);
		const held = Number(/(\d+) rollouts? (?:is|are) held by another deploy/.exec(text)?.[1]);
		if (m && m[3] === undefined) m[3] = String(held);
		const link = container.querySelector<HTMLAnchorElement>('[data-action="open-top"]')!;
		return { m, link };
	} finally {
		if (desc) Object.defineProperty(HTMLElement.prototype, 'clientWidth', desc);
	}
}

describe('/dependencies banner: Unblocks the most', () => {
	test('banner blocker and freed count equal the old rail (buildLanes blockers[0], frees.length)', async () => {
		expect(top).toBeDefined();
		const { m, link } = await renderAt('http://localhost/dependencies?banner=v1');
		expect(m).not.toBeNull();
		expect(m![1]).toBe(top.node.name);
		expect(m![2]).toBe(top.cell.col);
		expect(Number(m![3])).toBe(top.frees.length);
		expect(link.getAttribute('href')).toContain(`/rollouts/${top.node.cluster}/${top.node.namespace}/${top.node.name}`);
		expect(link.textContent?.trim()).toBe(`Open ${top.node.name} ›`);
	}, 30000);

	test('a search that narrows the map keeps the same blocker and count', async () => {
		const other = g.nodes.find((n) => n.name !== top.node.name && !top.frees.some((f) => f.name === n.name))!;
		const { m } = await renderAt(`http://localhost/dependencies?banner=v1&q=${encodeURIComponent(other.name)}`);
		expect(m?.[1]).toBe(top.node.name);
		expect(Number(m?.[3])).toBe(top.frees.length);
	}, 30000);
});
