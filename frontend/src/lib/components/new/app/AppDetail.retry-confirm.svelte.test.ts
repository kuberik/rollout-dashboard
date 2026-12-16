import { describe, it, expect, afterEach, beforeAll, vi } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/svelte';
import Harness from './AppDetail.retry-harness.svelte';
import { respond } from '../../../demo/respond';
import { resetDemoState } from '../../../demo/state';
import { install } from '../../../demo/health-failures-fixtures';
import { failureToasts, resetFailureToasts } from '$lib/stores/failure-toasts.svelte';
import FailureToasts from '../../FailureToasts.svelte';
import { installLiveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';

/** Retry on the app page never asks: it re-runs the checks of the build already there, as on the rollout Overview. */
const posts: string[] = [];
let siteOfProd: string | null = null;
let retryStatus = 200;
let retryDelay = 0;
let owner: string | null = null;
const load = () => {
	resetDemoState('calm');
	const l = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const gh = JSON.parse(respond('GET', '/api/github/changes?days=365').body!);
	const hc = JSON.parse(respond('GET', '/api/health-checks').body ?? 'null');
	if (owner) for (const r of l.rollouts.items) if (r.metadata?.name === 'search-indexer') { r.metadata.managedFields = [{ manager: owner, operation: 'Apply', fieldsV1: { 'f:spec': { 'f:wantedVersion': {} } } }]; r.spec = { ...(r.spec ?? {}), wantedVersion: 'pinned' }; }
	if (siteOfProd) for (const e of l.environments.items) if (e.spec?.environment === 'prod') e.spec.site = siteOfProd;
	installLiveSource({ rollouts: l.rollouts.items, environments: l.environments.items, rolloutDependencies: l.rolloutDependencies, kustomizations: [], kruiseRollouts: [], changes: gh.changes, changesState: 'ok', healthChecks: hc?.rolloutHealthChecks?.items ?? null, github: { configured: true, connected: true, login: 'demo' }, me: 'demo', now: new Date() } as unknown as FleetSource);
};
const mountApp = (app: string) => {
	load();
	vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
		const method = init?.method ?? 'GET';
		if (method === 'POST' && /\/retry$/.test(String(url))) { posts.push(String(url)); if (retryDelay) await new Promise((r) => setTimeout(r, retryDelay)); return new Response(retryStatus === 200 ? '{}' : JSON.stringify({ error: 'nope' }), { status: retryStatus }); }
		const r = respond(method, String(url));
		if (siteOfProd && r.body?.includes('"environments"')) {
			const j = JSON.parse(r.body);
			for (const e of j.environments?.items ?? []) if (e.spec?.environment === 'prod') e.spec.site = siteOfProd;
			r.body = JSON.stringify(j);
		}
		return new Response(r.body ?? '{}', { status: r.status ?? 200, headers: { 'Content-Type': 'application/json' } });
	});
	resetFailureToasts();
	render(FailureToasts);
	return render(Harness, { props: { name: app } });
};

if (!HTMLDialogElement.prototype.showModal) {
	HTMLDialogElement.prototype.showModal = function () { this.open = true; };
	HTMLDialogElement.prototype.show = function () { this.open = true; };
	HTMLDialogElement.prototype.close = function () { this.open = false; };
}

describe('AppDetail Retry', () => {
	beforeAll(() => {
		install(true);
		if (!Element.prototype.animate) Element.prototype.animate = (() => ({ finished: Promise.resolve(), cancel() {}, onfinish: null, play() {}, pause() {}, addEventListener() {} })) as never;
	});
	afterEach(() => { resetFailureToasts(); siteOfProd = null; retryStatus = 200; retryDelay = 0; owner = null; installLiveSource(null); posts.length = 0; vi.unstubAllGlobals(); });
	it('a production failed place: Retry posts on the first press, with no confirm and no version to type', async () => {
		const { findByRole, queryByRole } = mountApp('search-indexer');
		await fireEvent.click(await findByRole('button', { name: /^Retry$/ }));
		await waitFor(() => expect(posts.length).toBe(1));
		expect(queryByRole('dialog')).toBeNull();
		expect(document.querySelector('#rcm-confirm')).toBeNull();
		await waitFor(() => expect(document.body.textContent).toContain('Check restarted'));
	});
	it('Roll back opens its confirm on the app page (a button, not a link to the Overview)', async () => {
		const { findByRole, queryByRole } = mountApp('search-indexer');
		const btn = await findByRole('button', { name: /^Roll back$/ });
		expect(queryByRole('link', { name: /^Roll back$/ })).toBeNull();
		await fireEvent.click(btn);
		expect(await findByRole('dialog', {}, { timeout: 5000 })).toBeTruthy();
		expect(location.pathname).not.toMatch(/\/rollouts\//);
	});
	it('a failed Retry is a toast that spells the place, site and all; focus stays on Retry', async () => {
		retryStatus = 500;
		siteOfProd = 'eu-west';
		const m = mountApp('search-indexer');
		await fireEvent.click(await m.findByRole('button', { name: /^Retry$/ }));
		await waitFor(() => expect(failureToasts.items.length).toBe(1), { timeout: 3000 });
		expect(failureToasts.items[0].message).toBe('search-indexer in prod · eu-west: Failed to retry: nope');
		await waitFor(() => expect((document.activeElement as HTMLElement | null)?.getAttribute('data-action')).toBe('retry'));
		expect(document.activeElement!.textContent).toContain('Retry failed');
		await waitFor(() => expect(document.querySelector('[data-action="retry"]')!.textContent).not.toContain('Retry failed'), { timeout: 4500 });
	}, 10_000);
	it('Roll back is disabled, with the reason, when another controller owns the wanted version', async () => {
		owner = 'flux-controller';
		const { findByRole } = mountApp('search-indexer');
		const btn = (await findByRole('button', { name: /^Roll back$/ })) as HTMLButtonElement;
		expect(btn.disabled).toBe(true);
		expect(btn.getAttribute('title')).toBe("Another controller owns this rollout's wanted version, so the dashboard cannot pin it.");
	});
});
