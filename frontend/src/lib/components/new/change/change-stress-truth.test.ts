import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { install, CHANGE_STRESS_SERVICES } from '$lib/demo/change-stress-fixtures';
import { installLiveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { findChange, classified } from './detail-model';
import { whereOf, journeyOf, stateCounts, MAX_APPS } from './where-model';

/**
 * change-page-why truth fix (2026-12-03): a change shipped as many services lists EVERY service, not only those with a row that needs a
 * look. fleet-sdk #56 ships as 40 services; the shared changes() model listed the 6 that failed or waited, so the change page drew 6 apps
 * and its counts disagreed with the fleet. Mock-only fixture, served through the mock API exactly as the page reads it.
 */
let slug = '';
beforeAll(() => {
	install(true);
	resetDemoState();
	const l = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const gh = JSON.parse(respond('GET', '/api/github/changes?days=365').body!);
	installLiveSource({ rollouts: l.rollouts.items, environments: l.environments.items, rolloutDependencies: l.rolloutDependencies, kustomizations: [], kruiseRollouts: [], changes: gh.changes, changesState: 'ok', healthChecks: null, github: { configured: true, connected: true, login: 'danielreed' }, me: 'danielreed', now: new Date() } as unknown as FleetSource);
	const pr = (gh.changes as { repo: string; htmlUrl: string }[]).find((c) => c.repo === 'fleet-sdk')!;
	slug = 'github.com' + new URL(pr.htmlUrl).pathname;
});
afterAll(() => { installLiveSource(null); install(false); resetDemoState(); });

describe('a change shipped as 40 services', () => {
	it('lists all 40 services, whatever their state', () => {
		const c = findChange(slug, 'incident')!;
		expect(c, slug).toBeTruthy();
		expect(new Set(c.apps)).toEqual(new Set(CHANGE_STRESS_SERVICES));
	});
	it('classifies the failed and waiting places of the fixture, and a service at rest runs the change everywhere', () => {
		const c = findChange(slug, 'incident')!;
		const { places, all } = classified(c, 'incident');
		expect(all.length).toBe(200);
		const kind = (app: number, k: string) => places.filter((p) => p.app === CHANGE_STRESS_SERVICES[app] && p.kind === k).length;
		for (const i of [4, 17, 31]) expect(kind(i, 'failed'), CHANGE_STRESS_SERVICES[i]).toBe(1);
		for (const i of [9, 22, 36]) expect(kind(i, 'waiting'), CHANGE_STRESS_SERVICES[i]).toBe(1);
		expect(kind(0, 'running')).toBe(5);
	});
	it('the main card keeps every failing service a row and every waiting one counted', () => {
		const c = findChange(slug, 'incident')!;
		const shown = new Set(whereOf(c, 'incident').apps.map((a) => a.app));
		for (const i of [4, 17, 31]) expect(shown.has(CHANGE_STRESS_SERVICES[i]), CHANGE_STRESS_SERVICES[i]).toBe(true);
		/* a waiting service is a row or counted behind "+N more", never lost */
		const behind = new Set(whereOf(c, 'incident').aggregates.flatMap((g) => (g.kind === 'more' ? g.apps : [])));
		for (const i of [9, 22, 36]) expect(shown.has(CHANGE_STRESS_SERVICES[i]) || behind.has(CHANGE_STRESS_SERVICES[i]), CHANGE_STRESS_SERVICES[i]).toBe(true);
	});
	it('the card stays the same size: at most MAX_APPS app rows, a "+N more" row and the Deployed fold', () => {
		const w = whereOf(findChange(slug, 'incident')!, 'incident');
		expect(w.total).toBe(40);
		expect(w.apps.length).toBeLessThanOrEqual(MAX_APPS);
		expect(w.aggregates.length).toBeLessThanOrEqual(2);
		expect(w.aggregates.filter((g) => g.kind === 'rest').length).toBe(1);
		/* a 40-service change draws no place rows (more than 3 apps) */
		expect(w.apps.every((a) => a.rows.length === 0)).toBe(true);
		/* every app in the Deployed fold runs the change in every place it has */
		for (const name of w.aggregates.find((g) => g.kind === 'rest')!.apps) {
			const a = w.all.find((x) => x.app === name)!;
			expect(a.pills.every((p) => p.reached && p.state === 'rest'), name).toBe(true);
		}
	});
	it('the fold never hides an adverse or in-flight app: shown + aggregate counts equal the app count per state', () => {
		const w = whereOf(findChange(slug, 'incident')!, 'incident');
		const got = stateCounts(w, true), want = stateCounts(w, false);
		for (const [s, n] of want) expect(got.get(s) ?? 0, s).toBe(n);
		expect([...got.values()].reduce((a, b) => a + b, 0)).toBe(40);
		expect(want.get('failed')).toBe(3);
		expect(want.get('approval')).toBe(3);
		expect(want.get('checking')).toBe(4);
	});
	it('the card names its ONE count over every app, not the shown ones, and the journey is not done while prod fails', () => {
		const c = findChange(slug, 'incident')!;
		const w = whereOf(c, 'incident');
		expect(w.rollup).toMatch(/^\d+ of 40 apps in prod$/);
		expect(journeyOf(c, 'incident')[3].mark).toBe('failed');
	});
});
