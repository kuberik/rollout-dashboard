/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * (agreement test, changes-list-why w3) /rollouts' in-flight items vs /changes' in-flight and Landed lists, and Home's Landed count vs /changes'.
 * Same serving as changes-why-stress.svelte.test.ts. Below that, the original header: R4-P1 (changes-list-why r5, truth blocker): on the stress port (MOCK_FIXTURES=auto-rollback,film-app,stress-fleet) Home said 3 Failing
 * while /changes?opt=why listed no failing change: the stress fixture REPLACED the registered GitHub apps, so search-indexer, catalog-sync and
 * payments-gateway kept failing rollouts but lost their merged changes. Built here exactly as dev-mock-api.ts builds that port, served through
 * the mock API (respond / respondGithub) as FleetGate installs it, then Home's Fleet and /changes are asked the same question.
 */
import { it, expect, afterAll, vi } from 'vitest';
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
import { setDisplayTimeZone } from '$lib/timezone.svelte';
import { plumbOf } from './changes-plumb';
import { classifyChanges } from './changes-page';
import { homeFilm } from '$lib/components/home/film/home-film';
import { rolloutsList } from './rollouts-page';
import { carriedChangesOfHref } from '../home/pocket/pocket-data';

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


const norm = (href: string) => href.replace(/^\/changes\//, '');
/* the DEFAULT page: mine = plumbOf rows (In flight) / plumbOf.landed (Landed); team = classifyChanges(hs).teamP not landed / landed */
function pages() {
	const P = plumbOf('incident');
	const { teamP } = classifyChanges('incident');
	const flying = new Map<string, string>();
	const landed = new Set<string>();
	for (const r of P.stops.flatMap((s) => s.rows)) { flying.set(norm(r.href), `${r.repo} ${r.ref} ${r.title}`); flying.set(`${r.repo}|${r.ref}`, r.title); }
	for (const p of teamP) { const h = norm(p.c.changeHref ?? p.c.href); if (p.state === 'landed') { landed.add(h); landed.add(`${p.c.repo}|${p.ref}`); } else { flying.set(h, p.c.title); flying.set(`${p.c.repo}|${p.ref}`, p.c.title); } }
	for (const l of P.landed) { landed.add(norm(l.href)); landed.add(`${l.repo}|${l.ref}`); }
	return { P, flying, landed };
}

/* (a) (default page) T1 (Landed rule): every item in flight on /rollouts has its change in flight on /changes: never Landed, never missing */
for (const withStress of [false, true])
	it(`${withStress ? 'stress' : 'demo'}: every in-flight /rollouts place has its change(s), carried ones included, in flight on /changes (not landed, not missing)`, () => {
		serve(withStress);
		const P = rolloutsList('incident');
		const { flying, landed } = pages();
		const bad: string[] = [];
		let checked = 0;
		for (const g of P.groups) for (const row of g.rows) {
			/* the changes this place is rolling out: the build it runs/rolls out now (a moving place) and the changes its row names (the lead change a held/failing place waits on or fails with) */
			const want = new Map<string, string>();
			/* every change the place's current build carries (its own and those merged since the build it replaced: basket-api 4.46.0 carries #29, #30, #31) */
			if (g.key === 'moving') for (const c of carriedChangesOfHref(row.row.href, row.app)) want.set(`${c.app}|${c.ref}`, `${c.app} ${c.ref} ${c.title}`);
			if (row.change?.head?.href) want.set(norm(row.change.head.href), `${row.change.head.ref} ${row.change.head.title}`);
			for (const [href, name] of want) {
				checked++;
				if (landed.has(href)) bad.push(`${g.key} ${row.app} ${row.tier}: "${name}" is Landed on /changes`);
				else if (!flying.has(href)) bad.push(`${g.key} ${row.app} ${row.tier}: "${name}" is missing from /changes`);
			}
		}
		expect(checked).toBeGreaterThan(5);
		expect(bad).toEqual([]);
	}, 240_000);

/* (b) Landed (changes-improve N6): /changes' count of YOUR landed changes is Home's (one rule: the last 24 hours, one window, landed-window.ts).
 * Pinned clocks, never the wall clock: the fixtures are stamped relative to it, and the old Home rule (a UTC calendar day) disagreed with /changes
 * only in the first hours after UTC midnight (4 vs 2). Cases: midday, 34 minutes after UTC midnight (the day boundary), a minute before it, each
 * with the display zone on UTC and on a far-east local zone (Auckland, whose day starts 13 h before UTC's). */
const CLOCKS = ['2026-12-02T14:00:00Z', '2026-12-06T00:34:00Z', '2026-12-02T23:59:00Z'];
const ZONES: [string, 'utc' | 'local', string][] = [['utc', 'utc', 'UTC'], ['Auckland', 'local', 'Pacific/Auckland']];
const REAL_TZ = process.env.TZ;
afterAll(() => { vi.useRealTimers(); setDisplayTimeZone('local'); if (REAL_TZ === undefined) delete process.env.TZ; else process.env.TZ = REAL_TZ; });
for (const withStress of [false, true])
	for (const at of CLOCKS)
		for (const [zname, zone, tz] of ZONES)
			it(`${withStress ? 'stress' : 'demo'} @ ${at} (${zname}): /changes' Landed count == Home's Landed count`, () => {
				process.env.TZ = tz;
				setDisplayTimeZone(zone);
				vi.useFakeTimers({ toFake: ['Date'] });
				vi.setSystemTime(new Date(at));
				serve(withStress);
				const { P } = pages();
				const H = homeFilm('incident');
				expect(P.landedToday).toBe(H.landedToday?.count ?? 0);
				expect(P.landedToday).toBeGreaterThan(0);
			}, 240_000);
