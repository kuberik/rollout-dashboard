/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * R4-P1 (changes-list-why r5, truth blocker): on the stress port (MOCK_FIXTURES=auto-rollback,film-app,stress-fleet) Home said 3 Failing
 * while /changes?opt=why listed no failing change: the stress fixture REPLACED the registered GitHub apps, so search-indexer, catalog-sync and
 * payments-gateway kept failing rollouts but lost their merged changes. Built here exactly as dev-mock-api.ts builds that port, served through
 * the mock API (respond / respondGithub) as FleetGate installs it, then Home's Fleet and /changes are asked the same question.
 */
import { it, expect, afterAll, vi } from 'vitest';
import { resetDemoState } from '$lib/demo/state';
import { respond } from '$lib/demo/respond';
import { respondGithub } from '$lib/demo/github-data';
import { install as autoRollback } from '$lib/demo/auto-rollback-fixtures';
import { install as overviewFilm } from '$lib/demo/overview-film-fixtures';
import { install as filmApp } from '$lib/demo/film-app-fixtures';
import { install as stress } from '$lib/demo/stress-fleet-fixtures';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { fixtureSource } from '$lib/components/home/sketch/home-data';
import { environmentsPipeline } from '$lib/components/new/env/pipeline';
import { fleetStates } from '$lib/components/home/film/h2b/fleet-summary';
import { changesWhy } from './changes-why';
import { rolloutsList } from './rollouts-page';
import { scenarioOf } from './scenario';

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));

function serve(withStress: boolean) {
	autoRollback(true);
	overviewFilm(true);
	resetDemoState();
	filmApp();
	resetDemoState();
	if (withStress) {
		stress(true);
		resetDemoState();
	}
	const d = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const ch = JSON.parse(respondGithub('GET', '/api/github/changes', new URLSearchParams({ days: '30' }))?.body ?? '{}');
	const base = fixtureSource();
	installLiveSource({
		...base,
		rollouts: d.rollouts?.items ?? [],
		environments: d.environments?.items ?? [],
		rolloutDependencies: d.rolloutDependencies ?? null,
		kustomizations: d.kustomizations?.items ?? [],
		kruiseRollouts: d.kruiseRollouts?.items ?? [],
		changes: ch.changes ?? [],
		changesState: 'ok',
		healthChecks: null,
		me: String(ch.user ?? base.me).toLowerCase(),
		now: new Date()
	} as any);
}
afterAll(() => {
	installLiveSource(null);
	stress(false);
});

/* the apps Home's Fleet counts as Failing (every app once, on its worst state), and the apps /changes names on a failing change (its repo,
   or the one service of a multi-service change that fails) */
function failingBoth() {
	const P = environmentsPipeline('incident');
	const home = new Set(P.stages.flatMap((s) => s.cols.flatMap((c) => c.look)).filter((l) => l.look === 'failing').map((l) => l.app));
	const W = changesWhy('incident');
	const rows = [...W.mine.live, ...W.mine.rest, ...W.team.all].filter((r) => r.state === 'failed' && !r.recovered);
	return { home, homeN: fleetStates(P).failing, changes: new Set(rows.map((r) => r.worst ?? r.repo)), changesN: W.mine.counts.failing + W.team.counts.failing };
}

for (const withStress of [false, true])
	it(`${withStress ? 'stress' : 'demo'}: /changes and Home agree on the failing count and on which apps fail`, () => {
		serve(withStress);
		const f = failingBoth();
		expect(f.homeN).toBeGreaterThan(0);
		expect([...f.changes].sort()).toEqual([...f.home].sort());
		expect(f.changesN).toBe(f.homeN);
		if (withStress) for (const app of ['search-indexer', 'catalog-sync', 'payments-gateway']) expect(f.changes.has(app)).toBe(true);
	}, 240_000);
/* R6-P1: every Team line owns its titles; lines + "more in flight" + "at rest" add up to the rollup's total, no title twice */
for (const withStress of [false, true])
	it(`${withStress ? 'stress' : 'demo'}: Team lines + more in flight + at rest = every team change, no title listed twice`, () => {
		serve(withStress);
		const T = changesWhy('incident').team;
		const owned = T.groups.flatMap((g) => [...g.rows, ...g.extra]);
		const lineN = T.groups.reduce((n, g) => n + g.rows.length + g.hidden, 0);
		expect(lineN).toBe(owned.length);
		const keys = [...owned, ...T.more, ...T.rest].map((r) => r.key);
		expect(new Set(keys).size).toBe(keys.length);
		expect(lineN + T.more.length + T.rest.length).toBe(T.all.length);
		expect(T.counts.flying + T.counts.rest).toBe(T.all.filter((r) => !r.ask).length);
		/* "more in flight" holds only changes under no line: none is stopped */
		for (const r of T.more) expect(['failed', 'held', 'approval', 'approval-yours']).not.toContain(r.state);
	}, 240_000);
it('stress: install(false) takes out only the stress repos; the other fixtures keep their changes', () => {
	serve(true);
	stress(false);
	const ch = JSON.parse(respondGithub('GET', '/api/github/changes', new URLSearchParams({ days: '30' }))?.body ?? '{}');
	const repos = new Set((ch.changes ?? []).map((c: { repo: string }) => c.repo));
	expect(repos.has('catalog-sync')).toBe(true);
	expect(repos.has('atlas-api')).toBe(false);
}, 240_000);

/* /rollouts on the stress port never left its skeleton: the stress estate's `basket-api` collided with overview-film's, the page threw svelte's
   each_key_duplicate on two rows of one place, and the gate stayed on its skeleton for good. Every rollout of the served stress fleet is unique,
   and every row of the list is keyed uniquely, within a time bound. */
it('stress: every served rollout is unique and /rollouts builds unique row keys', () => {
	serve(true);
	const d = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const ids = (d.rollouts.items as { cluster?: string; metadata: { namespace: string; name: string } }[]).map((r) => `${r.cluster ?? ''}/${r.metadata.namespace}/${r.metadata.name}`);
	expect(ids.length).toBeGreaterThan(1000);
	expect(new Set(ids).size).toBe(ids.length);
	const t0 = performance.now();
	const P = rolloutsList(scenarioOf(new URL('http://localhost/')));
	const keys = [...P.groups.flatMap((g) => g.rows.map((r) => r.key)), ...(P.attention ?? []).map((a) => a.key)];
	expect(performance.now() - t0).toBeLessThan(10_000);
	expect(keys.length).toBeGreaterThan(0);
	expect(new Set(keys).size).toBe(keys.length);
});
