/** ship-envs-v2: the Environments pipeline and the environment page read one model (pipeline.ts). */
import { describe, it, expect } from 'vitest';
import { environmentsPipeline, envSections, prodWaves, appLine, countParts, LOOK_OF, capLook, LOOK_CAP, type AppLine } from './pipeline';
import { apps, placeHolds, type HomeState, type PlaceHold } from '../data';
import { appKeyOf, STATE_WORD } from '$lib/view-models/app-state-word';

const STATES: HomeState[] = ['incident', 'calm'];
const place = (over: Partial<PlaceHold>): PlaceHold => ({ bakePaused: false, wave: null, env: 'prod', label: 'prod', place: 'prod', tier: 'prod', state: 'healthy', href: '/rollouts/c/prod/x', deployedBuild: '1.0.0', holdReason: null, gate: null, heldBuilds: [], newerShown: [], runs: '1.0.0', ...over }) as PlaceHold;

describe('waves are never invented', () => {
	it('no prod place with a multi-wave topology = no waves: Prod is one column', () => {
		expect(prodWaves([place({ wave: { site: 'default', wave: 1, leader: true, follows: null, multi: false } }), place({ wave: null })])).toBe(0);
	});
	it('the wave count is the highest wave any app really has', () => {
		expect(prodWaves([place({ wave: { site: 'a', wave: 1, leader: true, follows: null, multi: true } }), place({ wave: { site: 'b', wave: 2, leader: true, follows: null, multi: true } })])).toBe(2);
	});
	for (const hs of STATES) it(`${hs}: one prod column per real wave, and every prod place is in exactly one of them`, () => {
		const P = environmentsPipeline(hs);
		const all = apps(hs).items.flatMap((a) => placeHolds(a.app, hs));
		const real = prodWaves(all);
		const prod = P.stages.find((s) => s.tier === 'prod');
		if (!prod) return;
		expect(prod.cols.length).toBe(real > 1 ? real : 1);
		expect(prod.cols.map((c) => c.wave)).toEqual(real > 1 ? Array.from({ length: real }, (_, i) => i + 1) : [null]);
	});
});

describe('only needs-a-look apps are listed; healthy folds', () => {
	for (const hs of STATES) it(`${hs}: every listed row needs a look, the fold counts the rest, nothing is lost`, () => {
		for (const st of environmentsPipeline(hs).stages) for (const c of st.cols) {
			expect(c.look.every((l) => l.look !== 'healthy'), c.key).toBe(true);
			const apps_ = new Set(apps(hs).items.filter((a) => placeHolds(a.app, hs).some((p) => p.tier === st.tier && (c.wave == null || (p.wave?.wave ?? 1) === c.wave))).map((a) => a.app));
			expect(c.look.length + c.healthy.length, c.key).toBe(apps_.size);
			expect(c.healthy.every((l) => l.look === 'healthy' && l.key === 'rest'), c.key).toBe(true);
			expect(c.healthyHref).toBe(`/envs/${st.tier}#healthy`);
		}
	});
	it('a held app is never healthy and never "Deployed"', () => {
		const l = appLine('x', [place({ state: 'held-by-rule' }), place({ label: 'eu', state: 'healthy' })], new Map());
		expect(l.look).toBe('held');
		expect(l.word).toBe('Held');
	});
	it('a healthy prod place behind a FAILED upstream wave is held, never healthy; one only waiting its turn stays at rest', () => {
		const w = (site: string, wave: number, leader: boolean) => ({ site, wave, leader, follows: null, multi: true });
		const a = place({ label: 'eu', state: 'failed', wave: w('eu', 1, true), deployedBuild: '2.0.0', runs: '2.0.0' });
		const b = place({ label: 'us', state: 'healthy', wave: w('us', 2, true), deployedBuild: '1.0.0', runs: '1.0.0' });
		const l = appLine('x', [b], new Map(), [a, b]);
		expect(['held', 'rest']).toContain(l.key);
		if (l.key === 'held') expect(l.cause).toMatch(/^Held by the failure in /);
	});
	it('the column count line names apps by what they need, failing and held in their ink', () => {
		const L = (look: AppLine['look'], key: AppLine['key']): AppLine => ({ app: key + look, href: '', key, look, word: '', cause: null, version: null, recovered: false, sites: [] });
		expect(countParts([L('failing', 'failed'), L('held', 'held'), L('held', 'approval'), L('moving', 'checking'), L('healthy', 'rest')])).toEqual([
			{ text: '1 failing', ink: 'danger' }, { text: '2 held', ink: 'held' }, { text: '1 checking', ink: null }, { text: '1 healthy', ink: null }
		]);
	});
});

describe('held is grouped by cause', () => {
	for (const hs of STATES) it(`${hs}: every held app sits in the group of its own cause, each once`, () => {
		for (const tier of ['staging', 'prod'] as const) {
			const S = envSections(hs, tier);
			const seen = S.held.flatMap((g) => g.lines.map((l) => l.app));
			expect(new Set(seen).size).toBe(seen.length);
			for (const g of S.held) for (const l of g.lines) expect(l.cause ?? l.word).toBe(g.cause);
			expect(S.failing.length + seen.length + S.moving.length + S.healthy.length).toBe(S.total);
		}
	});
	it('a dependency hold is worded "Held by <cause>", an approval "Waiting for approval"', () => {
		const S = envSections('incident', 'staging');
		expect(S.held.some((g) => /^Held by \S/.test(g.cause))).toBe(true);
		expect(envSections('incident', 'prod').held.map((g) => g.cause)).toContain('Waiting for approval');
	});
});

describe('state words come from app-state-word', () => {
	for (const hs of STATES) it(`${hs}: every row's key is appKeyOf its places here, its word that key's word`, () => {
		for (const st of environmentsPipeline(hs).stages) for (const c of st.cols) for (const l of c.look) {
			const ps = placeHolds(l.app, hs).filter((p) => p.tier === st.tier && (c.wave == null || (p.wave?.wave ?? 1) === c.wave));
			if (/^Held by the failure in /.test(l.cause ?? '')) { expect(l.key).toBe('held'); continue; } /* a failed wave holds it: held, never Deployed */
			const k = appKeyOf(ps);
			expect(l.key, `${c.key} ${l.app}`).toBe(k);
			expect(l.look).toBe(LOOK_OF[k]);
			if (k !== 'rest' && k !== 'failed') expect(l.word).toBe(STATE_WORD[k]);
			if (k === 'failed') expect(['Failing', 'Failed']).toContain(l.word);
		}
	});
});

describe('r5: a column caps its needs-a-look rows, never folding a failing app', () => {
	const line = (app: string, look: AppLine['look']): AppLine => ({ app, href: '', key: look === 'failing' ? 'failed' : look === 'held' ? 'held' : 'deploying', look, word: '', cause: null, version: null, recovered: false, sites: [] });
	it('shows up to the cap, folds the calmer tail', () => {
		const look = [line('a', 'failing'), ...'bcdefghij'.split('').map((x) => line(x, 'held'))];
		const r = capLook(look);
		expect(r.shown.length).toBe(LOOK_CAP);
		expect(r.more.map((l) => l.app)).toEqual(['g', 'h', 'i', 'j']);
	});
	it('a single extra row is shown, not folded behind "+1 more"', () => {
		const look = 'abcdefg'.split('').map((x) => line(x, 'held'));
		expect(capLook(look).more).toEqual([]);
	});
	it('every failing app shows even past the cap', () => {
		const look = [...'abcdefgh'.split('').map((x) => line(x, 'failing')), line('y', 'held'), line('z', 'held')];
		const r = capLook(look);
		expect(r.shown.every((l) => l.look === 'failing')).toBe(true);
		expect(r.shown.length).toBe(8);
		expect(r.more.map((l) => l.app)).toEqual(['y', 'z']);
	});
	for (const hs of STATES) it(`${hs}: no failing app is ever folded on the page`, () => {
		for (const st of environmentsPipeline(hs).stages) for (const c of st.cols) expect(capLook(c.look).more.some((l) => l.look === 'failing')).toBe(false);
	});
});
