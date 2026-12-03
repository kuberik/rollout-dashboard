import { describe, it, expect } from 'vitest';
import { environmentsPipeline, type AppLine, type Pipeline } from './pipeline';
import { stripNodes, stripStages, lookRows, splitRows, foldWord, appRollup, placeChips, causeOf, tierChips, type Place } from './film3-model';
import type { HomeState } from '../data';

const STATES: HomeState[] = ['incident', 'calm'];
const line = (over: Partial<AppLine>): AppLine => ({ app: 'x', href: '/apps/x', key: 'rest', look: 'healthy', word: 'Deployed', cause: null, version: '1.0.0', recovered: false, sites: [], ...over });
type C = { key: string; tier: 'dev' | 'prod'; wave: number | null; look: AppLine[]; healthy?: AppLine[]; counts?: { text: string; ink: 'danger' | 'held' | null }[] };
const pipe = (cols: C[]): Pipeline => ({
	stages: [{ tier: 'dev', href: '/envs/dev', cols: cols.filter((c) => c.tier === 'dev').map((c) => ({ healthyHref: '', healthy: [], counts: [], ...c })) }, { tier: 'prod', href: '/envs/prod', cols: cols.filter((c) => c.tier === 'prod').map((c) => ({ healthyHref: '', healthy: [], counts: [], ...c })) }],
	waves: 0, empty: false, rollup: [], firstFailing: null
});
const held = (app: string, cause: string | null = 'Held by payments-svc') => line({ app, key: 'held', look: 'held', word: 'Held', cause });
const failing = (app: string) => line({ app, key: 'failed', look: 'failing', word: 'Failing' });
const moving = (app: string) => line({ app, key: 'deploying', look: 'moving', word: 'Deploying' });
const rb = (app: string) => line({ app, key: 'rolledBack', look: 'held', word: 'Rolled back' });

describe('lookRows', () => {
	it('one row per app, on its worst state, however many places and holds it has', () => {
		const P = pipe([
			{ key: 'dev', tier: 'dev', wave: null, look: [held('a', 'Held by the deploy window'), moving('b')] },
			{ key: 'prod-w1', tier: 'prod', wave: 1, look: [failing('a'), held('b')] },
			{ key: 'prod-w2', tier: 'prod', wave: 2, look: [held('a')] }
		]);
		const rows = lookRows(P);
		expect(rows.map((r) => r.app).sort()).toEqual(['a', 'b']);
		const a = rows.find((r) => r.app === 'a')!;
		expect(a.line.key).toBe('failed');
		expect(a.others).toEqual(['Held by the deploy window', 'Held by payments-svc']);
		expect(a.places.map((p) => p.key)).toEqual(['prod-w1', 'dev', 'prod-w2']);
		expect(rows.find((r) => r.app === 'b')!.line.key).toBe('held');
	});
	it('orders worst first: failing, held, rolled back, in progress; equal causes sit together; healthy lines never enter', () => {
		const P = pipe([{ key: 'dev', tier: 'dev', wave: null, look: [moving('m'), rb('r'), held('h2', 'Held by zeta'), held('h1', 'Held by alpha'), failing('f'), line({ app: 'ok' })] }]);
		const rows = lookRows(P);
		expect(rows.map((r) => r.app)).toEqual(['f', 'h1', 'h2', 'r', 'm']);
	});
	it('a held app is never worded Deployed or Checking; its cause drops the "Held by" lead', () => {
		const P = pipe([{ key: 'dev', tier: 'dev', wave: null, look: [held('a'), held('b', null)] }]);
		for (const r of lookRows(P)) { expect(r.line.word).toBe('Held'); expect(r.line.word).not.toMatch(/Deployed|Checking/); }
		expect(lookRows(P).map((r) => r.cause)).toEqual(['payments-svc', null]);
		expect(causeOf(line({ cause: 'Held by the deploy window' }))).toBe('deploy window');
		expect(causeOf(line({ cause: 'Waiting for approval' }))).toBe('approval');
	});
	it('a held app shows the held build when the data has one, else the running one; a failing app its running build', () => {
		const P = pipe([{ key: 'dev', tier: 'dev', wave: null, look: [held('a'), held('b'), failing('c')] }]);
		const rows = lookRows(P, { heldBuild: (app) => (app === 'a' ? '2.0.0-9' : null) });
		expect(rows.map((r) => [r.version, r.versionHeld])).toEqual([['1.0.0', false], ['2.0.0-9', true], ['1.0.0', false]]);
	});
	it('a failing row carries its reason when the data has one', () => {
		const P = pipe([{ key: 'dev', tier: 'dev', wave: null, look: [failing('f'), held('h')] }]);
		const rows = lookRows(P, { reason: () => '1 test failed' });
		expect(rows.map((r) => r.reason)).toEqual(['1 test failed', null]);
	});
	for (const hs of STATES) it(`${hs}: one row per app that needs a look; held, failing and rolled back survive`, () => {
		const P = environmentsPipeline(hs);
		const rows = lookRows(P);
		const need = new Set(P.stages.flatMap((s) => s.cols.flatMap((c) => c.look.map((l) => l.app))));
		expect(rows.map((r) => r.app).sort()).toEqual([...need].sort());
		expect(new Set(rows.map((r) => r.app)).size).toBe(rows.length);
		for (const r of rows) { expect(r.line.look).not.toBe('healthy'); if (r.line.look === 'held') expect(r.line.word).not.toMatch(/Deployed|Checking/); }
		const { shown, folded } = splitRows(rows);
		expect(folded.every((r) => r.line.look === 'moving')).toBe(true);
		expect(shown.length + folded.length).toBe(rows.length);
	});
});

describe('splitRows', () => {
	const mk = (l: AppLine) => lookRows(pipe([{ key: 'dev', tier: 'dev', wave: null, look: [l] }]))[0];
	it('never folds failing, held or rolled back; folds in-progress rows only when there are two or more', () => {
		const rows = [mk(failing('f')), mk(held('h')), mk(rb('r')), mk(moving('m1')), mk(moving('m2'))];
		const { shown, folded } = splitRows(rows);
		expect(shown.map((r) => r.app)).toEqual(['f', 'h', 'r']);
		expect(folded.map((r) => r.app)).toEqual(['m1', 'm2']);
		expect(foldWord(folded)).toBe('+2 deploying');
		expect(splitRows([mk(failing('f')), mk(moving('m1'))]).folded).toEqual([]);
	});
});

describe('appRollup', () => {
	it('counts apps, not places: an app in three places counts once', () => {
		const P = pipe([
			{ key: 'dev', tier: 'dev', wave: null, look: [held('a')] },
			{ key: 'prod-w1', tier: 'prod', wave: 1, look: [held('a'), failing('b')] },
			{ key: 'prod-w2', tier: 'prod', wave: 2, look: [held('a')] }
		]);
		expect(appRollup(lookRows(P)).map((p) => p.text)).toEqual(['1 failing', '1 held']);
	});
});

describe('placeChips', () => {
	it('at most two chips, the rest as +N', () => {
		const ps = ['a', 'b', 'c', 'd'].map((k) => ({ key: k, tier: 'dev' as const, wave: null }));
		const { shown, more } = placeChips(ps);
		expect(shown.length).toBe(2); expect(more.length).toBe(2);
	});
});

describe('stripNodes', () => {
	it('one equal node per column; worst state leads, else healthy count, else no apps', () => {
		const P = pipe([
			{ key: 'dev', tier: 'dev', wave: null, look: [], healthy: [line({})], counts: [{ text: '20 healthy', ink: null }] },
			{ key: 'prod-w1', tier: 'prod', wave: 1, look: [held('a')], counts: [{ text: '1 held', ink: 'held' }, { text: '4 healthy', ink: null }] },
			{ key: 'prod-w2', tier: 'prod', wave: 2, look: [], counts: [] }
		]);
		const n = stripNodes(P);
		expect(n.map((x) => x.line)).toEqual(['20 healthy', 'Held', 'No apps']);
		expect(n.map((x) => x.mark)).toEqual(['passed', 'held', null]);
		expect(n.map((x) => x.ink)).toEqual([null, 'held', null]);
		expect(stripStages(P).map((s) => s.span)).toEqual([1, 2]);
	});
	for (const hs of STATES) it(`${hs}: node count equals column count`, () => {
		const P = environmentsPipeline(hs);
		expect(stripNodes(P).length).toBe(P.stages.reduce((n, s) => n + s.cols.length, 0));
	});
});

describe('tierChips (envs-r8: a chip says what is true in its environment)', () => {
	const pl = (tier: 'dev' | 'prod', wave: number | null, state: AppLine['key'], word: string): Place => ({ key: wave ? `${tier}-w${wave}` : tier, tier, wave, state, word });
	const heldRow = (places: Place[]) => ({ places, line: line({ app: 'a', key: 'held', look: 'held', word: 'Held', cause: 'Held by payments-svc' }), cause: 'payments-svc' });
	it('a chip in the row own state needs no mark; one in another state is marked with that state', () => {
		const c = tierChips(heldRow([pl('dev', null, 'held', 'Held by payments-svc'), pl('prod', 1, 'checking', 'Checking')]));
		expect(c.map((x) => [x.tier, x.differs, x.state])).toEqual([['dev', false, 'held'], ['prod', true, 'checking']]);
		expect(c[1].title).toBe('prod wave 1: Checking');
	});
	it('one chip per environment; its waves in the title; the worst state of its places', () => {
		const c = tierChips(heldRow([pl('prod', 1, 'failed', 'Failing'), pl('prod', 2, 'checking', 'Checking')]));
		expect(c.length).toBe(1);
		expect(c[0].state).toBe('failed');
		expect(c[0].differs).toBe(true);
		expect(c[0].title).toBe('prod wave 1: Failing, prod wave 2: Checking');
	});
	it('a held place with ANOTHER cause is marked too (held, but not by what the row names)', () => {
		const c = tierChips(heldRow([pl('dev', null, 'held', 'Held by payments-svc'), pl('prod', null, 'held', 'Held by Business hours')]));
		expect(c[1].differs).toBe(true);
	});
	it('on the fixture, no chip without a mark sits on a place whose state differs from its row', () => {
		for (const r of lookRows(environmentsPipeline('incident'))) for (const c of tierChips(r)) {
			const ps = r.places.filter((p) => p.tier === c.tier);
			if (!c.differs) expect(ps.some((p) => p.state === r.line.key && p.word === (r.line.cause ?? r.line.word)), `${r.app} ${c.tier}`).toBe(true);
		}
	});
});
