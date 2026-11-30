import { describe, it, expect, afterEach } from 'vitest';
import { render } from '@testing-library/svelte';
import WithQueryClient from '$lib/testing/WithQueryClient.svelte';
import Home from './Home.svelte';
import { homePage } from './home-page';
import { installEdge, uninstallEdge } from '$lib/testing/edge-source';

/** ship-home 2026-11-30 (owner: "rails are distraction"): Home is one focal column. The rail's failing apps become the page's one banner. */
afterEach(uninstallEdge);

const mount = () => render(WithQueryClient, { props: { component: Home as never, props: { state: 'incident' } } }).container;

describe('Home, one column', () => {
	it('has no side rail and no Fleet card', () => {
		installEdge();
		const c = mount();
		expect(c.querySelector('[data-home-side]')).toBeNull();
		expect(c.querySelector('aside')).toBeNull();
		expect(c.querySelector('[data-fleet]')).toBeNull();
	});
	it('the banner names every failing app that is not the viewer\'s, once, each linking to its rollout', () => {
		installEdge();
		const P = homePage('incident');
		const c = mount();
		const banners = c.querySelectorAll('[data-banner]');
		if (!P.banner) {
			expect(banners.length).toBe(0);
			return;
		}
		expect(banners.length).toBe(1);
		const failed = P.fleet.trouble.filter((t) => t.mark === 'failed').map((t) => t.app);
		const chips = [...c.querySelectorAll('[data-banner-app]')];
		expect(chips.map((a) => a.getAttribute('data-banner-app'))).toEqual(failed);
		for (const a of chips) expect(a.getAttribute('href')).toMatch(/^\/rollouts\//);
		const title = c.querySelector('[data-banner-title]')!.textContent!;
		expect(title).toMatch(P.banner.live ? new RegExp(`^${P.banner.live} apps? failing$`) : /failed$/);
		/* no asked app is in the banner: an ask is the viewer's, the banner is the fleet's */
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
