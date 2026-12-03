import { describe, it, expect } from 'vitest';
import { environmentsPipeline, type AppLine, type Pipeline } from './pipeline';
import { stripNodes, stripStages, lookGroups, groupTitle, shownCounts } from './film3-model';
import type { HomeState } from '../data';

const STATES: HomeState[] = ['incident', 'calm'];
const line = (over: Partial<AppLine>): AppLine => ({ app: 'x', href: '/apps/x', key: 'rest', look: 'healthy', word: 'Deployed', cause: null, version: '1.0.0', recovered: false, sites: [], ...over });
const pipe = (cols: { key: string; tier: 'dev' | 'prod'; wave: number | null; look: AppLine[]; healthy?: AppLine[]; counts?: { text: string; ink: 'danger' | 'held' | null }[] }[]): Pipeline => ({
	stages: [{ tier: 'dev', href: '/envs/dev', cols: cols.filter((c) => c.tier === 'dev').map((c) => ({ healthyHref: '', healthy: [], counts: [], ...c })) }, { tier: 'prod', href: '/envs/prod', cols: cols.filter((c) => c.tier === 'prod').map((c) => ({ healthyHref: '', healthy: [], counts: [], ...c })) }],
	waves: 0, empty: false, rollup: [], firstFailing: null
});
const held = (app: string, cause: string | null = 'Held by payments-svc') => line({ app, key: 'held', look: 'held', word: 'Held', cause });

describe('lookGroups', () => {
	it('a held app is grouped as Held by its cause, never as Deployed or Checking', () => {
		const P = pipe([{ key: 'dev', tier: 'dev', wave: null, look: [held('a')] }, { key: 'prod', tier: 'prod', wave: null, look: [held('b', null)] }]);
		const g = lookGroups(P);
		expect(g.map((x) => x.title)).toEqual(['Held by payments-svc', 'Held']);
		for (const x of g) { expect(x.kind).toBe('held'); expect(x.title).not.toMatch(/Deployed|Checking/); }
	});
	it('one row per app per cause, its places merged in flow order', () => {
		const P = pipe([{ key: 'dev', tier: 'dev', wave: null, look: [held('a')] }, { key: 'prod-w2', tier: 'prod', wave: 2, look: [held('a'), held('b')] }]);
		const [g] = lookGroups(P);
		expect(g.rows.map((r) => r.app)).toEqual(['a', 'b']);
		expect(g.rows[0].places.map((p) => p.key)).toEqual(['dev', 'prod-w2']);
	});
	it('an app with two different causes sits in two groups', () => {
		const P = pipe([{ key: 'dev', tier: 'dev', wave: null, look: [held('a', 'Held by the deploy window')] }, { key: 'prod', tier: 'prod', wave: null, look: [held('a')] }]);
		expect(lookGroups(P).map((g) => g.title).sort()).toEqual(['Held by payments-svc', 'Held by the deploy window']);
	});
	it('orders failing, held, rolled back, in progress; healthy lines are never grouped', () => {
		const P = pipe([{ key: 'dev', tier: 'dev', wave: null, look: [
			line({ app: 'm', key: 'deploying', look: 'moving', word: 'Deploying' }),
			line({ app: 'r', key: 'rolledBack', look: 'held', word: 'Rolled back' }),
			held('h'),
			line({ app: 'f', key: 'failed', look: 'failing', word: 'Failing' }),
			line({ app: 'ok' })
		] }]);
		const g = lookGroups(P);
		expect(g.map((x) => x.kind)).toEqual(['failing', 'held', 'rolledBack', 'moving']);
		expect(g.map((x) => x.title)).toEqual(['Failing', 'Held by payments-svc', 'Rolled back', 'Deploying']);
		expect(g.flatMap((x) => x.rows.map((r) => r.app))).not.toContain('ok');
	});
	it('mixed in-progress states share one "In progress" group', () => {
		expect(groupTitle(line({ key: 'deploying', look: 'moving', word: 'Deploying' }), [line({ key: 'deploying', look: 'moving' }), line({ key: 'checking', look: 'moving' })])).toBe('In progress');
	});
	for (const hs of STATES) it(`${hs}: every needs-a-look line lands in a group of its own look, held never as moving or healthy`, () => {
		const P = environmentsPipeline(hs);
		const g = lookGroups(P);
		const rows = g.flatMap((x) => x.rows.map((r) => ({ x, r })));
		for (const { x, r } of rows) {
			expect(r.line.look).not.toBe('healthy');
			if (r.line.look === 'held') expect(['held', 'rolledBack']).toContain(x.kind);
			if (x.kind === 'held') expect(x.title.startsWith('Held') || x.title === 'Waiting for approval' || !!r.line.cause || r.line.word).toBeTruthy();
		}
		const need = new Set(P.stages.flatMap((s) => s.cols.flatMap((c) => c.look.map((l) => `${l.app}`))));
		expect(new Set(rows.map(({ r }) => r.app))).toEqual(need);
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
		expect(n.map((x) => x.mark)).toEqual(['newest', 'held', null]);
		expect(n.map((x) => x.ink)).toEqual([null, 'held', null]);
		expect(stripStages(P).map((s) => s.span)).toEqual([1, 2]);
	});
	for (const hs of STATES) it(`${hs}: node count equals column count`, () => {
		const P = environmentsPipeline(hs);
		expect(stripNodes(P).length).toBe(P.stages.reduce((n, s) => n + s.cols.length, 0));
	});
});

describe('shownCounts', () => {
	const g = (key: string, kind: 'failing' | 'held' | 'moving', n: number) => ({ key, kind, rows: Array.from({ length: n }, () => ({}) as never) });
	it('the worst groups spend the row budget, the rest fold; in progress is always folded', () => {
		expect(shownCounts([g('a', 'failing', 2), g('b', 'held', 5), g('c', 'held', 1), g('d', 'moving', 2)])).toEqual({ a: 2, b: 1, c: 0, d: 0 });
		expect(shownCounts([g('a', 'held', 9)], 9)).toEqual({ a: 3 });
	});
});
