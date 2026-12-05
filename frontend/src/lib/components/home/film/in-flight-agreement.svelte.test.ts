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
import { changesPage } from '$lib/components/new/changes-page';
import { asksRollup } from './h2b/ask-words';

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));

type Estate = 'demo' | 'stress' | 'stress-fleet';
function serve(estate: Estate, changesState: 'ok' | 'loading' = 'ok') {
	stressFleet(false); stress(false); /* an estate never inherits the previous test's */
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

/* Home truth (2026-12-04): Home's asks (approvals, one per gate) and /changes' Attention (the changes behind them) are one set seen two ways. */
for (const estate of ['demo', 'stress', 'stress-fleet'] as Estate[])
	it(`${estate}: every approval Home asks for is on /changes' Attention, named as /changes names it`, () => {
		serve(estate);
		const F = homeFilm('incident');
		const P = changesPage('incident');
		const approvals = F.needs.filter((n) => !n.failed);
		expect(approvals.length).toBeGreaterThan(0);
		const rowKey = (a: (typeof P.attention)[number]) => a.p.ride.row?.key;
		for (const n of approvals) {
			/* /changes folds several changes of one ride under one ask (r2 D3): the ask's own item is the one that carries Home's ref */
			const first = P.attention.find((a) => rowKey(a) === n.key && a.id.ref === n.ref) ?? P.attention.find((a) => rowKey(a) === n.key);
			expect(first, `${n.key} is on /changes Attention`).toBeTruthy();
			expect(n.ref).toBe(first!.id.ref);
			expect(n.title).toBe(first!.p.c.title);
			expect(n.person ?? undefined).toBe(first!.id.you ? 'you' : first!.id.person);
		}
		/* the same gates: Home's count of approvals = the distinct gates behind /changes' Attention (which counts the changes, so it may be larger) */
		const gates = new Set(P.attention.filter((a) => a.yours).map(rowKey));
		expect(approvals.length).toBe(gates.size);
		expect(P.counts.toApprove).toBeGreaterThanOrEqual(approvals.length);
		/* the words differ where the units differ: Home counts approvals, /changes counts changes to approve */
		expect(asksRollup(F.needs)).toContain(`${approvals.length} approval`);
	}, 240_000);

for (const estate of ['demo', 'stress', 'stress-fleet'] as Estate[])
	it(`${estate}: while the changes load, Home prints no count and no "Nothing"/"None" sentence`, () => {
		serve(estate, 'loading');
		const F = homeFilm('incident');
		expect(F.loading).toBe(true);
		expect(tracksRollup(F)).toBe('');
		expect(tracksRollup(F)).not.toMatch(/\d|none|nothing/i);
		serve(estate, 'ok');
		expect(homeFilm('incident').loading).toBe(false);
	}, 240_000);
