/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * PERF pin (changes-improve r2): FleetGate rebuilds the FleetSource as hc / schedules / GitHub answer; the home model must reuse the card stack
 * while rollouts / environments / dependencies keep their identity, and the result must equal a cold build. Stress fleet, as dev-mock-api serves it.
 * The bound is generous (a CPU-loaded CI box): the pre-memo cost of the five builds was ~5x one build, the memoised cost is ~1.5x.
 */
import { it, expect, afterAll, vi } from 'vitest';
import { resetDemoState } from '$lib/demo/state';
import { respond } from '$lib/demo/respond';
import { respondGithub } from '$lib/demo/github-data';
import { install as autoRollback } from '$lib/demo/auto-rollback-fixtures';
import { install as overviewFilm } from '$lib/demo/overview-film-fixtures';
import { install as filmApp } from '$lib/demo/film-app-fixtures';
import { install as stress } from '$lib/demo/stress-fleet-fixtures';
import { buildHomeModel, clearHomeModelMemo } from './home-model';
import { buildRolloutCards } from '../rollout-cards';

vi.mock('../rollout-cards', async (orig) => {
	const actual = await orig<typeof import('../rollout-cards')>();
	return { ...actual, buildRolloutCards: vi.fn(actual.buildRolloutCards) };
});

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));
afterAll(() => stress(false));

it('five source rebuilds on the same fleet cost about one build, and equal a cold build', () => {
	autoRollback(true); overviewFilm(true); resetDemoState(); filmApp(); resetDemoState(); stress(true); resetDemoState();
	const d = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const ch = JSON.parse(respondGithub('GET', '/api/github/changes', new URLSearchParams({ days: '30' }))?.body ?? '{}');
	const rollouts = d.rollouts?.items ?? [], environments = d.environments?.items ?? [], rolloutDependencies = d.rolloutDependencies ?? null;
	const kustomizations = d.kustomizations?.items ?? [], kruiseRollouts = d.kruiseRollouts?.items ?? [];
	const now = new Date();
	const none: any[] = [];
	const build = (changes: any[]) => buildHomeModel({ changes, rollouts, environments, rolloutDependencies, kustomizations, kruiseRollouts, me: String(ch.user ?? '').toLowerCase(), now, healthChecks: null });

	clearHomeModelMemo();
	vi.mocked(buildRolloutCards).mockClear();
	const t0 = performance.now();
	const first = build(none); /* cold: also warms the module */
	const cold = performance.now() - t0;
	const t1 = performance.now();
	for (let i = 0; i < 3; i++) build(none);
	const final = build(ch.changes ?? []);
	const rebuilds = performance.now() - t1;
	/* the deterministic pin: four more builds, one with changes, never rebuild the card stack */
	expect(vi.mocked(buildRolloutCards)).toHaveBeenCalledTimes(1);
	/* and the clock agrees, with generous slack for a loaded box: the four rebuilds are not four cold builds */
	expect(rebuilds).toBeLessThan(Math.max(cold * 4, 3000));
	expect(first.apps.length).toBeGreaterThan(0);
	/* identical to a build that cannot hit the memo (a copy of the rollouts breaks the key) */
	const fresh = buildHomeModel({ changes: ch.changes ?? [], rollouts: [...rollouts], environments: [...environments], rolloutDependencies, kustomizations, kruiseRollouts, me: String(ch.user ?? '').toLowerCase(), now, healthChecks: null });
	expect(JSON.stringify(final)).toBe(JSON.stringify(fresh));
}, 60_000);
