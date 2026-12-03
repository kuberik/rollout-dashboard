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
 * /activity v2 (Luka, 2026-11-30): NO failure banner (Home and Rollouts own the alert); failed rows keep their red mark; the KPI figures are ONE quiet
 * row (no 48px numbers) whose Failed fact is the feed's failure filter; the chart draws failures as segments inside the bars; the top-5 rollouts are one row of chips.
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

const rollout = (name: string, status: string, minutesAgo = 60) => ({
	metadata: { name, namespace: `${name}-ns` },
	spec: {},
	status: {
		availableReleases: [],
		releaseCandidates: [],
		gates: [],
		conditions: [],
		history: [{ id: 1, version: { tag: 'v1', version: 'v1' }, timestamp: new Date(Date.parse('2026-09-02T12:00:00Z') - minutesAgo * 60_000).toISOString(), bakeStatus: status }]
	}
});

async function mount(items: any[]) {
	vi.stubGlobal(
		'fetch',
		vi.fn(respond({ rollouts: { items }, environments: { items: [] }, rolloutDependencies: { items: [] }, clusters: [{ name: 'rollout-a', url: 'https://rollout-a' }], clusterErrors: [] }))
	);
	render(WithQueryClient, { props: { component: Activity as any } });
	await waitFor(() => expect(document.querySelector('[data-act-facts]')).toBeTruthy(), { timeout: 5000 });
	await vi.advanceTimersByTimeAsync(300);
}
const failing = () => ['svc-a', 'svc-b', 'svc-c'].map((n) => rollout(n, 'Failed'));

describe('no failure banner on /activity', () => {
	test('several unresolved failures draw no banner, no chips, no Show failed', async () => {
		await mount([...failing(), rollout('svc-ok', 'Succeeded')]);
		expect(document.querySelector('[data-banner-title]')).toBeNull();
		expect(document.querySelector('[data-tour="deploys-failed"]')).toBeNull();
		expect(document.querySelector('[data-failed-chip]')).toBeNull();
		expect(document.body.textContent).not.toMatch(/Show failed/);
	});
	test('one failure draws no banner either', async () => {
		await mount([rollout('svc-a', 'Failed'), rollout('svc-ok', 'Succeeded')]);
		expect(document.querySelector('[data-banner-title]')).toBeNull();
		expect(document.body.textContent).not.toMatch(/Open rollout/);
	});
});

describe('failed rows keep the red mark', () => {
	test('every failed deploy is a failed feed row: the danger mark carries the colour, the word stays neutral', async () => {
		await mount([...failing(), rollout('svc-ok', 'Succeeded')]);
		const rows = [...document.querySelectorAll('[data-feed-row][data-mark="failed"]')];
		expect(rows.length).toBe(3);
		for (const r of rows) {
			const word = r.querySelector('[data-feed-word]')!;
			expect(word.textContent).toBe('Failed');
			expect(word.className).not.toMatch(/danger|warning|success|accent/);
			expect(r.querySelector('[data-wave-mark]')?.getAttribute('data-kinds')).toBe('failed');
		}
		expect(document.querySelector('[data-feed-row]:not([data-mark="failed"])')).toBeTruthy();
	});
});

describe('the KPI row is quiet', () => {
	test('one row of facts: no big numbers, no KPI tiles', async () => {
		await mount([...failing(), rollout('svc-ok', 'Succeeded')]);
		const row = document.querySelector('[data-act-facts]') as HTMLElement;
		expect(row.textContent!.replace(/\s+/g, ' ')).toMatch(/4 deploys.*3 failed/);
		expect(document.querySelector('.t-stat')).toBeNull();
		expect(document.querySelector('.tile.kpi, .act-kpis')).toBeNull();
		expect(row.querySelector('[class*="text-[4"], [class*="text-3xl"], [class*="text-4xl"], .t-display')).toBeNull();
		expect(row.className).toMatch(/t-ui-sm/);
	});
	test('colour only on failed and rolled back', async () => {
		await mount([...failing(), rollout('svc-ok', 'Succeeded')]);
		const row = document.querySelector('[data-act-facts]') as HTMLElement;
		/* neutral ink (2026-12-03): no coloured text at all in the facts row; the adverse words are plain ink */
		expect(row.querySelectorAll('[class*="text-danger"], [class*="text-held"], [class*="text-warning"], [class*="text-success"], [class*="text-accent"]')).toHaveLength(0);
		expect(row.textContent).toMatch(/failed|unresolved|rolled back/);
	});
	test('the Failed fact is the feed filter: it filters to Failed and pressing again clears it', async () => {
		await mount([...failing(), rollout('svc-ok', 'Succeeded')]);
		const btn = () => document.querySelector('[data-action="filter-failed"]') as HTMLButtonElement;
		expect(btn().getAttribute('aria-pressed')).toBe('false');
		await fireEvent.click(btn());
		expect(gotoCalls.at(-1)).toContain('kind=failed');
		await waitFor(() => expect(btn().getAttribute('aria-pressed')).toBe('true'));
		await fireEvent.click(btn());
		expect(gotoCalls.at(-1)).not.toContain('kind');
	});
});

describe('the chart', () => {
	test('draws failures as red segments inside the bars and is a scaling canvas', async () => {
		await mount([...failing(), rollout('svc-ok', 'Succeeded')]);
		const chart = document.querySelector('[data-activity-chart]') as HTMLElement;
		expect(chart.getAttribute('data-layout')).toBe('canvas');
		expect(chart.querySelectorAll('[data-seg="failed"]').length).toBeGreaterThan(0);
		expect(chart.querySelectorAll('[data-seg="ok"]').length).toBeGreaterThan(0);
	});
});

describe('Most active', () => {
	test('one row of at most five chips with counts, under the chart, no side column', async () => {
		await mount(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((n) => rollout(`app-${n}`, 'Succeeded')));
		const chips = [...document.querySelectorAll('[data-top-app]')];
		expect(chips.length).toBe(5);
		for (const c of chips) expect(c.textContent).toMatch(/\d+$/);
		expect(document.querySelector('main aside, [data-page="activity"] aside')).toBeNull();
	});
});
