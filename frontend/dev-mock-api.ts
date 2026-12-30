/**
 * Vite dev server plugin that mocks the backend API for visual testing.
 *
 * Usage: `MOCK_API=1 pnpm exec vite dev` (see `vite.config.ts`), then navigate
 * to e.g. https://localhost:5173/rollouts/dev/default/hello-world
 *
 * ⭐ THE FIXTURES AND THE ROUTING NO LONGER LIVE HERE. (2026-09-12) They moved
 * to `src/lib/demo/mock-data.ts` and `src/lib/demo/respond.ts`, which are pure
 * and browser-safe, because the DEMO BUILD (`VITE_DEMO=1`, embedded by
 * kuberik.com under `/demo/`) serves the very same mock from an in-browser
 * `fetch` shim with no server at all. What is left in this file is exactly the
 * part that cannot be shared: the Node request/response adaptation and the
 * env-var outage harness below.
 */

import { stampGateKinds } from './src/lib/demo/gate-kind';
import { overlayApprovals, resetDemoState } from './src/lib/demo/state';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { respond, type MockResult } from './src/lib/demo/respond';
import { deliveryStatsFromBody } from './src/lib/demo/delivery-stats';
import { demoClockSnapshot } from './src/lib/demo/state';
import { bypassSchedule } from './src/lib/demo/bypass-demo';
import { staleMockMode } from './src/lib/demo/cluster-errors-mock';
import {
	homeScenarioFixture,
	homeScenarioOf,
	respondHomeIncident,
	type HomeFixture,
	type HomeScenario
} from './src/lib/demo/home-incident';

/**
 * `MOCK_SCENARIO=home-incident` — opt-in: serves the pinned Home fixture in
 * front of `respond()` (see `src/lib/demo/home-incident.ts`). Read once at
 * plugin start; without that value the fixture is never read and every route
 * answers exactly as before. `bootScenario` (state.ts) does not know this
 * value and boots `calm` underneath, which only the fall-through routes see.
 */
function loadHomeFixture(): HomeFixture | null {
	if (!homeScenarioOf(process.env.MOCK_SCENARIO)) return null;
	const path = fileURLToPath(
		new URL('./src/lib/view-models/home/fixtures/incident-input.json', import.meta.url)
	);
	return JSON.parse(readFileSync(path, 'utf8')) as HomeFixture;
}

/**
 * Buffers the raw Node request body for a non-GET/HEAD request — `respond()`
 * itself must stay free of Node APIs (`req`/streams), so this is the one
 * place in the dev adapter allowed to touch `req` directly. Resolves to
 * `undefined` for a method that never carries a body, so `MockOptions.body`
 * downstream is `undefined` rather than `''` for the common case (a plain
 * GET), matching `install.ts`'s own contract.
 */
function readRequestBody(req: NodeJS.ReadableStream & { method?: string }): Promise<string | undefined> {
	if (req.method === 'GET' || req.method === 'HEAD') return Promise.resolve(undefined);
	return new Promise((resolve) => {
		let data = '';
		req.on('data', (chunk: Buffer) => {
			data += chunk;
		});
		req.on('end', () => resolve(data));
		// A body we couldn't read is the same as no body — the mutation routes
		// all have sensible defaults for a missing field (see `parseBody` in
		// `./src/lib/demo/respond.ts`), not a hard failure.
		req.on('error', () => resolve(data));
	});
}

export async function mockApiPlugin(): Promise<Plugin> {
	/** `MOCK_FIXTURES=release-switch` adds ledger-api and search-web (release-switch-fixtures.ts); read once at plugin start. */
	if ((process.env.MOCK_FIXTURES ?? '').split(',').includes('release-switch')) {
		(await import('./src/lib/demo/release-switch-fixtures')).install(); // dynamic: the demo build and the normal bundle never ship the fixtures
		resetDemoState(); // state.ts built the fleet when it loaded, before this flag: rebuild it with the fixtures in
	}
	/** `MOCK_SCENARIO=health-failures` (or `MOCK_FIXTURES=health-failures`) adds seven apps whose HealthChecks carry the proposed conditions + failures[] shape (health-failures-fixtures.ts). */
	const fixtureFlags = (process.env.MOCK_FIXTURES ?? '').split(',');
	if (process.env.MOCK_SCENARIO === 'health-failures' || fixtureFlags.includes('health-failures')) {
		(await import('./src/lib/demo/health-failures-fixtures')).install(true, fixtureFlags.includes('release-switch'));
		resetDemoState();
	}
	/** `MOCK_FIXTURES=deploy-refused` adds billing-api and orders-web, whose dev Rollouts the controller refused (Ready=False field conflicts; deploy-refused-fixtures.ts). */
	if (fixtureFlags.includes('deploy-refused')) {
		(await import('./src/lib/demo/deploy-refused-fixtures')).install();
		resetDemoState();
	}
	/** `MOCK_FIXTURES=banner-kinds` adds statements-api (held by a dependency), receipt-web (pinned) and notify-worker (DeploymentBlocked) for the rollout page's banner kinds (banner-kinds-fixtures.ts). Mock only; stacks with deploy-refused. */
	if (fixtureFlags.includes('banner-kinds')) {
		(await import('./src/lib/demo/banner-kinds-fixtures')).install();
		resetDemoState();
	}
	/** `MOCK_SCENARIO=auto-rollback` (or `MOCK_FIXTURES=auto-rollback`) adds cart-service, catalog-sync and payments-gateway: an automatic rollback, a failed bake that is not rolled back, a force-deployed failure (auto-rollback-fixtures.ts). */
	if (process.env.MOCK_SCENARIO === 'auto-rollback' || fixtureFlags.includes('auto-rollback')) {
		(await import('./src/lib/demo/auto-rollback-fixtures')).install(true);
		/* exp/overview-film: basket-api, the rollout Overview's canary and checking states (overview-film-fixtures.ts) */
		(await import('./src/lib/demo/overview-film-fixtures')).install(true);
		/* MOCK_RUNNING_CHECK=test|bake: start with a check in flight (also GET /api/demo/running-check?mode=) */
		(await import('./src/lib/demo/extra-fixtures')).setRunningCheck(process.env.MOCK_RUNNING_CHECK ?? null);
		resetDemoState();
	}
	/** `MOCK_SCENARIO=rollback-deps` (or `MOCK_FIXTURES=rollback-deps`) adds provider/consumer pairs for every rollback-dependency state: blocked, constrained, previewed, now safe, allowed, protected, and a manual rollback that breaks a consumer (rollback-deps-fixtures.ts). */
	if (process.env.MOCK_SCENARIO === 'rollback-deps' || fixtureFlags.includes('rollback-deps')) {
		(await import('./src/lib/demo/rollback-deps-fixtures')).install(true);
		resetDemoState();
	}
	/** `MOCK_FIXTURES=bake-checks` adds catalog-api, payments-api and search-api: Kruise canaries whose HealthChecks carry the bake health history (a baking step, a crash, a patch at scaled length with a Pending check; bake-checks-fixtures.ts). Mock only. */
	if (fixtureFlags.includes('bake-checks')) {
		(await import('./src/lib/demo/bake-checks-fixtures')).install();
		resetDemoState();
	}
	/** `MOCK_FIXTURES=film-app` adds checkout-web: the landing film's calm App page (every place healthy on 4.45.0, 4.46.0 deployed nowhere yet; film-app-fixtures.ts). */
	if (fixtureFlags.includes('film-app')) {
		(await import('./src/lib/demo/film-app-fixtures')).install();
		resetDemoState();
	}
	/** `MOCK_FIXTURES=stress` (home h3): about 200 more apps and about 1,000 deploys today for Home at fleet size (stress-fixtures.ts). Name it AFTER auto-rollback and film-app, whose registered GitHub apps it adds to. Its deploy windows are served by the schedules overlay in `handle` below. */
	let stress: typeof import('./src/lib/demo/stress-fixtures') | null = null;
	if (fixtureFlags.includes('stress')) {
		stress = await import('./src/lib/demo/stress-fixtures');
		stress.install(true);
		resetDemoState();
	}
	/** `MOCK_FIXTURES=home-asks-3` / `home-asks-6` (exp/home-h2) add apps so Home's "Needs you" holds exactly 3 / 6 asks (the base mock has 1): the viewer's own failing and recovered changes plus approvals they can give (home-asks-fixtures.ts). Name them AFTER auto-rollback and film-app, whose registered apps they add to. */
	{
		const asks = fixtureFlags.includes('home-asks-6') ? 6 : fixtureFlags.includes('home-asks-3') ? 3 : 0;
		if (asks) {
			(await import('./src/lib/demo/home-asks-fixtures')).install(asks);
			resetDemoState();
		}
	}
	/** `MOCK_FIXTURES=wavemark` (exp/wavemark) adds cart-pricing, order-router and fraud-scorer: a prod node with 2, 3 and 6 sites in mixed states (deploying, checking, held, failed, healthy) for the environment strip's one-mark-per-node options (wavemark-fixtures.ts). Additive: name it AFTER auto-rollback and film-app. Mock only. */
	if (fixtureFlags.includes('wavemark')) {
		(await import('./src/lib/demo/wavemark-fixtures')).install(true);
		resetDemoState();
	}
	/** `MOCK_FIXTURES=deps-large` adds a 32-service storefront estate (4 places each, 46 contracts, promotion gates, releases in flight, 5 held consumers) for the dependency map (deps-large-fixtures.ts). Mock only. */
	if (fixtureFlags.includes('deps-large')) {
		(await import('./src/lib/demo/deps-large-fixtures')).install(true);
		resetDemoState();
	}
	/** `MOCK_FIXTURES=stress-fleet` adds 200 services in five places each (about 1,000 deploys a day) to check a surface stays calm at scale (FILM-BAR §5c), plus `atlas-deep`, one 40-release, 11-place app for the app page's volume check (stress-fleet-fixtures.ts). Mock only. */
	if (fixtureFlags.includes('stress-fleet')) {
		(await import('./src/lib/demo/stress-fleet-fixtures')).install(true);
		resetDemoState();
	}
	/** `MOCK_FIXTURES=change-stress` adds ONE monorepo change (exampleco/fleet-sdk) that ships as 40 services in five places each, for the change page at volume (FILM-BAR §5c; change-stress-fixtures.ts). Additive: name it AFTER auto-rollback and film-app. Mock only. */
	if (fixtureFlags.includes('change-stress')) {
		(await import('./src/lib/demo/change-stress-fixtures')).install(true);
		resetDemoState();
	}
	/** `MOCK_FIXTURES=deps-calm` serves ONLY the film's calm 17-service estate (one held contract) for the dependency map (deps-calm-fixtures.ts). Exclusive, mock only: run it on its own port. */
	if (fixtureFlags.includes('deps-calm')) {
		(await import('./src/lib/demo/deps-calm-fixtures')).install(true);
		resetDemoState();
	}
	/** `MOCK_FIXTURES=helm` adds `hello-helm`: HelmReleases in dev, staging and production, one mid-upgrade (helm-fixtures.ts). */
	if (fixtureFlags.includes('helm')) {
		(await import('./src/lib/demo/helm-fixtures')).install();
		resetDemoState();
	}
	/** `MOCK_FIXTURES=fleet` serves the PROPOSED `GET /api/fleet/clusters` (k8s/Flux/controller versions, nodes, region per cluster; fleet-clusters-mock.ts). Mock only. */
	if (fixtureFlags.includes('fleet')) {
		(await import('./src/lib/demo/fleet-clusters-mock')).install(true, fixtureFlags.includes('stress-fleet'));
	}
	const homeFixture = loadHomeFixture();
	/**
	 * ⭐ SCENARIO PER REQUEST (r39). `MOCK_SCENARIO=home-incident|home-calm|home-quiet` is the default; the `kuberik_scenario` cookie (set by
	 * the page when its URL carries `?scenario=calm`, `?calm=1` or `?quiet=1`, see `$lib/demo/scenario-cookie.ts`) overrides it per request, so one
	 * server shows all three over the same fixture. Without MOCK_SCENARIO=home-* the mock serves its generic fleet, as before.
	 */
	const byScenario = new Map<HomeScenario, HomeFixture>();
	const fixtureFor = (cookie: string | undefined): HomeFixture | null => {
		if (!homeFixture) return null;
		const m = /(?:^|;\s*)kuberik_scenario=([^;]+)/.exec(cookie ?? '');
		const sc = homeScenarioOf(m?.[1]) ?? homeScenarioOf(process.env.MOCK_SCENARIO) ?? 'home-incident';
		if (!byScenario.has(sc)) byScenario.set(sc, homeScenarioFixture(homeFixture, sc));
		return byScenario.get(sc)!;
	};
	return {
		name: 'mock-api',
		configureServer(server) {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			server.middlewares.use(async (req: any, res: any, next: () => void) => {
				if (!req.url?.startsWith('/api/')) return next();

				res.setHeader('Content-Type', 'application/json');
				const body = await readRequestBody(req);

				/**
				 * ⚠️ THE OUTAGE HARNESS, ENV-GATED AND INERT BY DEFAULT.
				 *
				 * A UX critic reproduced finding 2 by scaling `deploy/rollout-dashboard`
				 * to 0 on the live hub — which works, and takes the dashboard away from
				 * everyone else sharing the cluster. These three flags reproduce the
				 * same three states on your own port, so nobody has to break a shared
				 * environment to look at a failed page:
				 *
				 *   MOCK_OUTAGE=1   every /api answers 503 with no body, exactly as
				 *                   Envoy does when the deployment has no endpoints.
				 *   MOCK_SLOW=<ms>  every /api answers after <ms>, for the "is it still
				 *                   trying, or is it stuck?" state.
				 *   MOCK_PARTIAL=1  the hub FAILS SOFT: 200 with one spoke's rollouts
				 *                   missing and the spoke named in `clusterErrors`.
				 *                   The page is then PARTLY true, which is the same lie
				 *                   in miniature.
				 *   MOCK_PARTIAL=slow|unreachable  one cluster's LAST-KNOWN data stays on the
				 *                   page, flagged stale with that typed reason.
				 *   MOCK_GITHUB_MS=<ms>  only GitHub-backed routes are slow (see below).
 *   MOCK_FAIL=1     the rollout's events list gains a Normal/Warning
				 *                   pair, so `EventsCard`'s info glyph is reachable.
				 *
				 * Without them this block does nothing at all.
				 */
				// `MOCK_OUTAGE=1` plus `rm/touch .mock-up` lets you bring the API back
				// WITHOUT restarting Vite — which matters, because a Vite restart
				// reloads the page and a reload is precisely what the recovery
				// question is asking about ("does it heal, or must I know to reload?").
				if (process.env.MOCK_OUTAGE && !existsSync('.mock-up')) {
					res.statusCode = 503;
					res.setHeader('Content-Type', 'text/plain');
					return res.end('upstream connect error or disconnect/reset before headers');
				}
				/* MOCK_GITHUB_MS=<ms>: only the GitHub-backed routes (/api/github/*, a rollout's /commits) answer after <ms>, the cost a real
				   server pays asking GitHub; for timing what the browser does with that wait (cold vs repeat visit). */
				const ghMs = Number(process.env.MOCK_GITHUB_MS || 0);
				const isGithubRoute = /^\/api\/(clusters\/[^/]+\/)?(github\/|rollouts\/[^/]+\/[^/]+\/commits(\?|$))/.test(String(req.url));
				const slowMs = Number(process.env.MOCK_SLOW || 0) + (isGithubRoute ? ghMs : 0);
				if (slowMs > 0) {
					const url = req.url;
					setTimeout(() => {
						req.url = url;
						handle(req, res, body);
					}, slowMs);
					return;
				}
				return handle(req, res, body);
			});

			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			function handle(req: any, res: any, body?: string) {
				let fx: HomeFixture | null;
				const result: MockResult =
					((fx = fixtureFor(req.headers?.cookie)) && respondHomeIncident(req.method ?? 'GET', req.url, fx, new Date(), staleMockMode(process.env.MOCK_PARTIAL))) ||
					respond(req.method ?? 'GET', req.url, {
					partial: !!process.env.MOCK_PARTIAL && !staleMockMode(process.env.MOCK_PARTIAL),
					stale: staleMockMode(process.env.MOCK_PARTIAL),
					fail: !!process.env.MOCK_FAIL,
					body
				});

				/* home h3 overlays (dev mock only, additive): the delivery stats route, and the cluster schedules the bulk /api/schedules lacks */
				const path = String(req.url).split('?')[0].replace(/^\/api\/clusters\/[^/]+/, '/api');
				if (req.method === 'GET' && path === '/api/stats/delivery') {
					const days = Number(new URLSearchParams(String(req.url).split('?')[1] ?? '').get('days')) || 14;
					const list = respond('GET', '/api/rollouts', {});
					result.status = 200;
					result.body = JSON.stringify(deliveryStatsFromBody(list.body, new Date(demoClockSnapshot().now), days));
				} else if (req.method === 'GET' && result.status === 200 && (path === '/api/schedules' || /^\/api\/rollouts\/[^/]+\/[^/]+\/schedules$/.test(path))) {
					const ns = path === '/api/schedules' ? null : path.split('/')[3];
					const j = JSON.parse(result.body ?? '{}');
					const cluster: unknown[] = j.clusterRolloutSchedules?.items ?? [];
					const names = new Set(cluster.map((x) => (x as { metadata?: { name?: string } }).metadata?.name));
					const add: unknown[] = [];
					/* the base fleet's business-hours (bypass-demo.ts) is real in the per-rollout route; the bulk one now says so too, so Home can see when it opens */
					if (!ns) add.push(bypassSchedule());
					if (stress && (!ns || stress.stressRolloutNamespace(ns))) add.push(...stress.stressSchedules());
					const fresh = add.filter((x) => !names.has((x as { metadata: { name: string } }).metadata.name));
					if (fresh.length) {
						j.clusterRolloutSchedules = { items: [...cluster, ...fresh] };
						result.body = JSON.stringify(j);
					}
				}

				res.statusCode = result.status;
				for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);

				if (result.stream) {
					// ⛔ THE TEARDOWN IS NOT OPTIONAL. An SSE route that keeps its
					// timers after the browser navigates away is the same leak the
					// dev proxy shipped (1038 subscribers, see `vite.config.ts`).
					const stop = result.stream.start((chunk) => res.write(chunk));
					req.on('close', stop);
					return;
				}
				return res.end((fx ? overlayApprovals(stampGateKinds(result.body)) : stampGateKinds(result.body)) ?? '{}');
			}
		}
	};
}
