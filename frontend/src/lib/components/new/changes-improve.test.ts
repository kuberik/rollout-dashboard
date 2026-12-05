import { describe, it, expect } from 'vitest';
import { plumbOf, plumbCounts, countsWords, placeWordOf, teamSplit, TEAM_CAP } from './changes-plumb';
import { isInFlight } from './in-flight';
import { groupAsks, attentionRollupWords } from './changes-attention';
import { changesPage, type AttentionItem } from './changes-page';
import { beadRank } from '$lib/view-models/severity';

describe('N4 in-flight counts', () => {
	for (const hs of ['incident', 'calm'] as const)
		it(`${hs}: rollup parts equal isInFlight over the rows, rest rows counted once`, () => {
			const P = plumbOf(hs);
			const rows = P.stops.flatMap((s) => s.rows);
			expect(P.counts.inFlight).toBe(rows.filter((r) => isInFlight(r)).length);
			expect(P.counts.atRest).toBe(rows.filter((r) => r.rest).length);
			expect(P.counts.toApprove).toBe(rows.filter((r) => r.ask).length);
			expect(P.counts.inFlight + P.counts.atRest + P.counts.toApprove).toBe(rows.length);
			for (const r of rows) expect(r.rest && r.ask).toBe(false);
		});
	it('words omit zero parts', () => {
		expect(countsWords({ inFlight: 5, toApprove: 0, atRest: 5 })).toBe('5 in flight · 5 at rest');
		expect(countsWords(plumbCounts([{ ask: true, rest: false }, { ask: false, rest: true }, { ask: false, rest: false }]))).toBe('1 in flight · 1 to approve · 1 at rest');
	});
	it('resting rows sort below moving ones inside a stop', () => {
		for (const s of plumbOf('incident').stops) { const i = s.rows.findIndex((r) => r.rest); if (i >= 0) expect(s.rows.slice(i).every((r) => r.rest)).toBe(true); }
	});
});

describe('N5 place truth', () => {
	const rows = (state: string, extra = {}) => [{ app: 'api', tier: 'prod', state, ...extra }] as never[];
	it('deploying / checking / paused read their word, healthy and other stops rest', () => {
		expect(placeWordOf(rows('deploying'), ['api'], 'prod')).toEqual({ key: 'deploying', word: 'Deploying' });
		expect(placeWordOf(rows('checking'), ['api'], 'prod')).toEqual({ key: 'checking', word: 'Checking' });
		expect(placeWordOf(rows('checking', { bakePaused: true }), ['api'], 'prod')).toEqual({ key: 'paused', word: 'Paused' });
		expect(placeWordOf(rows('healthy'), ['api'], 'prod')).toBeNull();
		expect(placeWordOf(rows('deploying'), ['api'], 'staging')).toBeNull();
		expect(placeWordOf(rows('deploying'), ['other'], 'prod')).toBeNull();
	});
	it('a row with a place word is never at rest', () => {
		for (const r of plumbOf('incident').stops.flatMap((s) => s.rows)) if (r.place) expect(r.rest).toBe(false);
	});
});

describe('N2 Team cap', () => {
	const mk = (n: number, worstOf: (i: number) => number) => Array.from({ length: n }, (_, i) => ({ repo: `r${i}`, card: { worst: worstOf(i) } }));
	const stop = beadRank('failed'), move = beadRank('deploying');
	it('stopped repos first, capped at 9, fold = total - shown', () => {
		const t = mk(30, (i) => (i % 2 ? stop : move));
		const s = teamSplit(t);
		expect(s.shown.length).toBe(TEAM_CAP);
		expect(s.shown.every((x) => x.card.worst === stop)).toBe(true);
		expect(s.more.length).toBe(30 - s.shown.length);
	});
	it('fewer than 3 stopped: filled to 3 with the next ones', () => {
		const s = teamSplit(mk(12, (i) => (i === 0 ? stop : move)));
		expect(s.shown.length).toBe(3);
		expect(s.shown[0].card.worst).toBe(stop);
		expect(s.more.length).toBe(9);
	});
	it('few repos: no fold', () => { expect(teamSplit(mk(2, () => move)).more.length).toBe(0); });
});

describe('N1 Attention grouping', () => {
	const item = (key: string, name: string, tier: string, state = 'approval'): AttentionItem => ({ key, id: { name, ref: '#1', you: true }, model: { state, tier, recovered: false } } as unknown as AttentionItem);
	it('N identical asks fold into one row + N-1 more', () => {
		const g = groupAsks([item('a', 'atlas-deep', 'prod'), item('b', 'atlas-deep', 'prod'), item('c', 'atlas-deep', 'prod'), item('d', 'atlas-deep', 'prod'), item('e', 'atlas-deep', 'prod'), item('f', 'billing', 'prod'), item('g', 'atlas-deep', 'staging')]);
		expect(g.length).toBe(3);
		expect(g[0].head.key).toBe('a');
		expect(g[0].more.length).toBe(4);
		expect(g[1].more.length).toBe(0);
	});
	it('rollup is neutral words, zero parts left out', () => {
		expect(attentionRollupWords([item('a', 'x', 'prod'), item('b', 'y', 'prod'), item('c', 'z', 'prod', 'failed')])).toBe('2 to approve · 1 failing');
	});
	it('the real page: groups never exceed items, all items are kept', () => {
		for (const hs of ['incident', 'calm'] as const) {
			const a = changesPage(hs).attention;
			const g = groupAsks(a);
			expect(g.reduce((n, x) => n + 1 + x.more.length, 0)).toBe(a.length);
		}
	});
});


describe('r2 D-3 Team rows are whole', () => {
	const mk = (n: number, worst: number) => Array.from({ length: n }, (_, i) => ({ repo: `r${i}`, card: { worst } }));
	const move = beadRank('deploying'), stop = beadRank('failed');
	it('the visible count is a multiple of the columns at 1/2/3/4 while more remain', () => {
		for (const cols of [1, 2, 3, 4]) {
			const s = teamSplit(mk(60, move), cols);
			expect(s.shown.length % cols).toBe(0);
			expect(s.shown.length).toBeGreaterThanOrEqual(3);
			expect(s.shown.length).toBeLessThanOrEqual(TEAM_CAP);
			const next = teamSplit(mk(60, move), cols, 1);
			expect(next.shown.length % cols).toBe(0);
			expect(next.shown.length - s.shown.length).toBe(s.batch);
		}
	});
	it('stopped repos fill whole rows (5 stopped at 4 cols = 8 shown)', () => { expect(teamSplit(mk(5, stop).concat(mk(40, move)), 4).shown.length).toBe(8); });
});
