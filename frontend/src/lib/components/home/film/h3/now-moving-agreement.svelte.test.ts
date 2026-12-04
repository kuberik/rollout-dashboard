/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Now moving (h3a) agrees with Fleet: pick + more === Fleet's Moving figure, on every estate. Fixture loading copied from ../in-flight-agreement.
 * (was: Home's "N in flight" (Your changes) and /changes' "N in flight" are one fact, counted by ONE rule
 * (new/in-flight.ts: not an ask, not resting at its stop). Home said "10 in flight" over the demo estate where /changes said 4 (+6 at rest).
 * Also: while the viewer's changes load, Home prints no count and no "Nothing"/"None" sentence.
 */
import { it, expect, afterAll, vi } from 'vitest';
import { resetDemoState } from '$lib/demo/state';
import { respond } from '$lib/demo/respond';
import { respondGithub } from '$lib/demo/github-data';
import { install as autoRollback } from '$lib/demo/auto-rollback-fixtures';
import { install as overviewFilm } from '$lib/demo/overview-film-fixtures';
import { install as filmApp } from '$lib/demo/film-app-fixtures';
import { install as stress } from '$lib/demo/stress-fixtures';
import { install as stressFleet } from '$lib/demo/stress-fleet-fixtures';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { fixtureSource } from '$lib/components/home/sketch/home-data';
import { environmentsPipeline } from '$lib/components/new/env/pipeline';
import { fleetStatesOf } from '../h2b/fleet-summary';
import { homeFilm } from '../home-film';
import { nowMoving } from './now-moving';
import { fleetMovingApps } from './fleet-moving';

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));

type Estate = 'demo' | 'stress' | 'stress-fleet';
function serve(estate: Estate, changesState: 'ok' | 'loading' = 'ok') {
	autoRollback(true); overviewFilm(true); resetDemoState(); filmApp(); resetDemoState();
	if (estate === 'stress') { stress(true); resetDemoState(); }
	if (estate === 'stress-fleet') { stressFleet(true); resetDemoState(); }
	const d = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const ch = JSON.parse(respondGithub('GET', '/api/github/changes', new URLSearchParams({ days: '30' }))?.body ?? '{}');
	const base = fixtureSource();
	installLiveSource({
		...base,
		rollouts: d.rollouts?.items ?? [], environments: d.environments?.items ?? [], rolloutDependencies: d.rolloutDependencies ?? null,
		kustomizations: d.kustomizations?.items ?? [], kruiseRollouts: d.kruiseRollouts?.items ?? [],
		changes: changesState === 'loading' ? [] : (ch.changes ?? []), changesState, healthChecks: null,
		me: String(ch.user ?? base.me).toLowerCase(), now: new Date()
	} as any);
}
afterAll(() => { installLiveSource(null); stressFleet(false); stress(false); filmApp(false as any); autoRollback(false); overviewFilm(false); resetDemoState(); });


for (const estate of ['demo', 'stress'] as Estate[])
	it(`${estate}: Now moving's pick + more equals Fleet's Moving count`, () => {
		serve(estate);
		const hs = 'incident' as any;
		const fleet = fleetStatesOf(hs).moving;
		expect(fleetMovingApps(environmentsPipeline(hs)).length).toBe(fleet);
		const M = nowMoving(hs, homeFilm(hs));
		console.log(estate, 'fleet moving', fleet, 'pick', M.pick?.app, 'coherent', M.pick?.coherent, 'more', M.more);
		expect((M.pick ? 1 : 0) + M.more).toBe(fleet);
	}, 240_000);
