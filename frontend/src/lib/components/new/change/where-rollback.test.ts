import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { install } from '$lib/demo/auto-rollback-fixtures';
import { installLiveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { findChange } from './detail-model';
import { whereOf, journeyOf, rollbackOf, rolledBackAge } from './where-model';

/**
 * change-page-why R1-DES-6: a rollback's age is ONE fact. The banner (rollbackOf), the place row and the Journey's Production all read
 * `rolledBackAge(href)` (data.ts' rolledBackSince), so "3h" cannot be "2h" one card down. Mock-only fixture (auto-rollback-fixtures),
 * served through the mock API exactly as the page reads it.
 */
let slug = '';
beforeAll(() => {
	install(true);
	resetDemoState();
	const l = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const gh = JSON.parse(respond('GET', '/api/github/changes?days=365').body!);
	installLiveSource({ rollouts: l.rollouts.items, environments: l.environments.items, rolloutDependencies: l.rolloutDependencies, kustomizations: [], kruiseRollouts: [], changes: gh.changes, changesState: 'ok', healthChecks: null, github: { configured: true, connected: true, login: 'danielreed' }, me: 'danielreed', now: new Date() } as unknown as FleetSource);
	/* the rolled-back cart-service commit the page links as /changes/github.com/exampleco/cart-service/<sha> */
	const c = (gh.changes as { repo: string; htmlUrl: string }[]).find((x) => x.repo === 'cart-service' && /a10483ee/.test(x.htmlUrl)) ?? (gh.changes as { repo: string; htmlUrl: string }[]).find((x) => x.repo === 'cart-service');
	slug = c ? 'github.com' + new URL(c.htmlUrl).pathname.replace('/commit/', '/') : '';
});
afterAll(() => { installLiveSource(null); install(false); resetDemoState(); });

describe('a rollback is aged from ONE source', () => {
	it('the banner, the place row and the journey read rolledBackAge(href)', () => {
		const c = findChange(slug, 'incident')!;
		expect(c, slug).toBeTruthy();
		const w = whereOf(c, 'incident');
		const rows = w.all.flatMap((a) => a.rows).filter((r) => r.state === 'rolledBack');
		expect(rows.length).toBeGreaterThan(0);
		for (const r of rows) {
			expect(r.age).toBeTruthy();
			expect(r.age).toBe(rolledBackAge(r.href));
			expect(rollbackOf(r.href ?? '').age).toBe(r.age);
			expect(r.mark).toBe('back');
		}
		const prod = journeyOf(c, 'incident')[3];
		if (prod.mark === 'back') expect(prod.time).toBe(rolledBackAge(rows.find((r) => r.tier === 'prod')?.href));
	});
});
