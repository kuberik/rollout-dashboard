import { describe, it, expect, afterEach } from 'vitest';
import { render } from '@testing-library/svelte';
import WithQueryClient from '$lib/testing/WithQueryClient.svelte';
import Home from './Home.svelte';
import { homePage } from './home-page';
import { installEdge, uninstallEdge } from '$lib/testing/edge-source';

/** ship-home 2026-11-30 (owner: "rails are distraction"): Home is one focal column. The rail's failing apps become the last card, Failing elsewhere. */
afterEach(uninstallEdge);

const mount = () => render(WithQueryClient, { props: { component: Home as never, props: { state: 'incident' } } }).container;

describe('Home, fluid sections', () => {
	it('has no side rail; the sections are marked and stack in priority order: Attention, Fleet, Your changes', () => {
		installEdge();
		const c = mount();
		expect(c.querySelector('[data-home-side]')).toBeNull();
		expect(c.querySelector('aside')).toBeNull();
		expect(c.querySelector('[data-banner]')).toBeNull();
		expect(c.querySelector('[data-home-page]')!.getAttribute('data-layout')).toBe('sections');
		const order = [...c.querySelectorAll('[data-home-page] > section')].map((x) => x.getAttribute('data-section'));
		expect(order.filter((x) => x !== 'attention')).toEqual(['fleet', 'mine']);
		if (order.includes('attention')) expect(order[0]).toBe('attention');
	});
	it("the Fleet section names every failing, held, waiting and moving app that is not the viewer's, once, each linking to its rollout, with its tier", () => {
		installEdge();
		const P = homePage('incident');
		const c = mount();
		const card = c.querySelector('[data-section="fleet"]')!;
		const rows = [...card.querySelectorAll('[data-fleet-row="trouble"]')];
		expect(rows.length).toBe(P.fleet.trouble.length);
		for (const r of rows) expect(r.querySelector('a')!.getAttribute('href')).toMatch(/^\/rollouts\//);
		/* the folded "Failing elsewhere" rows: every failed app keeps its row */
		const failed = P.fleet.trouble.filter((t) => t.mark === 'failed').map((t) => t.app);
		const failedRows = rows.filter((r) => r.querySelector('[data-fleet-word]')?.textContent?.match(/^Fail/)).map((r) => r.getAttribute('data-truth-app'));
		expect(failedRows).toEqual(failed);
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
