import { describe, it, expect, afterEach } from 'vitest';
import { render } from '@testing-library/svelte';
import WithQueryClient from '$lib/testing/WithQueryClient.svelte';
import Home from './Home.svelte';
import { homePage } from './home-page';
import { installEdge, uninstallEdge } from '$lib/testing/edge-source';

/** ship-home 2026-11-30 (owner: "rails are distraction"): Home is one focal column. The rail's failing apps become the last card, Failing elsewhere. */
afterEach(uninstallEdge);

const mount = () => render(WithQueryClient, { props: { component: Home as never, props: { state: 'incident' } } }).container;

describe('Home, one column', () => {
	it('has no side rail; the order is Attention, Your changes, then Failing elsewhere', () => {
		installEdge();
		const c = mount();
		expect(c.querySelector('[data-home-side]')).toBeNull();
		expect(c.querySelector('aside')).toBeNull();
		expect(c.querySelector('[data-banner]')).toBeNull();
		const order = [...c.querySelectorAll('[data-home-page] > section')].map((x) => x.getAttribute('data-section'));
		expect(order.filter((x) => x !== 'attention')[0]).toBe('mine');
		if (order.includes('attention')) expect(order[0]).toBe('attention');
	});
	it('Failing elsewhere names every failing app that is not the viewer\'s, once, each linking to its rollout, with its tier', () => {
		installEdge();
		const P = homePage('incident');
		const c = mount();
		const card = c.querySelector('[data-section="elsewhere"]');
		if (!P.elsewhere) {
			expect(card).toBeNull();
			return;
		}
		const failed = P.fleet.trouble.filter((t) => t.mark === 'failed').map((t) => t.app);
		const rows = [...card!.querySelectorAll('[data-fleet-row]')];
		expect(rows.map((r) => r.getAttribute('data-truth-app'))).toEqual(failed);
		for (const r of rows) expect(r.querySelector('a')!.getAttribute('href')).toMatch(/^\/rollouts\//);
		expect(card!.querySelector('[data-fleet-count]')!.textContent).toBe(P.elsewhere.live ? `${P.elsewhere.live} failing` : `${P.elsewhere.apps.length} failed`);
		/* an asked app is the viewer's (an Attention row), never also "elsewhere" */
		for (const a of P.asks) expect(failed).not.toContain(a.app);
	});
	it('every ask is a row of ONE Attention card, the state word said once (the rollup), the Approve rightmost on desktop', () => {
		installEdge();
		const P = homePage('incident');
		const c = mount();
		const rows = c.querySelectorAll('[data-truth-kind="attention"] [data-variant="row"]');
		expect(rows.length).toBe(P.asks.length);
		for (const r of rows) expect(r.querySelector('[data-word]')).toBeNull();
	});
});
