/**
 * Pins the cost AND the output of the /changes derivation on the stress fleet (built as dev-mock-api.ts builds port 1662, see changes-why-stress.svelte.test.ts).
 * Timing bounds are generous (host-load slack); the equality pin lives in changes-perf-out.json when DUMP_PERF is set (before/after compare).
 */
import { it, expect, afterAll, vi } from 'vitest';
import { flushSync } from 'svelte';
import { stats } from './derivation-scope';
import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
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
import { classifyChanges, changesPage } from './changes-page';
import { plumbOf } from './changes-plumb';
import { writeFileSync } from 'fs';

/* a frozen clock and a seeded Math.random, so two runs build the same fixture and the output can be compared run to run */
vi.hoisted(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-12-04T12:00:00Z'));
	let a = 12345;
	Math.random = () => ((a = (a * 1664525 + 1013904223) % 4294967296) / 4294967296);
});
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


const time = (f: () => unknown) => { const t = performance.now(); f(); return performance.now() - t; };
const med = (f: () => unknown, n = 5) => { f(); const r = Array.from({ length: n }, () => time(f)).sort((a, b) => a - b); return r[Math.floor(n / 2)]; };

for (const withStress of [false, true])
	it(`${withStress ? 'stress' : 'demo'}: classify / changesPage / plumbOf stay fast and their output is stable`, () => {
		serve(withStress);
		const t = { classify: med(() => classifyChanges('incident')), page: med(() => changesPage('incident')), plumb: med(() => plumbOf('incident')) };
		console.log('PERF', withStress ? 'stress' : 'demo', JSON.stringify(t), 'mine/team', classifyChanges('incident').mineP.length, classifyChanges('incident').teamP.length);
		if (process.env.DUMP_PERF) writeFileSync(`${process.env.DUMP_PERF}-${withStress ? 'stress' : 'demo'}.json`, JSON.stringify({ page: changesPage('incident'), plumb: plumbOf('incident'), cls: classifyChanges('incident') }, (_k, v) => (typeof v === 'function' ? undefined : v), 1));
		/* generous: the budget is for a loaded host (measured well under a third of these) */
		expect(t.classify).toBeLessThan(withStress ? 1500 : 400);
		expect(t.page).toBeLessThan(withStress ? 1500 : 400);
		expect(t.plumb).toBeLessThan(withStress ? 1500 : 400);
	}, 240_000);

/* the shared derived (shared-derived.svelte.ts): a read inside a $derived equals the plain read, and a new source re-derives it (never stale) */
it('stress: the shared derived equals the plain derivation and follows the source', () => {
	serve(true);
	const plain = JSON.stringify(changesPage('incident'));
	const plainN = classifyChanges('incident').teamP.length;
	let seen = '', seenN = -1;
	stats.track = true; stats.byKey.clear();
	const cleanup = $effect.root(() => {
		const page = $derived(changesPage('incident'));
		const cls = $derived(classifyChanges('incident'));
		$effect(() => { seen = JSON.stringify(page); seenN = cls.teamP.length; });
	});
	flushSync();
	expect(seen).toBe(plain);
	expect(seenN).toBe(plainN);
	/* two consumers and a page that reads it too: the classification ran ONCE (was once per consumer) */
	expect(stats.byKey.get('classify|incident')).toBe(1);
	stats.track = false;
	/* a source without GitHub changes: the shared derived must drop every change, not serve the one it held */
	const src = liveSource()!;
	installLiveSource({ ...src, changes: [], changesState: 'ok' } as typeof src);
	flushSync();
	expect(seenN).toBe(0);
	expect(seen).not.toBe(plain);
	cleanup();
}, 240_000);
