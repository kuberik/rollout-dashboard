import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { install, CHANGE_STRESS_SERVICES } from '$lib/demo/change-stress-fixtures';
import { installLiveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { findChange, classified } from './detail-model';
import { whereOf } from './where-model';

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
	it('the main card keeps every failing and waiting service visible', () => {
		const c = findChange(slug, 'incident')!;
		const shown = new Set(whereOf(c, 'incident').apps.map((a) => a.app));
		for (const i of [4, 17, 31, 9, 22, 36]) expect(shown.has(CHANGE_STRESS_SERVICES[i]), CHANGE_STRESS_SERVICES[i]).toBe(true);
	});
});
