import { describe, it, expect } from 'vitest';
import { environmentsPipeline, type AppLine, type Pipeline } from './pipeline';
import { stageSummaries, segmentsOf, arcsOf, partsOf } from './stage-model';
import type { HomeState } from '../data';

const line = (over: Partial<AppLine>): AppLine => ({ app: 'x', href: '/apps/x', key: 'rest', look: 'healthy', word: 'Deployed', cause: null, version: '1.0.0', recovered: false, sites: [], ...over });
const ok = (app: string) => line({ app });
const failing = (app: string, recovered = false) => line({ app, key: 'failed', look: 'failing', word: recovered ? 'Failed' : 'Failing', recovered });
const held = (app: string) => line({ app, key: 'held', look: 'held', word: 'Held', cause: 'Held by payments-svc' });
const rb = (app: string) => line({ app, key: 'rolledBack', look: 'held', word: 'Rolled back' });
const moving = (app: string) => line({ app, key: 'deploying', look: 'moving', word: 'Deploying' });
const col = (key: string, tier: 'dev' | 'prod', wave: number | null, ls: AppLine[]) => ({ key, tier, wave, counts: [], look: ls.filter((l) => l.look !== 'healthy'), healthy: ls.filter((l) => l.look === 'healthy'), healthyHref: '' });

describe('stageSummaries', () => {
	const P: Pipeline = {
		stages: [
			{ tier: 'dev', href: '/envs/dev', cols: [col('dev', 'dev', null, [moving('a'), ok('b'), ok('c')])] },
			{ tier: 'prod', href: '/envs/prod', cols: [col('prod-w1', 'prod', 1, [failing('a'), held('b')]), col('prod-w2', 'prod', 2, [ok('a'), ok('b'), ok('c')])] }
		],
		waves: 2, empty: false, rollup: [], firstFailing: 'prod-w1'
	};
	const S = stageSummaries(P);

	it('one summary per environment: waves never become stages', () => {
		expect(S.map((s) => s.tier)).toEqual(['dev', 'prod']);
		expect(S[0].waves).toEqual([]);
		expect(S[1].waves.map((w) => w.wave)).toEqual([1, 2]);
	});
	it('counts each app ONCE per stage, on its worst state across the waves', () => {
		expect(S[1].total).toBe(3);
		expect(S[1].parts).toEqual({ failing: 1, held: 1, rolledBack: 0, moving: 0, healthy: 1 });
		expect(S[1].look.map((l) => l.app)).toEqual(['a', 'b']);
	});
	it('a wave keeps its own mix and mark', () => {
		expect(S[1].waves[0].parts).toEqual({ failing: 1, held: 1, rolledBack: 0, moving: 0, healthy: 0 });
		expect(S[1].waves[0].mark).toBe('failed');
		expect(S[1].waves[1].mark).toBe('passed');
		expect(S[1].waves[1].word).toBe('3 healthy');
	});
	it('tallies: every adverse count with its mark, worst first, words from the pipeline; a healthy stage says its healthy count', () => {
		expect(S[1].tallies.map((t) => [t.text, t.mark])).toEqual([['1 failing', 'failed'], ['1 held', 'held']]);
		expect(S[0].tallies.map((t) => [t.text, t.kind, t.mark])).toEqual([['1 deploying', 'moving', 'deploying']]);
		const calm = stageSummaries({ ...P, stages: [{ tier: 'dev', href: '', cols: [col('dev', 'dev', null, [ok('a'), ok('b')])] }] });
		expect(calm[0].tallies.map((t) => t.text)).toEqual(['2 healthy']);
		expect(calm[0].mark).toBe('passed');
	});
	it('a rolled-back app is never dropped from its stage (AD r1): its own tally and its own band part', () => {
		const many = stageSummaries({ ...P, stages: [{ tier: 'prod', href: '', cols: [col('prod', 'prod', null, [failing('a'), held('b'), rb('c'), moving('d'), moving('e'), ok('f')])] }] })[0];
		expect(many.tallies.map((t) => t.kind)).toEqual(['failing', 'held', 'rolledBack', 'moving']);
		expect(many.tallies.map((t) => t.n)).toEqual([1, 1, 1, 2]);
		expect(many.parts.rolledBack).toBe(1);
		expect(many.parts.held).toBe(1);
	});
	it('only the first stage with a LIVE failure is focal; a recovered failure is not', () => {
		expect(S.map((s) => s.focal)).toEqual([false, true]);
		const rec = stageSummaries({ ...P, stages: [{ tier: 'prod', href: '', cols: [col('prod', 'prod', null, [failing('a', true)])] }] });
		expect(rec[0].focal).toBe(false);
	});
});

describe('band and gauge', () => {
	it('segments run settled → moving → rolled back → held → failing and drop empty parts', () => {
		expect(segmentsOf({ failing: 2, held: 0, rolledBack: 0, moving: 1, healthy: 5 }).map((s) => s.kind)).toEqual(['healthy', 'moving', 'failing']);
	});
	it('arcs share the circumference by count, minus the gaps', () => {
		const a = arcsOf({ failing: 1, held: 0, rolledBack: 0, moving: 0, healthy: 3 }, 100, 2);
		expect(a.map((x) => x.kind)).toEqual(['healthy', 'failing']);
		expect(a[0].len).toBeCloseTo(73);
		expect(a[1].offset).toBeCloseTo(-75);
		expect(arcsOf({ failing: 0, held: 0, rolledBack: 0, moving: 0, healthy: 4 }, 100)[0].len).toBe(100);
		expect(arcsOf({ failing: 0, held: 0, rolledBack: 0, moving: 0, healthy: 0 }, 100)).toEqual([]);
	});
	it('partsOf counts looks', () => {
		expect(partsOf([ok('a'), failing('b'), held('c'), moving('d'), ok('e'), rb('f')])).toEqual({ failing: 1, held: 1, rolledBack: 1, moving: 1, healthy: 2 });
	});
});

describe('on the fixtures', () => {
	for (const st of ['incident', 'calm'] as HomeState[]) {
		it(`${st}: four peers at most, totals agree with the parts, prod waves stay inside prod`, () => {
			const S = stageSummaries(environmentsPipeline(st));
			expect(S.length).toBeLessThanOrEqual(4);
			for (const s of S) {
				const p = s.parts;
				expect(p.failing + p.held + p.rolledBack + p.moving + p.healthy).toBe(s.total);
				if (s.tier !== 'prod') expect(s.waves).toEqual([]);
				/* the tallies add up to the stage's apps that need a look (nothing adverse is dropped) */
				const adverse = s.tallies.filter((t) => t.kind !== 'healthy').reduce((n, t) => n + t.n, 0);
				expect(adverse).toBe(s.total - p.healthy);
			}
			expect(S.filter((s) => s.focal).length).toBeLessThanOrEqual(1);
		});
	}
});
