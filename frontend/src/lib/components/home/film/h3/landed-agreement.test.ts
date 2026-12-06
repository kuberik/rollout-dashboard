/**
 * Home's Landed card (?next=landed) agrees with /changes' "Landed 24h" quick filter: the card's membership is that list's,
 * so the card and the list it links to always count the same changes. Fixture loading copied from now-moving-agreement.
 */
import { it, expect, afterAll, vi } from 'vitest';
import { resetDemoState } from '$lib/demo/state';
import { respond } from '$lib/demo/respond';
import { respondGithub } from '$lib/demo/github-data';
import { install as autoRollback } from '$lib/demo/auto-rollback-fixtures';
import { install as overviewFilm } from '$lib/demo/overview-film-fixtures';
import { install as filmApp } from '$lib/demo/film-app-fixtures';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { fixtureSource } from '$lib/components/home/sketch/home-data';
import { allChanges } from '$lib/components/new/changes-scope';
import { landedRecent } from './landed';

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));

/* pinned clocks (fixtures are stamped from the wall clock): midday and 34 minutes after UTC midnight, the instant the old UTC-day rule broke */
function serve(at: string) {
	vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(at));
	autoRollback(true); overviewFilm(true); resetDemoState(); filmApp(); resetDemoState();
	const d = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const ch = JSON.parse(respondGithub('GET', '/api/github/changes', new URLSearchParams({ days: '30' }))?.body ?? '{}');
	const base = fixtureSource();
	installLiveSource({
		...base,
		rollouts: d.rollouts?.items ?? [], environments: d.environments?.items ?? [], rolloutDependencies: d.rolloutDependencies ?? null,
		kustomizations: d.kustomizations?.items ?? [], kruiseRollouts: d.kruiseRollouts?.items ?? [],
		changes: ch.changes ?? [], changesState: 'ok', healthChecks: null,
		me: String(ch.user ?? base.me).toLowerCase(), now: new Date()
	} as any);
}
afterAll(() => { vi.useRealTimers(); installLiveSource(null); filmApp(false as any); autoRollback(false); overviewFilm(false); resetDemoState(); });

for (const at of ['2026-12-02T14:00:00Z', '2026-12-06T00:34:00Z'])
it(`Home Landed counts exactly the changes /changes "Landed 24h" holds @ ${at}`, () => {
	serve(at);
	const hs = 'incident' as any;
	const list = new Set(allChanges(hs).landed.map((l) => l.key));
	const home = landedRecent(hs, 10_000);
	expect(list.size).toBeGreaterThan(0);
	expect(home.total).toBe(list.size);
	for (const r of home.rows) expect(list.has(r.key)).toBe(true);
}, 240_000);
