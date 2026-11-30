/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, waitFor } from '@testing-library/svelte';
import WithQueryClient from '$lib/testing/WithQueryClient.svelte';
import Apps from '../../../../routes/apps/+page.svelte';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { STATE_WORD } from '$lib/view-models/app-state-word';
import { rankOfWord, bandOf } from './apps-index';

/** apps-v2 (2026-11-30): /apps rendered on the demo fixtures. The page is ordered by state, carries ONE primary Roll back,
 *  draws its calm apps as ONE single-column list, and every card's word is app-state-word's (or a calm word). */
afterEach(() => vi.unstubAllGlobals());
const CALM = new Set(['Deployed', 'Not deployed', 'No releases']);

describe.each(['calm', 'incident', 'wide'] as const)('/apps by state — %s', (scenario) => {
	async function mount() {
		resetDemoState(scenario);
		vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => { const r = respond('GET', typeof input === 'string' ? input : input.toString()); return new Response(r.body ?? '{}', { status: r.status ?? 200 }); }));
		const { container } = render(WithQueryClient, { props: { component: Apps as any } });
		await waitFor(() => expect(container.querySelector('[data-app-card]')).toBeTruthy(), { timeout: 5000 });
		return container;
	}

	test('sections run failing -> held and in flight -> at rest, and each card sits in the band its word names, in precedence order', async () => {
		const c = await mount();
		const bands = [...c.querySelectorAll('[data-apps-band]')].map((s) => s.getAttribute('data-apps-band'));
		expect(bands).toEqual(['failing', 'active', 'rest'].filter((b) => bands.includes(b)));
		for (const s of c.querySelectorAll('[data-apps-band]')) {
			const ws = [...s.querySelectorAll('[data-app-card]')].map((e) => e.getAttribute('data-app-word')!);
			for (const w of ws) expect(bandOf(w)).toBe(s.getAttribute('data-apps-band'));
			if (s.getAttribute('data-apps-band') === 'active') expect(ws.map(rankOfWord)).toEqual([...ws.map(rankOfWord)].sort((a, b) => a - b));
		}
	});

	test('r5: every held card names its cause with the kind of thing that holds it; a window and a dependency never read alike', async () => {
		const c = await mount();
		const causes = [...c.querySelectorAll('[data-apt-cause]')];
		for (const e of causes) {
			const k = e.getAttribute('data-hold-kind');
			const t = e.textContent ?? '';
			if (/deploy window|Business hours/i.test(t)) expect(k).toBe('schedule');
			if (k) { expect(e.querySelector('svg.hkm')).toBeTruthy(); expect(e.querySelector('svg.hkm')!.closest('[data-apt-cause]')).toBe(e); }
		}
		const kinds = new Set(causes.map((e) => e.getAttribute('data-hold-kind')).filter(Boolean));
		if (scenario === 'wide') expect(kinds.size).toBeGreaterThan(0);
	});

	test('exactly one primary Roll back when anything fails, none otherwise', async () => {
		const c = await mount();
		const rb = c.querySelectorAll('[data-action="rollback"]');
		const primary = c.querySelectorAll('.btn-primary');
		expect(primary.length).toBe(rb.length ? 1 : 0);
		if (rb.length) expect(rb[0]).toHaveClass('btn-primary');
	});

	test('the at-rest apps are ONE single-column list (never split into columns)', async () => {
		const c = await mount();
		const list = c.querySelector('[data-at-rest-list]');
		if (!list) return;
		expect(list.getAttribute('data-layout')).toBe('list');
		expect(c.querySelectorAll('[data-at-rest-list]').length).toBe(1);
		const cs = getComputedStyle(list);
		expect(cs.display).not.toBe('grid');
		expect(cs.columnCount === 'auto' || cs.columnCount === '' || cs.columnCount === '1').toBe(true);
		for (const li of list.querySelectorAll(':scope > li')) expect(li.getAttribute('data-apt-kind')).toBe('row');
	});

	test('every card word is app-state-word\'s own (or a calm word)', async () => {
		const c = await mount();
		const allowed = new Set([...Object.values(STATE_WORD), 'Failed', ...CALM]);
		for (const e of c.querySelectorAll('[data-app-card]')) expect(allowed).toContain(e.getAttribute('data-app-word'));
	});
});
