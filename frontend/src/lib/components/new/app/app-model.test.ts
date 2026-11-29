import { describe, it, expect } from 'vitest';
import { placeHolds, gatesOf, apps, tabPill, newestBuild } from '../data';
import { buildsOf, holdSentences, deployTargets, holdRows, nextOf, pillOf, currencyOf, restCurrency, ledgerOf, foldLedger, tabLag, placeNote, stopWord, stopShort, weekSummary, placeWord, pinnedPlaces, placeWait, isPromotion, placesInPillState, ledgerWait, summaryEmpty } from './app-model';

describe('app-model on the demo apps', () => {
	const P = placeHolds('invoice-api', 'incident');
	it('says the hold per place, never one reason for all', () => {
		expect(holdSentences(P)).toEqual(['held by health checks in eu-west', 'waiting for approval in us-east, us-west']);
	});
	it('offers ONE deploy per place: eu-west gets the newest build already healthy in staging, gated and moving places none', () => {
		const t = deployTargets(P);
		expect([...t.entries()].map(([b, ps]) => [b, ps.map((p) => p.place)])).toEqual([['a11c808', ['eu-west']]]);
	});
	it('lists every newer build once and says where it already runs', () => {
		const b = buildsOf(P);
		expect(b.length).toBe(7);
		expect(b.find((x) => x.build === 'a11c404')?.runsIn).toEqual(['us-east', 'us-west']);
		expect(b.find((x) => x.build === 'a11c909')?.moving).toBe(true);
	});
	it('holding rows: the approval gate with its places and held builds, then the health hold', () => {
		const r = holdRows(gatesOf('invoice-api', 'incident'), P);
		expect(r.map((x) => x.kind)).toEqual(['approval', 'health']);
		expect(r[0].places).toEqual(['us-east', 'us-west']);
		expect(r[0].held.length).toBe(5);
	});
	it('the same gate listed twice (one name in two namespaces) still gets distinct row keys', () => {
		const g = gatesOf('invoice-api', 'incident');
		const keys = holdRows([...g, ...g], P).map((x) => x.key);
		expect(new Set(keys).size).toBe(keys.length);
		expect(keys.length).toBeGreaterThan(g.length);
	});
	it('the health hold of a recovered place says what still blocks: the failed rollout needs a retry or a new build', () => {
		const health = (recoveredAt: (h: string) => boolean) => holdRows(gatesOf('invoice-api', 'incident'), P, null, '', new Set(), null, recoveredAt).find((x) => x.kind === 'health')!;
		const rec = health(() => true);
		expect(rec.recovered).toBe(true);
		expect(rec.sentence).toBe('The check passes again; a retry or a new build releases it');
		const live = health(() => false);
		expect(live.recovered).toBeUndefined();
		expect(live.sentence).toBe('Releases when the check starts passing');
	});
	it('next arrival and why', () => {
		const eu = P.find((p) => p.place === 'eu-west')!;
		expect(nextOf(P, eu.href)).toBe('7 builds behind');
		const test = P.find((p) => p.place === 'test')!;
		expect(nextOf(P, test.href)).toBe('next a11c909 · after dev');
	});
});

describe('apps-12 AT1: one pill rule for the tile and the app page', () => {
	for (const st of ['incident', 'calm', 'quiet'] as const) {
		it(`${st}: the tile's pill (placeList) is the page's pill (placeHolds) for every app`, () => {
			for (const a of apps(st as never).items) {
				const tile = pillOf(a.placeList, st);
				const page = pillOf(placeHolds(a.app, st as never), st);
				expect(`${a.app} ${tile?.word} ${tile?.role}`).toBe(`${a.app} ${page?.word} ${page?.role}`);
			}
		});
	}
	it('the headline is the production place that most needs reading; a dev place moving does not change it', () => {
		const p = pillOf(placeHolds('invoice-api', 'incident'), 'incident')!;
		expect(p.place.label).toBe('eu-west');
		expect(p.word).toBe('FAILING');
	});
	it('apps-13 AL4: the pill is the tab\'s own word AND colour for the headline place (no invented neutral)', () => {
		for (const sc of ['incident', 'calm', 'quiet'] as const) for (const a of apps(sc).items) {
			const places = placeHolds(a.app, sc); const p = pillOf(places, sc);
			if (!p) continue;
			if (p.word === tabPill({ href: p.place.href }).word) expect(p.role).toBe(tabPill({ href: p.place.href }).role);
		}
	});
	it('apps-13 AL3: currency of every place is against the APP\'s own newest build, as its tab says it, in all three states', () => {
		for (const sc of ['incident', 'calm', 'quiet'] as const) for (const a of apps(sc).items) for (const pl of placeHolds(a.app, sc)) {
			const nb = newestBuild({ app: a.app, href: pl.href, state: 'healthy', word: '' } as never);
			const c = currencyOf(pl.href, a.app);
			expect(c.behind).toBe(nb?.count ?? 0);
			expect(c.word).toBe(nb ? `${nb.count} build${nb.count === 1 ? '' : 's'} behind` : 'Up to date');
			expect(c.word).not.toMatch(/live/i);
		}
	});
});


describe('r34 builds-lag: the Sounding ledger (lag = distance in the release catalogue\'s order, the ONE order of the app\'s builds)', () => {
	const ALL = (['incident', 'calm', 'quiet'] as const).flatMap((sc) => apps(sc).items.map((a) => ({ sc, app: a.app, P: placeHolds(a.app, sc) })));
	it('every place of every app, in all three states, stands exactly once, on the stop of the build it runs', () => {
		for (const { sc, app, P } of ALL) {
			const L = ledgerOf(P);
			const seen = L.flatMap((s) => s.places.map((p) => p.href));
			expect(seen.sort(), `${sc} ${app}`).toEqual(P.map((p) => p.href).sort());
			expect(new Set(L.map((s) => s.build)).size, `${sc} ${app}: a build twice`).toBe(L.length);
		}
	});
	it('the stop index is the place\'s distance in the catalogue; a place whose tab offers fewer builds is flagged by placeNote (never "Up to date" under a build that is behind)', () => {
		const flagged: string[] = [];
		for (const { sc, app, P } of ALL) for (const s of ledgerOf(P)) for (const p of s.places) {
			if (s.custom) { expect(stopWord(s)).toBe('Custom build'); continue; }
			const note = placeNote(s, p);
			if (note) { flagged.push(`${sc} ${app} ${p.place}`); expect(note).toMatch(/to deploy|Nothing to deploy/); expect(note).not.toMatch(/up to date/i); }
			else expect(s.index, `${sc} ${app} ${p.place}`).toBe(tabLag(p));
		}
		expect([...new Set(flagged.map((f) => f.replace(/^\w+ /, "")))].sort()).toEqual(["checkout-api af-south-1", "orders-api production"]);
	});
	it('invoice-api: every place against its tab, incident', () => {
		const L = ledgerOf(placeHolds('invoice-api', 'incident'));
		const at = (b: string) => L.find((s) => s.build === b)!;
		expect(L.map((s) => [s.build, s.index])).toEqual([['a11c909', 0], ['a11c808', 1], ['a11c707', 2], ['a11c606', 3], ['a11c505', 4], ['a11c404', 5], ['a11c303', 6], ['a11c202', 7]]);
		expect(at('a11c909').places.map((p) => p.place)).toEqual(['dev']);
		expect(at('a11c808').places.map((p) => p.place).sort()).toEqual(['staging', 'test']);
		expect(at('a11c404').places.map((p) => p.place).sort()).toEqual(['us-east', 'us-west']);
		expect(at('a11c202').places.map((p) => p.place)).toEqual(['eu-west']);
		expect(stopWord(at('a11c808'))).toBe('1 build behind');
		expect(stopWord(at('a11c202'))).toBe('7 builds behind');
		expect(at('a11c909').title).toBe('Add idempotency key to invoice creation');
		expect(at('a11c909').age).toBeTruthy();
		expect(at('a11c909').ageLabel).toBe(`built ${at('a11c909').age} ago`);
	});
	it('payments-core: eu-central runs a build outside the app\'s sequence = "Custom build", last, never counted', () => {
		const L = ledgerOf(placeHolds('payments-core', 'incident'));
		const c = L.filter((s) => s.custom);
		expect(c.map((s) => s.build)).toEqual(['d0ff17e']);
		expect(L[L.length - 1].custom).toBe(true);
		expect(c[0].index).toBeNull();
		expect(L.filter((s) => !s.custom).map((s) => s.index)).toEqual([0, 1, 2, 3].slice(0, L.length - 1));
	});
	it('checkout-api: af-south-1 is 5 builds behind (4.41.0-41 failed there and was rolled back, and still counts: the catalogue\'s distance) and says the tab\'s cause, "Held by the pin"', () => {
		const P = placeHolds('checkout-api', 'incident');
		const item = apps('incident').items.find((a) => a.app === 'checkout-api')!;
		const pins = pinnedPlaces(item.holds);
		const af = P.find((p) => p.label === 'af-south-1')!;
		expect(pins.has(af.place)).toBe(true);
		expect(placeWord(af, pins.has(af.place))).toBe('Held by the pin');
		expect(ledgerOf(P).find((s) => s.places.includes(af))!.index).toBe(5);
		expect(P.filter((p) => pins.has(p.place)).length).toBe(1);
	});
	it('runs of 4 or more unused builds fold into one row (never the first or last stop); expanding shows them', () => {
		const L = ledgerOf(placeHolds('checkout-edge', 'incident'));
		const f = foldLedger(L);
		expect(f.filter((i) => i.kind === 'fold').length).toBeGreaterThan(0);
		expect(f.filter((i) => i.kind === 'fold').every((i) => i.kind === 'fold' && i.stops.length >= 4 && i.stops.every((s) => !s.places.length))).toBe(true);
		expect(f[0].kind).toBe('stop');
		expect(f[f.length - 1].kind).toBe('stop');
		const key = (f.find((i) => i.kind === 'fold') as { key: string }).key;
		expect(foldLedger(L, new Set([key])).filter((i) => i.kind === 'stop').length).toBeGreaterThan(f.filter((i) => i.kind === 'stop').length);
		expect(ledgerOf(placeHolds('invoice-api', 'incident')).length).toBe(foldLedger(ledgerOf(placeHolds('invoice-api', 'incident'))).length);
	});
});

describe('r2 apps: ledger lag track and the Summary figures', () => {
	it('the 64px lag track prints Newest / "N behind" / Custom; the full words stay in stopWord', () => {
		expect(stopShort({ index: 0, custom: false })).toBe('Newest');
		expect(stopShort({ index: 5, custom: false })).toBe('5 behind');
		expect(stopShort({ index: 0, custom: true })).toBe('Custom');
		expect(stopWord({ index: 5, custom: false })).toMatch(/5 builds behind/);
	});
	it('weekSummary folds deploys, failures, rollbacks, the median to healthy and the days holding data', () => {
		const now = Date.parse('2026-11-02T12:00:00Z');
		const at = (h: number) => new Date(now - h * 3_600_000).toISOString();
		const s = weekSummary([
			{ history: [{ timestamp: at(1), bakeStatus: 'Failed' }, { timestamp: at(30), bakeStatus: 'Succeeded', bakeEndTime: at(29.9) }, { timestamp: at(24 * 9), bakeStatus: 'Succeeded', bakeEndTime: at(24 * 9 - 1) }], rolledBack: [true, false, false] },
		], 7, now);
		expect(s).toMatchObject({ deploys: 2, failed: 1, rolledBack: 1, openFailure: true, daysWithData: 2 });
		expect(s.medianHealthyMs).toBe(6 * 60_000);
		expect(s.lastFailureMs).toBe(now - 3_600_000);
		expect(weekSummary([], 7, now)).toMatchObject({ deploys: 0, daysWithData: 0, medianHealthyMs: null, lastFailureMs: null, openFailure: false });
	});
});

/* QA #23: a build a place runs that is a known release but no longer in the newer-builds spine was SUPERSEDED, not "Custom". Only a build
   nothing else knows (no title, no timestamp, never listed) is custom. */
describe('QA #23: superseded vs custom', () => {
	const hb = (build: string, created: string) => ({ build, title: `t ${build}`, author: null, created, here: true });
	const place = (name: string, deployed: string, held: ReturnType<typeof hb>[]) => ({ wave: null, env: name, label: name, place: name, tier: name === 'prod' ? 'prod' : 'staging', state: 'healthy', href: `/x/${name}`, deployedBuild: deployed, holdReason: null, gate: null, heldBuilds: held, runs: null }) as never;
	it('a build outside every release stream is Custom', () => {
		const newer = [hb('c3', '2026-01-03T00:00:00Z'), hb('c2', '2026-01-02T00:00:00Z'), hb('c1', '2026-01-01T00:00:00Z')];
		const stops = ledgerOf([place('prod', 'c0', newer), place('dev', 'c1', []), place('stale', 'cX', [hb('c1', '2026-01-01T00:00:00Z')])] as never);
		const x = stops.find((s) => s.build === 'cX')!;
		expect(x.custom).toBe(true); /* nothing knows cX: custom */
		expect(stops.filter((s) => s.custom).map((s) => s.build)).toEqual(['cX']);
	});
});

/* landing v5 (2026-11-10): the ledger listed the places of one stop alphabetically, so the waiting prod region came last of five. Within a
   stop the order is the product's one severity order (state-words SEVERITY); places of one rank keep their order. */
describe('ledger: places keep a fixed topology order (owner 2026-11-12, supersedes the severity order)', () => {
	const hb = (build: string) => ({ build, title: null, author: null, created: '2026-01-02T00:00:00Z', here: true });
	const mk = (name: string, state: string, extra: Record<string, unknown> = {}) => ({ wave: null, env: name, label: name, place: name, tier: 'prod', state, href: `/x/${name}`, deployedBuild: 'b0', holdReason: null, gate: null, heldBuilds: [hb('b1')], runs: null, ...extra }) as never;
	it('same tier and wave: site name order, whatever the states', () => {
		const places = [mk('a-rest', 'healthy', { heldBuilds: [] }), mk('b-deploying', 'deploying'), mk('c-checking', 'checking'), mk('d-held', 'held-by-rule'), mk('e-approval', 'awaiting-approval'), mk('f-failed', 'failed'), mk('g-approval', 'awaiting-approval')];
		const stop = ledgerOf(places).find((s) => s.build === 'b0')!;
		expect(stop.places.map((p) => p.place)).toEqual(['a-rest', 'b-deploying', 'c-checking', 'd-held', 'e-approval', 'f-failed', 'g-approval']);
	});
	it('a place that starts deploying or is held by a gate does not move', () => {
		const places = [mk('a-rest', 'healthy', { heldBuilds: [] }), mk('b-waits', 'healthy', { holdReason: 'rule', gate: { name: 'Promotion from staging', sentence: '', label: { kind: 'promotion', source: 'staging' } } }), mk('c-deploying', 'deploying')];
		const stop = ledgerOf(places).find((s) => s.build === 'b0')!;
		expect(stop.places.map((p) => p.place)).toEqual(['a-rest', 'b-waits', 'c-deploying']);
	});
});

/* landing v5 (2026-11-10): "Healthy · follows ap-southeast-2" on a place holding a newer build. It waits: say on whom and for which build. */
describe('placeWait: a healthy place its rollout order has not reached', () => {
	const hb = (build: string) => ({ build, title: null, author: null, created: '2026-01-02T00:00:00Z', here: true });
	const mk = (site: string, wave: number, leader: boolean, over: Record<string, unknown> = {}, tier = 'prod') => ({ wave: { site, wave, leader, follows: leader ? null : 'ap-southeast-2', multi: true }, env: site, label: site, place: site, tier, state: 'healthy', href: `/x/${site}`, deployedBuild: 'b0', holdReason: 'rule', gate: { name: 'Promotion from staging', sentence: '', label: { kind: 'promotion', source: 'staging' } }, heldBuilds: [hb('4.46.0-46')], runs: null, ...over }) as never;
	const us1 = () => mk('us-east-1', 1, true, { holdReason: 'approval', state: 'awaiting-approval' });
	const places = () => [us1(), mk('ap-southeast-2', 2, true), mk('eu-central-1', 2, false), mk('us-east-2', 2, false)];
	it('a follower waits for its leader to deploy the newer build', () => {
		const ps = places();
		expect(placeWait(ps[2], ps)).toEqual({ on: 'ap-southeast-2', fact: 'to deploy 4.46.0-46' });
	});
	it('a wave-2 leader waits for the wave before it', () => {
		const ps = places();
		expect(placeWait(ps[1], ps)).toEqual({ on: 'us-east-1', fact: 'to deploy 4.46.0-46' });
	});
	it('says finish checking / finish deploying once that site has started the build', () => {
		const ps = places();
		ps[0] = us1(); (ps[0] as { state: string }).state = 'checking';
		expect(placeWait(ps[1], ps)?.fact).toBe('to finish checking 4.46.0-46');
		(ps[0] as { state: string }).state = 'deploying';
		expect(placeWait(ps[1], ps)?.fact).toBe('to finish deploying 4.46.0-46');
	});
	it('a wave-1 leader waits for the tier before it', () => {
		const ps = [mk('stg', 1, true, { holdReason: null, heldBuilds: [] }, 'staging'), mk('us-east-1', 1, true)];
		expect(placeWait(ps[1], ps)).toEqual({ on: 'staging', fact: 'to deploy 4.46.0-46' });
	});
	it('a user gate NAMED like a promotion is no promotion (the kind is structural, never read from the name)', () => {
		expect(isPromotion({ gate: { name: 'Promotion freeze', sentence: '', label: { kind: 'named', text: 'Promotion freeze' } } } as never)).toBe(false);
		expect(isPromotion({ gate: { name: 'x', sentence: '', label: { kind: 'promotion', source: null } } } as never)).toBe(true);
	});
	it('nothing for a place nothing newer waits for, a place an approval or a real rule holds, a failing place, or a place with no wave facts', () => {
		const ps = places();
		expect(placeWait(mk('a', 2, false, { heldBuilds: [] }), ps)).toBeNull();
		expect(placeWait(ps[0], ps)).toBeNull();
		expect(placeWait(mk('a', 2, false, { gate: { name: 'Business hours', sentence: '', label: { kind: 'named', text: 'Business hours' } } }), ps)).toBeNull();
		expect(placeWait(mk('a', 2, false, { state: 'failed', holdReason: 'failed' }), ps)).toBeNull();
		expect(placeWait(mk('a', 2, false, { wave: null }), ps)).toBeNull();
	});
});

/* batch4 #3: the wave hold, with its cause: wave 1 caught the build (us-east-1 failed the bake) and the wave-2 places are held by it. */
import { waveHold } from './app-model';
describe('waveHold: why a healthy place its wave has not reached is held', () => {
	const hb = (build: string) => ({ build, title: null, author: null, created: '2026-01-02T00:00:00Z', here: true });
	const mk = (site: string, wave: number, leader: boolean, over: Record<string, unknown> = {}) => ({ wave: { site, wave, leader, follows: leader ? null : 'ap-southeast-2', multi: true }, env: site, label: site, place: site, tier: 'prod', state: 'healthy', href: `/rollouts/prod/${site}/checkout-api`, deployedBuild: '4.45.0-45', holdReason: 'rule', gate: { name: 'Promotion from staging', sentence: '', label: { kind: 'promotion', source: 'staging' } }, heldBuilds: [hb('4.46.0-46')], runs: '4.45.0-45', ...over }) as never;
	const places = () => [mk('us-east-1', 1, true, { state: 'rolled-back', holdReason: null, heldBuilds: [] }), mk('ap-southeast-2', 2, true), mk('eu-central-1', 2, false)];
	it('names the wave-1 site that failed the held build', () => {
		const ps = places();
		expect(waveHold(ps[1], ps, (q, b) => q.label === 'us-east-1' && b === '4.46.0-46')).toEqual({ on: 'us-east-1', failed: 'us-east-1' });
	});
	it('without a failure it is a plain wait on the earlier wave', () => {
		const ps = places();
		expect(waveHold(ps[1], ps, () => false)).toEqual({ on: 'us-east-1', failed: null });
	});
	it('null for a place that is not waiting', () => {
		const ps = places();
		expect(waveHold(ps[0], ps, () => true)).toBeNull();
	});
});

describe('restCurrency: the rest line of an app tile', () => {
	const mixed = [
		{ href: 'a', currency: 'newest' },
		{ href: 'b', currency: 'none' }
	];
	it('is "Up to date" when every place with releases is on the newest build, no-release places ignored', () => {
		expect(restCurrency(mixed, null, 'x')).toBe('Up to date');
		expect(restCurrency(mixed, 'a', 'x')).toBe('Up to date');
	});
	it('is empty when no place has releases', () => {
		expect(restCurrency([{ href: 'b', currency: 'none' }], 'b', 'x')).toBe('');
	});
});

describe('batch4: placeNote names the gap in the place\'s own words', () => {
	const stop = { index: 5, custom: false };
	const place = (n: number, failed?: string[]) => ({ heldBuilds: new Array(n).fill({}), failedHere: failed }) as never;
	it('the missing builds failed here: "4 to deploy · 4.41.0-41 failed here"', () => {
		expect(placeNote(stop, place(4, ['4.41.0-41']))).toBe('4 to deploy · 4.41.0-41 failed here');
		expect(placeNote(stop, place(3, ['a', 'b']))).toBe('3 to deploy · 2 builds failed here');
		expect(placeNote(stop, place(0, ['a']))).toBe('Nothing to deploy · a failed here');
	});
	it('otherwise "N to deploy here"; never the old "newer on its tab"', () => {
		expect(placeNote(stop, place(4))).toBe('4 to deploy here');
		expect(placeNote(stop, place(4, []))).toBe('4 to deploy here');
	});
	it('agreeing counts and custom builds say nothing', () => {
		expect(placeNote(stop, place(5))).toBeNull();
		expect(placeNote({ index: null, custom: true }, place(2))).toBeNull();
	});
	it('checkout-api af-south-1 (incident) names the build that failed there', () => {
		const P = placeHolds('checkout-api', 'incident');
		const af = P.find((p) => p.label === 'af-south-1')!;
		const note = placeNote(ledgerOf(P).find((s) => s.places.includes(af))!, af);
		expect(note).toBe('4 to deploy · 4.41.0-41 failed here');
	});
});

import { byTopology } from './app-model';
describe('byTopology (fixed place order under a build)', () => {
	const mk = (label: string, tier: string, wave: number | null, leader = false, state = 'healthy') =>
		({ label, tier, state, wave: wave === null ? null : { site: label, wave, leader, follows: null, multi: true } }) as never;
	it('orders tier, then wave, leader first, then site name, whatever the state', () => {
		const a = [mk('us-west', 'prod', 2, false, 'failed'), mk('eu', 'prod', 1, false), mk('ap', 'prod', 1, true, 'deploying'), mk('stg', 'staging', null), mk('dev', 'dev', null)];
		const names = (xs: { label: string }[]) => xs.map((x) => x.label);
		expect(names(byTopology(a))).toEqual(['dev', 'stg', 'ap', 'eu', 'us-west']);
		const flipped = a.map((p) => ({ ...(p as object), state: (p as { label: string }).label === 'eu' ? 'failed' : 'healthy' }));
		expect(names(byTopology(flipped as never))).toEqual(['dev', 'stg', 'ap', 'eu', 'us-west']);
	});
});

import { readFileSync } from 'node:fs';
describe('no auto-opened step pane on the App page', () => {
	it('AppDetail opens a pane only on the reader click', () => {
		const src = readFileSync(new URL('./AppDetail.svelte', import.meta.url), 'utf8');
		expect(src).toMatch(/const leadKey: string \| null = null;/);
		expect(src).not.toMatch(/leadOpenKey/);
	});
});

describe('the header pill word FAILING', () => {
	const ps = [{ deployedBuild: 'b1', state: 'failed' }, { deployedBuild: 'b1', state: 'deploying' }, { deployedBuild: 'b2', state: 'failed' }] as never;
	it('lists the failed places that run the build, for FAILING as for FAILED', () => {
		expect(placesInPillState(ps, 'b1', 'FAILING')).toHaveLength(1);
		expect(placesInPillState(ps, 'b1', 'FAILED')).toHaveLength(1);
	});
});

/* overview-film (builds lane): the film's opener. 4.46.0 is built, no place runs it and nothing upstream is working on it: nobody waits yet. */
describe('ledgerWait: the Builds ledger says a wait only once the build is on its way', () => {
	const hb = (build: string) => ({ build, title: null, author: null, created: '2026-01-02T00:00:00Z', here: true });
	const mk = (site: string, wave: number, leader: boolean, over: Record<string, unknown> = {}, tier = 'prod') => ({ wave: { site, wave, leader, follows: leader ? null : 'ap-southeast-2', multi: true }, env: site, label: site, place: site, tier, state: 'healthy', href: `/x/${site}`, deployedBuild: '4.45.0-45', holdReason: 'rule', gate: { name: 'Promotion from staging', sentence: '', label: { kind: 'promotion', source: 'staging' } }, heldBuilds: [hb('4.46.0-46')], runs: null, ...over }) as never;
	const calm = () => [mk('us-east-1', 1, true), mk('ap-southeast-2', 2, true), mk('eu-central-1', 2, false)];
	it('every place at rest and the newer build runs nowhere: no wait', () => {
		const ps = calm();
		expect(placeWait(ps[1], ps)).not.toBeNull();
		expect(ledgerWait(ps[1], ps, new Set(['4.45.0-45']))).toBeNull();
		expect(ledgerWait(ps[2], ps, new Set(['4.45.0-45']))).toBeNull();
	});
	it('once the build runs somewhere, the wait is placeWait\'s', () => {
		const ps = calm();
		expect(ledgerWait(ps[1], ps, new Set(['4.45.0-45', '4.46.0-46']))).toEqual(placeWait(ps[1], ps));
	});
	it('an approval, a check or a failure upstream keeps the wait', () => {
		for (const over of [{ holdReason: 'approval', state: 'awaiting-approval' }, { state: 'checking', holdReason: null }, { state: 'failed', holdReason: 'failed' }]) {
			const ps = calm(); ps[0] = mk('us-east-1', 1, true, over);
			expect(ledgerWait(ps[1], ps, new Set(['4.45.0-45']))).toEqual(placeWait(ps[1], ps));
		}
	});
});

describe('summaryEmpty: the rail Summary card renders only when it has something to say', () => {
	const base = { failed: 0, rolledBack: 0, medianHealthyMs: null, lastFailureMs: null, daysWithData: 3 };
	it('nothing failed, nothing rolled back, no median: empty', () => expect(summaryEmpty(base)).toBe(true));
	it('a failure, a rollback, a last failure or a median (full card) is something', () => {
		expect(summaryEmpty({ ...base, failed: 1 })).toBe(false);
		expect(summaryEmpty({ ...base, rolledBack: 1 })).toBe(false);
		expect(summaryEmpty({ ...base, lastFailureMs: 1 })).toBe(false);
		expect(summaryEmpty({ ...base, medianHealthyMs: 60_000 })).toBe(false);
	});
	it('the compact card prints no median, so a median alone keeps it empty there', () => expect(summaryEmpty({ ...base, medianHealthyMs: 60_000, daysWithData: 1 })).toBe(true));
});
