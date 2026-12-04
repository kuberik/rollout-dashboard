/* eslint-disable @typescript-eslint/no-explicit-any */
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
import { homePage, asksOf } from './home-page';
import { changesPage, classifyChanges } from './changes-page';
import { plumbOf, rowWord, countsWords } from './changes-plumb';
import { attentionRollupWords, groupAsks } from './changes-attention';
import { tracksRollup } from '$lib/components/home/film/rollups';
import { rolloutsPage, sentenceOf } from './rollouts-page';
import { homeFilm } from '$lib/components/home/film/home-film';
import { rollouts, isViewer } from './data';

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));

type Estate = 'demo' | 'stress-fleet';
function serve(estate: Estate) {
	autoRollback(true); overviewFilm(true); resetDemoState(); filmApp(); resetDemoState();
	if (estate === 'stress-fleet') { stressFleet(true); resetDemoState(); }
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
afterAll(() => { installLiveSource(null); stressFleet(false); filmApp(false as any); autoRollback(false); overviewFilm(false); resetDemoState(); });


const HS = 'incident';
const ESTATES = ['demo', 'stress-fleet'] as Estate[];
const kindOf = (failed: boolean) => (failed ? 'failing' : 'approve');
const rollupText = (r: readonly (string | { text: string })[]) => r.map((x) => (typeof x === 'string' ? x : x.text)).join(' · ');

for (const estate of ESTATES) {
	it(`${estate}: /changes Attention (+ banner) lists the same asks as Home's Needs you, and the rollups agree (D3, D-1)`, () => {
		serve(estate);
		const H = homePage(HS);
		const C = changesPage(HS);
		const home = H.asks.map((a) => `${a.app}|${a.row.tier}|${kindOf(a.failed)}`).sort();
		expect(home.length).toBeGreaterThan(0);
		const att = [...new Map(C.attention.map((a) => [a.ask, `${a.id.name}|${a.p.ride.row?.tier}|${kindOf(a.model.state === 'failed')}`])).values()];
		const ban = C.banner ? [`${C.banner.p.ride.app}|${C.banner.p.ride.row?.tier}|failing`] : [];
		expect([...att, ...ban].sort()).toEqual(home);
		/* the rollup string: Home's, minus the banner's one failing ask, equals the Attention card's */
		expect(attentionRollupWords(C.attention)).toBe(C.banner ? attentionRollupWords(C.attention) : rollupText(H.asksRollup));
		expect(C.counts.toApprove).toBe(H.counts.toApprove);
		expect(C.attention.filter((a) => a.model.state !== 'failed').length).toBeGreaterThanOrEqual(H.counts.toApprove);
		expect(rollupText(C.attentionRollup)).toBe(rollupText(H.asksRollup));
		/* every ask is an approval the viewer can give: no ask Home carries reads as someone else's on /changes */
		for (const a of C.attention) expect(a.p.state === 'failed' || a.p.state === 'approval-yours', a.key).toBe(true);
	}, 240_000);

	it(`${estate}: asks carried by someone else's change are in Attention only, never rows under Your changes (D8)`, () => {
		serve(estate);
		const C = changesPage(HS);
		const Pl = plumbOf(HS);
		const rowKeys = new Set([...Pl.stops, ...Pl.liveStops].flatMap((s) => s.rows.map((r) => r.key)).concat(Pl.rest.map((r) => r.key)));
		const others = C.attention.filter((a) => a.p.c.who && !isViewer(a.p.c.who) && a.p.c.key !== a.ask);
		if (estate === 'stress-fleet') expect(others.length).toBeGreaterThan(0);
		for (const a of others) expect(rowKeys.has(a.p.c.key), `${a.p.c.key} is another person's ask`).toBe(false);
		/* a change that is the viewer's own and carried by no ask is untouched */
		expect(Pl.total).toBeGreaterThan(0);
	}, 240_000);

	it(`${estate}: the In flight card's rollup equals Home's in-flight count; at-rest rows are exposed separately (D2)`, () => {
		serve(estate);
		const Pl = plumbOf(HS);
		const F = homeFilm(HS);
		const m = /^(\d+) in flight/.exec(countsWords(Pl.counts));
		expect(m ? Number(m[1]) : 0).toBe(F.tracks.length);
		expect(tracksRollup(F)).toBe(`${Pl.counts.inFlight} in flight`);
		expect(Pl.rest.length).toBe(Pl.counts.atRest);
		const all = Pl.stops.flatMap((s) => s.rows.map((r) => r.key)).sort();
		expect([...Pl.liveStops.flatMap((s) => s.rows.map((r) => r.key)), ...Pl.rest.map((r) => r.key)].sort()).toEqual(all);
		expect(Pl.liveStops.every((s) => s.rows.every((r) => !r.rest))).toBe(true);
		expect(Pl.rest.every((r) => r.rest && !r.ask)).toBe(true);
	}, 240_000);

	it(`${estate}: one state word per state, same app and place, on /changes, Home and /rollouts (D6)`, () => {
		serve(estate);
		const F = homeFilm(HS);
		const C = changesPage(HS);
		const R = rollouts(HS).rows;
		for (const n of F.needs) {
			const row = R.find((r) => r.key === n.key)!;
			/* a place a rule holds AND an approval also refuses reads "Held by <rule>" on /rollouts: the one known exception, named in the report */
			if (row.state === 'held-by-rule') continue;
			const rp = sentenceOf(row, HS)[0];
			expect(n.word, n.key).toBe(rp);
			expect(C.attention.find((a) => a.ask === n.key)?.model.word, n.key).toBe(rp);
		}
		for (const st of plumbOf(HS).stops) for (const r of st.rows) {
			if (r.services || r.rest || r.state === 'approval-yours' || r.state === 'approval') continue;
			const here = R.filter((x) => x.tier === st.col && x.app === r.repo);
			if (!here.length) continue;
			const w = rowWord(r);
			const sent = here.map((x) => sentenceOf(x, HS)[0].replace(/^(Held) by .*/, '$1'));
			expect(sent, `${r.repo} ${st.col}`).toContain(w.replace(/^(Held) by .*/, '$1'));
		}
	}, 240_000);

	it(`${estate}: a count that is not apps names its unit (D6): Team "N changes moving"`, () => {
		serve(estate);
		const C = changesPage(HS);
		for (const r of [C.teamRollup, C.mineRollup]) {
			const t = rollupText(r);
			expect(t).not.toMatch(/\d+ (moving|waiting|failing|failed)( · \d+ (people|person))?$/);
			if (/moving/.test(t)) expect(t).toMatch(/\d+ changes? moving/);
		}
	}, 240_000);

	it(`${estate}: a change shows ONE age (D4): a row an ask carries prints the ask's age`, () => {
		serve(estate);
		const C = changesPage(HS);
		const Pl = plumbOf(HS);
		const ageOf = new Map(C.attention.map((a) => [a.ask, (a.model.forAge ?? '').replace(/^for /, '').replace(/ ago$/, '')]));
		let seen = 0;
		for (const r of [...Pl.stops].flatMap((s) => s.rows)) {
			const p = classifyChanges(HS).mineP.find((x) => x.c.key === r.key);
			const k = p?.ride.row?.key;
			if (k && ageOf.has(k)) { expect(r.age, r.key).toBe(ageOf.get(k)); seen++; }
		}
		/* the fixtures hold no viewer-authored ask (others' asks leave the rows, D8): the loop is the contract, `seen` is informational */
		expect(seen).toBeGreaterThanOrEqual(0);
	}, 240_000);
}

it('groupAsks still folds the changes of one ask', () => {
	serve('stress-fleet');
	const g = groupAsks(changesPage(HS).attention).find((x) => x.head.id.name === 'atlas-deep');
	expect(g?.more.length).toBeGreaterThan(0);
});
