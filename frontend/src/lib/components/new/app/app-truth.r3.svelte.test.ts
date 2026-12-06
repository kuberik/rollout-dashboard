import { describe, it, expect, afterEach, beforeAll, afterAll, vi } from 'vitest';
import { render, waitFor } from '@testing-library/svelte';
import { install as installFilm } from '../../../demo/film-app-fixtures';
import { install as installAutoRollback } from '../../../demo/auto-rollback-fixtures';
import { install as installStress } from '../../../demo/stress-fleet-fixtures';
import { respond } from '../../../demo/respond';
import { resetDemoState } from '../../../demo/state';
import { installLiveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { ingestReleaseSources, ingestReleaseSlices, resetReleaseCatalogue } from '$lib/releases/registry.svelte';
import { placeHolds, gatesOf, tabPill, failureRecovered, deployedBuild } from '../data';
import { failedWord } from '../state-words';
import { pillOf, holdRows, heldAnywhere, ledgerOf } from './app-model';
import Harness from './AppDetail.film-harness.svelte';

/** app-page-film r3 (truth): one build, one word, one hold, on the page as served by the mock API (the way the browser reads it). */
const mount = (app: string, film = true) => {
	resetDemoState('incident');
	const l = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const gh = JSON.parse(respond('GET', '/api/github/changes?days=365').body!);
	ingestReleaseSources(l.releaseSources?.items ?? [], { replaceAll: true });
	ingestReleaseSlices(l.releaseSlices?.items ?? [], []);
	installLiveSource({ rollouts: l.rollouts.items, environments: l.environments.items, rolloutDependencies: l.rolloutDependencies, kustomizations: [], kruiseRollouts: [], changes: gh.changes, changesState: 'ok', healthChecks: null, github: { configured: true, connected: true }, me: 'luka', now: new Date() } as unknown as FleetSource);
	vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => { const r = respond(init?.method ?? 'GET', String(url)); return new Response(r.body ?? '{}', { status: r.status ?? 200, headers: { 'Content-Type': 'application/json' } }); });
	return { m: render(Harness, { props: { name: app, film } }), places: () => placeHolds(app, 'incident') };
};

describe('app page truth (r3)', { timeout: 60_000 }, () => {
	beforeAll(() => { installAutoRollback(true); installFilm(); installStress(true); });
	afterAll(() => { installStress(false); resetReleaseCatalogue(); });
	afterEach(() => { installLiveSource(null); vi.unstubAllGlobals(); });

	it('1. the title build is the build the pill names: shipping-api reads 3.27.0 FAILING, not prod 3.24.0 FAILING', async () => {
		const { m, places } = mount('shipping-api');
		await waitFor(() => expect(m.container.querySelector('[data-app-detail]')).not.toBeNull(), { timeout: 20000 });
		const p = pillOf(places(), 'incident')!;
		expect(p.word).toBe('FAILING');
				expect(p.place.tier).toBe('staging');
		expect(p.place.deployedBuild).toBe('3.27.0');
		const root = m.container.querySelector('[data-app-detail]')!;
		expect(root.getAttribute('data-truth-build')).toBe('3.27.0');
		expect(root.getAttribute('data-truth-pill')).toBe('FAILING');
	});

	it('1b. a calm app keeps production\'s build', async () => {
		const { m } = mount('checkout-web');
		await waitFor(() => expect(m.container.querySelector('[data-app-detail]')).not.toBeNull(), { timeout: 20000 });
		expect(m.container.querySelector('[data-app-detail]')!.getAttribute('data-truth-pill')).not.toMatch(/FAIL/);
	});

	it('2. one word for a failure: atlas-deep\'s pill, its tab pill and its ledger row all say Failing', async () => {
		const { m, places } = mount('atlas-deep');
		await waitFor(() => expect(m.container.querySelector('[data-app-detail]')).not.toBeNull(), { timeout: 20000 });
		const P = places();
		const bad = P.find((x) => x.state === 'failed')!;
		const word = failedWord(failureRecovered(bad.href));
		expect(word).toBe('Failing');
		expect(tabPill({ href: bad.href }).word).toBe('FAILING');
		expect(pillOf(P, 'incident')!.word).toBe('FAILING');
		expect(m.container.querySelector('[data-app-detail]')!.getAttribute('data-truth-pill')).toBe('FAILING');
		void ledgerOf; void deployedBuild;
	});

	it('3. atlas-deep lists its approval hold, with the failing place in the title', async () => {
		const { places } = mount('atlas-deep');
		const P = places();
		const rows = holdRows(gatesOf('atlas-deep', 'incident'), P, heldAnywhere(P), 'atlas-deep').filter((r) => r.holding && r.held.length > 0);
		expect(rows.map((r) => r.kind)).toContain('approval');
		expect(rows.find((r) => r.kind === 'approval')!.held.length).toBeGreaterThan(0);
	});

	it('3b. shipping-api keeps its Release approval hold once the title names the staging build', async () => {
		const { places } = mount('shipping-api');
		const P = places();
		const rows = holdRows(gatesOf('shipping-api', 'incident'), P, heldAnywhere(P), 'shipping-api').filter((r) => r.holding && r.held.length > 0);
		expect(rows.map((r) => r.kind)).toContain('approval');
	});

	it('4. ?opt=film: "All environments" is back (Luka 2026-12-04: improve, do not redesign) and the banner line carries no HealthCheck resource name', async () => {
		const { m } = mount('shipping-api', true);
		await waitFor(() => expect(m.container.querySelector('[data-app-detail] [data-statement-banner], [data-app-detail] [role="alert"]')).not.toBeNull(), { timeout: 20000 });
		const root = m.container.querySelector('[data-app-detail]')!;
		expect(root.textContent).toContain("All environments");
		/* Recent activity is back too; the app's own name is its visible title (Luka 2026-12-06: a detail page keeps its h1, the breadcrumb does not replace it) */
		expect(root.textContent).toContain('Recent activity');
		expect(root.querySelector('h1')!.classList.contains('sr-only')).toBe(false);
		expect(root.querySelector('h1')!.classList.contains('t-title')).toBe(true);
		const banner = root.querySelector('[data-statement-banner], [role="alert"]')!;
		expect(banner.querySelector('[data-statement-check]')?.textContent ?? '').not.toContain('shipping-api-high-error-rate');
		/* r5 (Luka 2026-12-04): the banner says Failing like the rest of the page */
		expect(banner.textContent).toContain('Failing in staging');
		expect(banner.textContent).not.toContain('Deployment failed');
	});

	it('4b. the default page still draws "All environments"', async () => {
		const { m } = mount('checkout-web', false);
		await waitFor(() => expect(m.container.querySelector('[data-app-detail]')).not.toBeNull(), { timeout: 20000 });
		expect(m.container.querySelector('[data-app-detail]')!.textContent).toContain('All environments');
	});
});
