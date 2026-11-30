/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, test, expect, vi, afterEach, beforeAll } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, waitFor, fireEvent } from '@testing-library/svelte';

/** how many times a dialog was opened (jsdom keeps a closed dialog's element, so counting open ones cannot tell) */
const opened = { n: 0 };
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
	HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
		opened.n++;
		this.setAttribute('open', '');
	};
	HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
		this.removeAttribute('open');
	};
}
if (typeof Element !== 'undefined' && !Element.prototype.animate) {
	(Element.prototype as any).animate = () => ({ finished: Promise.resolve(), cancel: () => {}, play: () => {}, pause: () => {}, addEventListener: () => {}, removeEventListener: () => {} });
}

const state = vi.hoisted(() => ({
	page: { params: {} as Record<string, string>, url: new URL('http://localhost/rollouts/prod/x/y'), route: { id: null as string | null }, status: 200, error: null, data: {}, form: null }
}));
vi.mock('$app/state', () => state);
vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	invalidateAll: vi.fn(),
	pushState: vi.fn(),
	replaceState: vi.fn((url: URL) => {
		state.page.url = url instanceof URL ? url : new URL(String(url), state.page.url);
	}),
	beforeNavigate: vi.fn(),
	afterNavigate: vi.fn()
}));

import WithQueryClient from '$lib/testing/WithQueryClient.svelte';
import RolloutDetail from './+page.svelte';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { install } from '$lib/demo/health-failures-fixtures';
import { toastVisibility, resetToastVisibility } from '$lib/stores/toast-visibility.svelte';
import { failureToasts, resetFailureToasts } from '$lib/stores/failure-toasts.svelte';

beforeAll(() => install(true));
afterEach(() => vi.unstubAllGlobals());

afterEach(() => { resetToastVisibility(); resetFailureToasts(); siteOfProd = null; appUnder = 'orders-hub'; });

let changeStatus = 500;
let siteOfProd: string | null = null;
let appUnder = 'orders-hub';
function openOverview(app = 'orders-hub', query = '?action=change-version') {
	resetDemoState('calm');
	const ns = `${app}-prod-default`;
	state.page.params = { cluster: 'prod', namespace: ns, name: app };
	state.page.url = new URL(`http://localhost/rollouts/prod/${ns}/${app}${query}`);
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: any, init?: any) => {
			const url = String(typeof input === 'string' ? input : (input?.url ?? input));
			if ((init?.method ?? 'GET') === 'POST' && /\/change-version$/.test(url)) {
				await new Promise((r) => setTimeout(r, 900));
				return new Response(changeStatus === 200 ? '{}' : '{"details":"boom"}', { status: changeStatus, headers: { 'Content-Type': 'application/json' } });
			}
			const r = respond((init?.method ?? 'GET') as string, url.replace(/^https?:\/\/[^/]+/, ''));
			let body = r.body ?? '';
			if (siteOfProd && body.includes('"environment"')) {
				try {
					const j = JSON.parse(body);
					const envs = [j.environment, ...(j.environments?.items ?? [])].filter(Boolean);
					for (const e of envs) if (e.spec?.environment === 'prod') e.spec.site = siteOfProd;
					body = JSON.stringify(j);
				} catch { /* not JSON */ }
			}
			return new Response(body, { status: r.status, headers: r.headers });
		})
	);
	document.body.innerHTML = '';
	render(WithQueryClient, { props: { component: RolloutDetail as any } });
}
const dlgs = () => [...document.querySelectorAll<HTMLElement>('dialog[open]')];
const press = (root: ParentNode, re: RegExp) => [...root.querySelectorAll('button')].find((b) => re.test(b.textContent!.trim())) as HTMLButtonElement | undefined;

/** the header's "⋯" trigger, focused and opened (Change version is its item) */
const more = () => document.querySelector<HTMLButtonElement>('#header-more')!;
async function openMore() {
	more().focus();
	if (more().getAttribute('aria-expanded') !== 'true') await fireEvent.click(more());
	await new Promise((r) => setTimeout(r, 40));
}

/** The Overview's own Change version flow, confirmed, then (optionally) closed while the request runs. */
async function deploy(closeWhileRunning: boolean, viaButton: boolean | string = false) {
	if (viaButton) {
		openOverview(appUnder, '');
		if (typeof viaButton === 'string') {
			await waitFor(() => expect(document.querySelector(`${viaButton}:not([disabled])`)).not.toBeNull(), { timeout: 15_000 });
			const opener = document.querySelector<HTMLButtonElement>(viaButton)!;
			opener.focus();
			await fireEvent.click(opener);
		} else {
			/* exp/overview-film: Change version lives in the header's "⋯" menu */
			await waitFor(() => expect(document.querySelector('#header-more')).not.toBeNull(), { timeout: 15_000 });
			await openMore();
			await waitFor(() => expect(document.querySelector('#status-change-version-btn:not([disabled])')).not.toBeNull(), { timeout: 15_000 });
			await fireEvent.click(document.querySelector<HTMLButtonElement>('#status-change-version-btn')!);
		}
	} else openOverview();
	await waitFor(() => expect(dlgs().length).toBeGreaterThan(0), { timeout: 15_000 });
	const warn = dlgs().map((d) => press(d, /^Continue$/)).find(Boolean);
	if (warn) await fireEvent.click(warn);
	await waitFor(() => expect(dlgs().some((d) => d.querySelector('button[data-version-row]'))).toBe(true), { timeout: 10_000 });
	const rows = dlgs().flatMap((d) => [...d.querySelectorAll<HTMLButtonElement>('button[data-version-row]')]);
	await fireEvent.click(rows[rows.length - 1]);
	await waitFor(() => expect(dlgs().some((d) => d.querySelector('textarea') && press(d, /^(Roll back|Deploy)/))).toBe(true), { timeout: 10_000 });
	const dlg = dlgs().find((d) => d.querySelector('textarea') && press(d, /^(Roll back|Deploy)/))!;
	await fireEvent.input(dlg.querySelector('textarea')!, { target: { value: 'because' } });
	const typed = dlg.querySelector<HTMLInputElement>('input[type="text"]');
	if (typed) {
		const want = dlg.textContent?.match(/Type (\S+) to confirm/)?.[1];
		if (want) await fireEvent.input(typed, { target: { value: want } });
	}
	await fireEvent.click(press(dlg, /^(Roll back|Deploy)/)!);
	if (closeWhileRunning) await fireEvent.click(press(dlg, /^Cancel$/)!);
}

describe('rollout page: the Change version flow reports where the operator is', { timeout: 60_000 }, () => {
	test('closed while in flight, then failing: a toast that waits to be dismissed', async () => {
		changeStatus = 500;
		await deploy(true);
		await waitFor(() => expect(document.body.textContent).toMatch(/Failed to (change version|roll back): boom/), { timeout: 8000 });
		expect(failureToasts.items.length).toBe(1);
		expect(failureToasts.items[0].message).toMatch(/^orders-hub in prod: Failed to (change version|roll back): boom$/);
		await new Promise((r) => setTimeout(r, 3600));
		expect(failureToasts.items.length, 'an error toast waits to be dismissed').toBe(1);
	});
	test('a success toast hides by itself', async () => {
		changeStatus = 200;
		await deploy(false);
		await waitFor(() => expect(toastVisibility.count).toBe(1), { timeout: 8000 });
		await waitFor(() => expect(toastVisibility.count, 'closed itself').toBe(0), { timeout: 6000 });
	});
});

describe('rollout page: the failure toast spells the place like the confirm titles', () => {
	test('a site in the environment: "orders-hub in prod · eu-west"', async () => {
		siteOfProd = 'eu-west';
		changeStatus = 500;
		await deploy(true);
		await waitFor(() => expect(failureToasts.items.length).toBe(1), { timeout: 8000 });
		expect(failureToasts.items[0].message).toMatch(/^orders-hub in prod · eu-west: /);
	}, 40_000);
});

describe('rollout page: the header after a Change version submit', () => {
	const item = () => document.querySelector<HTMLButtonElement>('#status-change-version-btn');
	test('a refused request clears "Deploy requested — starting" and re-enables Change version at once', async () => {
		changeStatus = 500;
		await deploy(false, true);
		await waitFor(() => expect(document.body.textContent).toContain('Deploy requested — starting'), { timeout: 3000 });
		await waitFor(() => expect(document.querySelector('[data-deploy-error]')).not.toBeNull(), { timeout: 8000 });
		expect(document.body.textContent).not.toContain('Deploy requested — starting');
		// closing after the inline failure returns focus to the "⋯" that opened it
		await fireEvent.click(press(dlgs().find((d) => d.querySelector('[data-deploy-error]'))!, /^Cancel$/)!);
		await waitFor(() => expect(document.activeElement).toBe(more()), { timeout: 2000 });
		await openMore();
		expect(item()?.disabled).toBe(false);
	}, 40_000);
	test('closing the dialog in flight hands focus back to the "⋯", which stays focusable; its Change version opens nothing meanwhile', async () => {
		changeStatus = 500;
		await deploy(true, true);
		await new Promise((r) => setTimeout(r, 50));
		expect(document.activeElement, 'focus is on the opener while the request still runs').toBe(more());
		expect(more().disabled).toBe(false);
		const before = dlgs().length;
		await openMore();
		expect(item()?.disabled, 'busy: the item is disabled').toBe(true);
		await fireEvent.click(item()!);
		await new Promise((r) => setTimeout(r, 600));
		expect(failureToasts.items.length, 'the request has not answered yet').toBe(0);
		expect(dlgs().length).toBe(before);
	}, 40_000);
});

describe('rollout page: Change version while a deploy is still being picked up', () => {
	test('pressing the busy item while a successful deploy is picked up opens nothing', async () => {
		changeStatus = 200;
		await deploy(false, true);
		await waitFor(() => expect(document.body.textContent).toContain('Deploy requested — starting'), { timeout: 3000 });
		await openMore();
		const opener = document.querySelector<HTMLButtonElement>('#status-change-version-btn')!;
		expect(opener.disabled).toBe(true);
		const before = opened.n;
		await fireEvent.click(opener);
		await new Promise((r) => setTimeout(r, 1200));
		expect(opened.n, 'no dialog was opened').toBe(before);
		await waitFor(() => expect(toastVisibility.count).toBe(1), { timeout: 8000 });
	}, 40_000);
});

describe('rollout page: the Newer builds Deploy', () => {
	test('stays focusable while a deploy is pending, and closing its confirm in flight returns focus to it', async () => {
		changeStatus = 500;
		appUnder = 'search-indexer';
		await deploy(true, '.nb-deploy-btn');
		await new Promise((r) => setTimeout(r, 100));
		const btn = document.querySelector<HTMLButtonElement>('.nb-deploy-btn')!;
		expect(btn.disabled).toBe(false);
		expect(btn.getAttribute('aria-disabled')).toBe('true');
		expect(document.activeElement, 'focus is on the Deploy button while the request still runs').toBe(btn);
	}, 40_000);
});

describe('rollout page: a pin another controller owns', () => {
	test('every disabled Clear pin gives the same reason as Roll back (title and aria-describedby)', async () => {
		openOverview('inventory-api', '');
		const pins = () => [...document.querySelectorAll<HTMLButtonElement>('button')].filter((b) => b.textContent!.trim() === 'Clear pin');
		await waitFor(() => expect(pins().length).toBeGreaterThan(0), { timeout: 15_000 });
		for (const b of pins()) {
			expect(b.disabled).toBe(true);
			expect(b.getAttribute('title')).toBe("Another controller owns this rollout's wanted version, so the dashboard cannot clear the pin.");
			expect(b.getAttribute('aria-describedby')).toBe('owned-clear-reason');
			expect(document.getElementById('owned-clear-reason')?.textContent).toBe("Another controller owns this rollout's wanted version, so the dashboard cannot clear the pin.");
		}
	}, 40_000);
});

