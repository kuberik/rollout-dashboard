/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Truth r2c: "is this approval yours" is ONE rule, whether the viewer can approve that place. It never depends on whether Home
 * picked the place as its lead (the app page flipped with the mock clock). Lead or not, an approval the viewer can give is needsYou,
 * says "Waits for your approval", carries Approve, and canApproveAt agrees.
 */
import { it, expect, afterAll, vi } from 'vitest';
import { resetDemoState } from '$lib/demo/state';
import { respond } from '$lib/demo/respond';
import { respondGithub } from '$lib/demo/github-data';
import { install as autoRollback } from '$lib/demo/auto-rollback-fixtures';
import { install as overviewFilm } from '$lib/demo/overview-film-fixtures';
import { install as filmApp } from '$lib/demo/film-app-fixtures';
import { install as stressFleet } from '$lib/demo/stress-fleet-fixtures';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { fixtureSource } from '$lib/components/home/sketch/home-data';
import { rollouts, canApproveAt } from '$lib/components/new/data';

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));

type Estate = 'demo' | 'stress-fleet';
function serve(estate: Estate, changesState: 'ok' | 'loading' = 'ok') {
	autoRollback(true); overviewFilm(true); resetDemoState(); filmApp(); resetDemoState();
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
afterAll(() => { installLiveSource(null); stressFleet(false); filmApp(false as any); autoRollback(false); overviewFilm(false); resetDemoState(); });

for (const estate of ['demo', 'stress-fleet'] as Estate[]) {
	it(`${estate}: an approval is yours by the viewer's ability, lead or not`, () => {
		serve(estate);
		const rows = rollouts('incident').rows.filter((r) => r.state === 'awaiting-approval');
		expect(rows.length).toBeGreaterThan(0);
		for (const r of rows) {
			const yours = r.needsYou;
						expect(r.action?.kind === 'approve', `${r.key} action`).toBe(yours);
			if (r.lead) expect(yours, `${r.key} lead`).toBe(canApproveAt(r.href, 'incident'));
			if (yours) expect(canApproveAt(r.href, 'incident'), `${r.key} canApproveAt`).toBe(true);
		}
		/* a lead approval is as much the viewer's as any other */
		for (const r of rows.filter((x) => x.lead)) expect(r.needsYou).toBe(true);
	}, 240_000);
}
