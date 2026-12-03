import { describe, it, expect } from 'vitest';
import { stageCards, perRow, SLOTS, stageTitle, causeSubject } from './film2-model';
import { environmentsPipeline, type AppLine, type Column, type Pipeline } from './pipeline';

const line = (app: string, look: AppLine['look'] = 'held'): AppLine => ({ app, href: `/apps/${app}`, key: look === 'failing' ? 'failed' : 'held', look, word: 'x', cause: null, version: null, recovered: false, sites: [] });
const col = (key: string, tier: Column['tier'], wave: number | null, look: AppLine[], healthy: number, counts: Column['counts'] = []): Column => ({ key, tier, wave, counts, look, healthy: Array.from({ length: healthy }, (_, i) => line(`h${i}`, 'healthy')), healthyHref: `/envs/${tier}#healthy` });
const pipe = (cols: Column[]): Pipeline => ({ stages: cols.map((c) => ({ tier: c.tier, href: `/envs/${c.tier}`, cols: [c] })), waves: 0, empty: false, rollup: [], firstFailing: null });

describe('stage cards', () => {
	it('never folds held or failing rows; the card grows to hold them (round 5)', () => {
		const [c] = stageCards(pipe([col('dev', 'dev', null, ['a', 'b', 'c', 'd', 'e'].map((a) => line(a)), 2)]));
		expect(c.slots.map((s) => s?.app)).toEqual(['a', 'b', 'c', 'd', 'e']);
		expect(c.more).toBe(0);
		expect(c.healthy).toBe(2);
		expect(c.allHealthy).toBe(false);
	});
	it('only in-progress rows fold, after every failing/held row; all cards share one slot count', () => {
		const cards = stageCards(pipe([
			col('dev', 'dev', null, [line('f', 'failing'), line('h1'), line('h2'), line('h3'), line('m1', 'moving'), line('m2', 'moving')], 0),
			col('test', 'test', null, [line('x')], 0)
		]));
		expect(cards[0].slots.map((s) => s?.app)).toEqual(['f', 'h1', 'h2', 'h3']);
		expect(cards[0].more).toBe(2);
		expect(cards[1].slots).toHaveLength(4);
	});
	it('every card has the same slots (>= SLOTS), short cards padded with null', () => {
		const cards = stageCards(pipe([col('dev', 'dev', null, [], 5), col('test', 'test', null, [line('a')], 0), col('staging', 'staging', null, [line('a'), line('b'), line('c')], 1)]));
		for (const c of cards) expect(c.slots).toHaveLength(SLOTS);
		expect(cards[0].slots).toEqual([null, null, null]);
		expect(cards[0].allHealthy).toBe(true);
		expect(cards[0].more).toBe(0);
		expect(cards[1].slots.filter(Boolean)).toHaveLength(1);
		expect(cards[2].more).toBe(0);
	});
	it('exactly SLOTS rows is not "+0 more"', () => {
		const [c] = stageCards(pipe([col('dev', 'dev', null, [line('a'), line('b'), line('c')], 0)]));
		expect(c.more).toBe(0);
	});
	it('summary drops the healthy count (the footer owns it)', () => {
		const [c] = stageCards(pipe([col('dev', 'dev', null, [line('a')], 4, [{ text: '1 held', ink: 'held' }, { text: '4 healthy', ink: null }])]));
		expect(c.summary.map((p) => p.text)).toEqual(['1 held']);
	});
	it('titles name the wave; hrefs and healthy links point at the tier', () => {
		const cards = stageCards(pipe([col('prod-w2', 'prod', 2, [], 3)]));
		expect(cards[0].title).toBe(stageTitle('prod', 2));
		expect(cards[0].title).toMatch(/Wave 2$/);
		expect(cards[0].href).toBe('/envs/prod');
		expect(cards[0].healthyHref).toBe('/envs/prod#healthy');
	});
	for (const hs of ['incident', 'calm'] as const) it(`${hs}: one card per pipeline column, in flow order, counts match`, () => {
		const P = environmentsPipeline(hs);
		const cols = P.stages.flatMap((s) => s.cols);
		const cards = stageCards(P);
		expect(cards.map((c) => c.key)).toEqual(cols.map((c) => c.key));
		cards.forEach((c, i) => {
			expect(c.slots.filter(Boolean).length + c.more).toBe(cols[i].look.length);
			expect(c.healthy).toBe(cols[i].healthy.length);
		});
	});
});

describe('perRow', () => {
	it('phone 1, small 2, mid 3 (4 cards: 4), wide all in one row up to 6', () => {
		expect(perRow(6, 'phone')).toBe(1);
		expect(perRow(6, 'small')).toBe(2);
		expect(perRow(6, 'mid')).toBe(3);
		expect(perRow(4, 'mid')).toBe(4);
		expect(perRow(6, 'wide')).toBe(6);
		expect(perRow(4, 'wide')).toBe(4);
		expect(perRow(9, 'wide')).toBe(6);
	});
});

describe('causeSubject', () => {
	it('names what holds, once', () => {
		expect(causeSubject({ cause: 'Held by payments-svc' })).toBe('payments-svc');
		expect(causeSubject({ cause: 'Held by Business hours, Payout sign-off' })).toBe('Business hours, Payout sign-off');
		expect(causeSubject({ cause: 'Waiting for approval' })).toBeNull();
		expect(causeSubject({ cause: null })).toBeNull();
	});
});
