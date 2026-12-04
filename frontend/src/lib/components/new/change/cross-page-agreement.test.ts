import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { install as installRb } from '$lib/demo/auto-rollback-fixtures';
import { install as installFilm } from '$lib/demo/film-app-fixtures';
import { install as installStress } from '$lib/demo/change-stress-fixtures';
import { installLiveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { findChange, classified, spineOf } from './detail-model';
import { availableReleases } from '$lib/releases/registry.svelte';
import { findRolloutByPath } from '$lib/rollout-identity';
import { source } from '$lib/components/home/sketch/home-data';
import { whereOf, journeyOf } from './where-model';
import { stagesOf, resolveRelease } from '../stages/stages-model';
import { placeHolds, ago, candidateBuilds, buildArrival, waitClock, historyOfChange } from '../data';
import { placeAge } from '../app/app-model';

let gh: { changes: { repo: string; htmlUrl: string }[] };
beforeAll(() => {
	installRb(true); installFilm(true); installStress(true);
	resetDemoState();
	const l = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	gh = JSON.parse(respond('GET', '/api/github/changes?days=365').body!);
	installLiveSource({ rollouts: l.rollouts.items, environments: l.environments.items, rolloutDependencies: l.rolloutDependencies, kustomizations: [], kruiseRollouts: [], changes: gh.changes, changesState: 'ok', healthChecks: null, github: { configured: true, connected: true, login: 'danielreed' }, me: 'danielreed', now: new Date() } as unknown as FleetSource);
});
afterAll(() => { installLiveSource(null); installStress(false); installFilm(false); installRb(false); resetDemoState(); });

/* the mock numbers PRs across every registered app, so a number shifts when another fixture app is added: find each case by repo + title */
const CASES: Record<string, [string, string]> = { multi: ['platform-telemetry', 'Bump the shared platform-telemetry client to v3'], held: ['checkout-api', 'Fix tax calculation for EU regions'], held2: ['payout-api', 'Add a sign-off step for payouts over the daily limit'], failed: ['search-indexer', 'Boost in-stock items in results'], rolledback: ['cart-service', 'Fix stale totals after a coupon is removed'], landed: ['orders-api', 'Fix decimal rounding in order totals'], stress: ['fleet-sdk', 'Bump the shared fleet SDK to v5'] };
const slugOf = (k: string) => {
	const [repo, title] = CASES[k];
	const c = (gh.changes as { repo: string; htmlUrl: string; title?: string }[]).find((x) => x.htmlUrl.includes(`/exampleco/${repo}/`) && x.title === title)!;
	return c.htmlUrl.replace('https://github.com/exampleco/', '').replace('/commit/', '/');
};
const chg = (k: string) => findChange('github.com/exampleco/' + slugOf(k), 'incident')!;
const appRollup = (app: string) => stagesOf({ kind: 'app', app, release: resolveRelease(app, 'incident') }, 'incident').rollup.text;

/**
 * change-page-why r4 (truth): the change page and the page it points at say one thing. Each `it` derives BOTH sides from the shared models
 * (the app page's stagesOf / placeAge / placeHolds; the change page's whereOf / journeyOf), never a hard-coded string.
 */
describe('the change page agrees with the app page', () => {
	it('failed: the Where rollup counts places like the Builds card ("3 of 3 places · 1 failing")', () => {
		const c = chg('failed');
		const app = appRollup(c.apps[0]);
		const want = /^(\d+) of (\d+) places?/.exec(app)!;
		const got = /^(\d+) of (\d+) places?/.exec(whereOf(c, 'incident').rollup)!;
		expect([got[1], got[2]]).toEqual([want[1], want[2]]);
		const failing = (t: string) => t.split(' · ').filter((x) => /fail(ing|ed)$/.test(x));
		expect(failing(whereOf(c, 'incident').rollup)).toEqual(failing(app));
		expect(failing(app).length).toBe(1);
	});
	it('landed: a place on a newer / custom build is past the change, so the app row is the green dot; a not-reached tier stays hollow', () => {
		const c = chg('landed');
		const cl = classified(c, 'incident');
		expect([...cl.places, ...cl.unaffected].some((p) => p.kind === 'unaffected' && p.current && !p.containsChange)).toBe(true);
		const w = whereOf(c, 'incident');
		expect(w.all[0].state).toBe('rest');
		expect(w.all[0].mark).toBe('done');
		const m = chg('multi');
		const hollow = whereOf(m, 'incident').all.filter((a) => a.state === 'rest' && a.pills.some((p) => !p.reached && p.word !== 'Newer build'));
		expect(hollow.length).toBeGreaterThan(0);
		for (const a of hollow) expect(a.mark, a.app).toBe('notreached');
	});
	/* RULE (coordinator, 2026-12-04): the clock follows the SUBJECT of the surface. Place surfaces (Home, /rollouts, /apps place rows) share the
	   PLACE clock (`placeAge` / `waitClock(row, s)`, rule A6: how long this place has been stuck, the oldest still-held build's arrival). The change
	   page's subject is the change: it prints how long THIS change's build has been held there (`waitClock(row, s, build)`). When the change's build
	   is the oldest held build at the place, every surface prints the same age. */
	it('held: place surfaces share the place clock; the change page prints waitClock(row, s, build) (the clock follows the subject)', () => {
		let same = 0;
		for (const k of ['held', 'held2']) {
			const c = chg(k);
			const held = classified(c, 'incident').places.filter((p) => p.kind === 'waiting' && p.group === 'held');
			expect(held.length, k).toBeGreaterThan(0);
			const w = whereOf(c, 'incident');
			for (const p of held) {
				const mine = ago(waitClock(p.row!, 'incident', p.build));
				expect(ago(p.at), `${k} ${p.label}: change page = this build's wait`).toBe(mine);
				const pill = w.all.find((a) => a.app === p.app)!.pills.find((x) => x.tier === p.tier)!;
				if (pill.places === 1 && pill.age) expect(pill.age).toBe(mine);
				/* place surfaces: /apps placeAge is the place clock (A6) */
				expect(placeAge(p.row!, 'incident'), `${k} ${p.label}: /apps = place clock`).toBe(ago(waitClock(p.row!, 'incident')));
				const cands = candidateBuilds(p.row!);
				const arr = cands.map((b) => ({ b: b.build, at: buildArrival(p.row!, b, 'incident') })).filter((x) => x.at).sort((x, y) => Date.parse(x.at!) - Date.parse(y.at!));
				if (!arr.length || arr[0].b === p.build) { same++; expect(placeAge(p.row!, 'incident'), `${k} ${p.label}: oldest held build = the change's, one age`).toBe(mine); }
			}
		}
		void same;
	});
	it('held: checkout-api staging: the change page reads 4.45.0-45\'s own hold, /apps the place\'s (the older 4.44.0-44 hold)', () => {
		const c = chg('held');
		const p = classified(c, 'incident').places.find((x) => x.kind === 'waiting' && x.group === 'held' && x.app === 'checkout-api')!;
		const cands = candidateBuilds(p.row!);
		const mine = cands.find((b) => b.build === p.build)!;
		const earlier = cands.filter((b) => b.build !== p.build).map((b) => buildArrival(p.row!, b, 'incident')!);
		expect(earlier.length, 'an earlier build is held at the same place').toBeGreaterThan(0);
		const since = buildArrival(p.row!, mine, 'incident')!;
		for (const e of earlier) expect(Date.parse(e), 'the earlier build has been held longer').toBeLessThan(Date.parse(since));
		expect(ago(p.at)).toBe(ago(since));
		expect(placeAge(p.row!, 'incident')).toBe(ago(waitClock(p.row!, 'incident')));
		expect(Date.parse(waitClock(p.row!, 'incident')!)).toBeLessThanOrEqual(Date.parse(since));
	});
	it('held2: no first deploy yet, so First deploy carries the hold and Production stays pending', () => {
		const j = journeyOf(chg('held2'), 'incident');
		expect(j[2].mark).toBe('held');
		expect(j[2].time).toBeTruthy();
		expect(j[3].mark).toBe('pending');
		expect(j[3].time).toBeNull();
		expect(j[3].fact).toBeNull();
	});
	it('stress: every place the app page calls failed is a failing place on the change page', () => {
		const c = chg('stress');
		const cl = classified(c, 'incident');
		const w = whereOf(c, 'incident');
		let n = 0;
		for (const app of c.apps) {
			for (const h of placeHolds(app, 'incident')) {
				const p = [...cl.places, ...cl.unaffected].find((x) => x.href === h.href)!;
				expect(h.state === 'failed', `${app} ${h.place}`).toBe(p.kind === 'failed' || !!p.newerFails);
				if (h.state === 'failed') { n++; expect(w.all.find((a) => a.app === app)!.state, app).toBe('failed'); }
			}
		}
		expect(n).toBeGreaterThan(0);
	});
	it('journey ages: a failed, held or back Production has the age of its state; pending has none; Built has its release time only when a catalogue lists the build (never invented)', () => {
		for (const k of ['failed', 'held', 'stress', 'rolledback']) {
			const j = journeyOf(chg(k), 'incident');
			const prod = j[3];
			if (prod.mark === 'pending') { expect(prod.time, k).toBeNull(); continue; }
			expect(prod.time, k).toBeTruthy();
		}
		/* orders-api's rollouts carry no release catalogue and the spine has no release event: no instant exists, so none is drawn */
		const lj = journeyOf(chg('landed'), 'incident');
		expect(lj[1].mark).toBe('done');
		expect(lj[1].time).toBeNull();
		const fj = journeyOf(chg('failed'), 'incident');
		expect(fj[1].time).toBeTruthy();
	});
	it('journey facts: no Production STATE word where the banner names the state (Failing, Held, Rolled back); r5: only the partial pair may stand', () => {
		for (const k of ['failed', 'held2', 'stress', 'rolledback']) {
			const prod = journeyOf(chg(k), 'incident').find((m) => m.key === 'prod')!;
			if (prod.fact !== null) expect(prod.fact, k).toMatch(/^\d+ of \d+$/);
		}
	});
	/* r5 (R4B-1, binding): a prod pill's number is the prod regions that CARRY this change, the app page's own count of the tier
	   (prod places on a build of the change, a failing one included); never the failing count (failing is the mark). */
	it('stress: each prod pill counts the regions carrying the change, as /apps counts them (raven 2 of 3, lumen 3 of 3)', () => {
		const c = chg('stress');
		const w = whereOf(c, 'incident');
		const seen: Record<string, string> = {};
		for (const a of w.apps) {
			const pill = a.pills.find((p) => p.tier === 'prod')!;
			const st = stagesOf({ kind: 'app', app: a.app, release: resolveRelease(a.app, 'incident') }, 'incident');
			const prodPl = st.lanes.flatMap((l) => l.cells.flatMap((x) => x?.places ?? [])).filter((p) => p.tier === 'prod');
			const carrying = prodPl.filter((p) => p.state === 'deployed' || p.state === 'failed' || p.state === 'checking' || p.state === 'deploying').length;
			expect(pill.countText, a.app).toBe(`${carrying} of ${prodPl.length}`);
			seen[a.app.replace(/^fleet-sdk-/, '')] = pill.countText!;
		}
		expect(seen['raven-edge']).toBe('2 of 3');
		expect(seen['lumen-relay']).toBe('3 of 3');
	});
	/* r5 (R4A-4, binding): Production shows partial progress whenever some app runs the change in prod, with the first arrival's age */
	it("multi: Journey's Production says the Where rollup's partial pair (\"2 of 4\") with an age, not a bare not-reached step", () => {
		const c = chg('multi');
		const w = whereOf(c, 'incident');
		const prod = journeyOf(c, 'incident').find((s) => s.key === 'prod')!;
		expect(w.prodApps.n).toBeGreaterThan(0);
		expect(w.prodApps.n).toBeLessThan(w.prodApps.of);
		/* r5 M2: the pair is said once, by Journey; the Where rollup says how many apps */
		expect(w.rollup).toBe(`${w.total} apps`);
		expect(prod.fact?.split(' · ')[0]).toBe(`${w.prodApps.n} of ${w.prodApps.of}`);
		expect(prod.time).toBeTruthy();
		expect(prod.mark).not.toBe('done');
	});
	it('landed and held: a change every prod place runs (or none does) prints no partial pair', () => {
		for (const k of ['landed', 'held']) {
			const prod = journeyOf(chg(k), 'incident').find((s) => s.key === 'prod')!;
			expect(prod.fact ?? '', k).not.toMatch(/^\d+ of \d+/);
		}
	});
	/* r5 T2 (truth): "First deploy" is the change's EARLIEST deploy; a promotion reaches dev before prod, so a change that failed in prod
	   after passing dev and staging got its first deploy done (in dev), and only Production carries the failure */
	it('failed and rolledback: First deploy is the earliest deploy of the change (dev, done), never the prod failure', () => {
		for (const k of ['failed', 'rolledback']) {
			const c = chg(k);
			const hist = [...historyOfChange(c, 'incident')].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
			const first = journeyOf(c, 'incident').find((s) => s.key === 'first')!;
			expect(hist[0].place, k).toBe('dev');
			expect(first.fact, k).toBe('dev');
			expect(first.mark, k).toBe('done');
			expect(first.time, k).toBe(ago(hist[0].at));
			const prodDeploy = hist.find((h) => h.outcome === 'Failed')!;
			expect(Date.parse(hist[0].at), k).toBeLessThan(Date.parse(prodDeploy.at));
		}
	});
	/* r5 T1 (truth): the header names the change's author from ONE source, the change record (what /changes and GitHub's PR print), so it never
	   flips after the commit range loads; for every PR case it is the PR endpoint's own author */
	it("the header's person is the PR's author for every case (one source, available before any range loads)", () => {
		for (const k of ['multi', 'held', 'held2', 'failed', 'landed', 'stress']) {
			const c = chg(k);
			const m = /github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/.exec(c.prHref ?? '')!;
			expect(m, k).toBeTruthy();
			const pr = JSON.parse(respond('GET', `/api/github/pulls/${m[1]}/${m[2]}/${m[3]}`).body ?? '{}');
			expect(c.author, k).toBe(pr.author);
		}
	});
});
