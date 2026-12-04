/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * (fixture loader copied from in-flight-agreement.svelte.test.ts) ONE CLOCK (SPEC-R2 D1): the Spotlight's countdown instant equals the Up next window row's instant.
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
import { homeFilm, askUrgency } from './home-film';
import { opensAtForHref } from './window-clock';
import { collectUpNext } from './h3/up-next';

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));

type Estate = 'demo' | 'stress' | 'stress-fleet';
function serve(estate: Estate, changesState: 'ok' | 'loading' = 'ok') {
	autoRollback(true); overviewFilm(true); resetDemoState(); filmApp(); resetDemoState();
	if (estate === 'stress') { stress(true); resetDemoState(); }
	if (estate === 'stress-fleet') { stressFleet(true); resetDemoState(); }
	const d = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const ch = JSON.parse(respondGithub('GET', '/api/github/changes', new URLSearchParams({ days: '30' }))?.body ?? '{}');
	const base = fixtureSource();
	const sch = JSON.parse(respond('GET', '/api/schedules?namespace=all').body ?? '{}');
	installLiveSource({
		...base,
		rollouts: d.rollouts?.items ?? [], environments: d.environments?.items ?? [], rolloutDependencies: d.rolloutDependencies ?? null,
		kustomizations: d.kustomizations?.items ?? [], kruiseRollouts: d.kruiseRollouts?.items ?? [],
		changes: changesState === 'loading' ? [] : (ch.changes ?? []), changesState, healthChecks: null, schedules: new Map([['', sch]]), schedulesState: 'ok',
		me: String(ch.user ?? base.me).toLowerCase(), now: new Date()
	} as any);
}
afterAll(() => { installLiveSource(null); stressFleet(false); stress(false); filmApp(false as any); autoRollback(false); overviewFilm(false); resetDemoState(); });


for (const estate of ['demo', 'stress'] as Estate[])
	it(`${estate}: every ask held by a deploy window has its opensAt in Up next as a window row at the same instant`, () => {
		serve(estate);
		const F = homeFilm('incident');
		const rows = collectUpNext('incident' as never, F, 1000).rows.filter((r) => r.kind === 'window').map((r) => r.at);
		const held = F.needs.filter((n) => n.opensAt !== null);
		if (estate === 'demo') expect(held.length).toBeGreaterThan(0);
		const lead = askUrgency(F.needs)[0];
		for (const n of held) {
			expect(n.opensAt).toBe(opensAtForHref(n.href)); /* the Spotlight's instant IS the shared helper's */
			if (n.key === lead.key) expect(rows).not.toContain(n.opensAt); /* the lead's window is stated once, in the Spotlight */
			else expect(rows).toContain(n.opensAt);
		}
	}, 240_000);
