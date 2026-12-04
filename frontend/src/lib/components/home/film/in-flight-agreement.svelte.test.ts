/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Home truth fix (2026-12-04): Home's "N in flight" (Your changes) and /changes' "N in flight" are one fact, counted by ONE rule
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
import { changesWhy } from '$lib/components/new/changes-why';
import { isInFlight } from '$lib/components/new/in-flight';
import { homeFilm } from './home-film';
import { tracksRollup } from './rollups';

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

for (const estate of ['demo', 'stress', 'stress-fleet'] as Estate[])
	it(`${estate}: Home's in-flight count equals /changes' in-flight count (mine), listed rows included`, () => {
		serve(estate);
		const W = changesWhy('incident');
		const F = homeFilm('incident');
		expect(W.mine.counts.flying).toBeGreaterThan(0);
		expect(F.tracks.length).toBe(W.mine.counts.flying);
		expect(F.tracks.map((t) => t.key).sort()).toEqual([...W.mine.live, ...W.mine.rest].filter(isInFlight).map((r) => r.key).sort());
		expect(tracksRollup(F)).toBe(`${W.mine.counts.flying} in flight`);
	}, 240_000);

for (const estate of ['demo', 'stress'] as Estate[])
	it(`${estate}: while the changes load, Home prints no count and no "Nothing"/"None" sentence`, () => {
		serve(estate, 'loading');
		const F = homeFilm('incident');
		expect(F.loading).toBe(true);
		expect(tracksRollup(F)).toBe('');
		expect(tracksRollup(F)).not.toMatch(/\d|none|nothing/i);
		serve(estate, 'ok');
		expect(homeFilm('incident').loading).toBe(false);
	}, 240_000);
