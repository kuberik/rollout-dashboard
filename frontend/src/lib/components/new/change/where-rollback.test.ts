import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { install } from '$lib/demo/auto-rollback-fixtures';
import { install as installFilm } from '$lib/demo/film-app-fixtures';
import { installLiveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { findChange, classified } from './detail-model';
import { whereOf, journeyOf, rollbackOf, rolledBackAge } from './where-model';

/**
 * change-page-why R1-DES-6: a rollback's age is ONE fact. The banner (rollbackOf), the place row and the Journey's Production all read
 * `rolledBackAge(href)` (data.ts' rolledBackSince), so "3h" cannot be "2h" one card down. Mock-only fixture (auto-rollback-fixtures),
 * served through the mock API exactly as the page reads it.
 */
let slug = '';
let ordersSlug = '';
beforeAll(() => {
	install(true);
	installFilm(true);
	resetDemoState();
	const l = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const gh = JSON.parse(respond('GET', '/api/github/changes?days=365').body!);
	installLiveSource({ rollouts: l.rollouts.items, environments: l.environments.items, rolloutDependencies: l.rolloutDependencies, kustomizations: [], kruiseRollouts: [], changes: gh.changes, changesState: 'ok', healthChecks: null, github: { configured: true, connected: true, login: 'danielreed' }, me: 'danielreed', now: new Date() } as unknown as FleetSource);
	/* the rolled-back cart-service commit the page links as /changes/github.com/exampleco/cart-service/<sha> */
	const c = (gh.changes as { repo: string; htmlUrl: string }[]).find((x) => x.repo === 'cart-service' && /a10483ee/.test(x.htmlUrl)) ?? (gh.changes as { repo: string; htmlUrl: string }[]).find((x) => x.repo === 'cart-service');
	const o = (gh.changes as { repo: string; htmlUrl: string; title?: string }[]).find((x) => x.repo === 'orders-api' && /decimal rounding/i.test((x as { title?: string }).title ?? ''));
	ordersSlug = o ? 'github.com' + new URL(o.htmlUrl).pathname : '';
	slug = c ? 'github.com' + new URL(c.htmlUrl).pathname.replace('/commit/', '/') : '';
});
afterAll(() => { installLiveSource(null); installFilm(false); install(false); resetDemoState(); });

describe('a rollback is aged from ONE source', () => {
	it('the banner, the place row and the journey read rolledBackAge(href)', () => {
		const c = findChange(slug, 'incident')!;
		expect(c, slug).toBeTruthy();
		const w = whereOf(c, 'incident');
		expect(w.rolledBack.length).toBeGreaterThan(0);
		for (const r of w.rolledBack) {
			const pill = w.all.find((a) => a.app === r.app)!.pills.find((p) => p.tier === r.tier)!;
			expect(pill.age).toBeTruthy();
			expect(pill.age).toBe(rolledBackAge(r.href));
			expect(rollbackOf(r.href ?? '').age).toBe(pill.age);
			expect(pill.marks.some((m) => m.mark === 'back')).toBe(true);
			expect(pill.word).toBe('Rolled back');
		}
		const prod = journeyOf(c, 'incident')[3];
		if (prod.mark === 'back') expect(prod.time).toBe(rolledBackAge(w.rolledBack.find((r) => r.tier === 'prod')?.href));
	});
});

describe('a build off the release line does not carry the change (the app page calls it a Custom build)', () => {
	it('orders-api "Fix decimal rounding": dev runs e936e6f (Custom, #106), so the change is in 2 of 3 places and dev reads "Newer build"', () => {
		const c = findChange(ordersSlug, 'incident')!;
		expect(c, ordersSlug).toBeTruthy();
		const classifiedPlaces = classified(c, 'incident');
		const dev = [...classifiedPlaces.places, ...classifiedPlaces.unaffected].find((p) => p.tier === 'dev')!;
		expect(dev.containsChange).toBe(false);
		const w = whereOf(c, 'incident');
		expect(w.rollup).toBe('2 of 3 places');
		const pill = w.all[0].pills.find((p) => p.tier === 'dev')!;
		expect(pill.reached).toBe(false);
		expect(pill.word).toBe('Newer build');
		expect(pill.marks.map((m) => m.mark)).toEqual(['notreached']);
		/* the Journey agrees: the first deploy is the staging deploy, not dev's e936e6f */
		expect(journeyOf(c, 'incident')[2].fact).toBe('staging');
		/* every place that carries the change runs one build: the header prints it once */
		expect(w.sharedBuild).toBe('7c14e2a');
	});
});
