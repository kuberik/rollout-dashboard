import { describe, expect, it } from 'vitest';
import { mockRecorded } from '$lib/testing/shipped-ledger-fixture';
import { select, summary, buckets, dayGroups, pageOf, reachTrack, tagReached, stateWord, rangeOff, DAY, HOUR, type Recorded } from './shipped-ledger';

const NOW = Date.parse('2026-12-09T15:10:00');
const fleet = [{ app: 'a-api', repo: 'x/a' }, { app: 'a-web', repo: 'x/a' }, { app: 'b-api', repo: 'x/b' }];
const rec: Recorded = mockRecorded(fleet, NOW);

describe('shipped ledger', () => {
	it('is deterministic and one row per change', () => {
		expect(mockRecorded(fleet, NOW).rows.map((r) => r.id)).toEqual(rec.rows.map((r) => r.id));
		expect(new Set(rec.rows.map((r) => r.id)).size).toBe(rec.rows.length);
	});
	it('records from `since`, never before', () => {
		expect(Math.min(...rec.rows.map((r) => r.at))).toBeGreaterThanOrEqual(rec.since);
		const b = buckets(rec.rows, '30d', rec);
		/* the axis starts where recording began: no painted gap (R2-DES-11) */
		expect(b.startsAtRecording).toBe(true);
		expect(b.from).toBeLessThanOrEqual(rec.since);
		expect(b.from).toBeGreaterThan(rec.since - DAY);
	});
	it('the chart is constant size per range', () => {
		for (const [r, n] of [['24h', 24], ['7d', 7]] as const) expect(buckets(rec.rows, r, rec).bars.length).toBe(n);
		/* a range reaching before the recording draws the recorded days only, and a range that adds nothing is off */
		expect(buckets(rec.rows, '90d', rec).bars.length).toBe(buckets(rec.rows, '30d', rec).bars.length);
		expect([rangeOff('30d', rec), rangeOff('90d', rec), rangeOff('all', rec)]).toEqual([false, true, true]);
	});
	it('a cut keeps only prod arrivals before it', () => {
		const cut = NOW - 8 * HOUR;
		const rows = select(rec, { range: '24h', before: cut });
		expect(rows.every((r) => r.at <= cut && r.far === 'prod')).toBe(true);
	});
	it('app scope keeps only that app', () => {
		expect(select(rec, { range: '30d', app: 'a-web' }).every((r) => r.apps.includes('a-web'))).toBe(true);
	});
	it('summary counts what reached prod', () => {
		const s = summary(rec.rows);
		expect(s.reachedProd).toBeLessThanOrEqual(rec.rows.length);
	});
	it('holds every state the page draws', () => {
		expect(new Set(rec.rows.map((r) => r.state))).toEqual(new Set(['prod', 'partial', 'rolledback', 'deploying', 'waiting']));
	});
	it('pages by time cursor and a quiet app opens on its last changes', () => {
		const g = dayGroups(select(rec, { range: '30d' }), NOW);
		const p0 = pageOf(g, NOW, 0);
		expect(p0.shown.length).toBeGreaterThanOrEqual(2);
		const p1 = pageOf(g, NOW, 1);
		expect(p1.shown.length).toBeGreaterThanOrEqual(p0.shown.length);
		expect(pageOf(g, NOW, 9).olderLabel).toBeNull();
	});
	it('reach track: one dot per env, the rest still to go', () => {
		expect(reachTrack({ far: 'dev', state: 'deploying' })).toEqual(['active', 'todo', 'todo']);
		expect(reachTrack({ far: 'prod', state: 'prod' })).toEqual(['done', 'done', 'done']);
		expect(reachTrack({ far: 'staging', state: 'waiting' })).toEqual(['done', 'done', 'todo']);
		expect(reachTrack({ far: 'prod', state: 'rolledback' })).toEqual(['done', 'done', 'rolled']);
		expect(DAY).toBe(24 * HOUR);
	});
	it('a day strip\'s "in prod" counts the rows in any prod region; hollow means rolled back only (R2-UX-15, R6-UX-2)', () => {
		for (const g of dayGroups(select(rec, { range: '30d', events: true }), NOW)) {
			expect(g.inProd).toBe(g.rows.filter((r) => inProd(r)).length);
		}
		expect(tagReached(rec.rows.find((r) => r.state === 'partial')!)).toBe(true);
		const rb = rec.rows.find((r) => r.state === 'rolledback')!;
		expect(tagReached(rb)).toBe(false);
	});
	it('the word track holds one state word per row (R2-DES-12)', () => {
		expect(stateWord(rec.rows.find((r) => r.state === 'partial')!)).toBe('2 of 3 regions');
		expect(stateWord(rec.rows.find((r) => r.kind === 'manual')!)).toBe('');
		expect(stateWord(rec.rows.find((r) => r.kind === 'rollback')!)).toBe('Rolled back');
	});
	it('the incident cut lists every prod deploy, PR or not; /changes lists changes and direct commits, never a rollback event (R1-DH-09, R5-UX-1)', () => {
		const ev = rec.rows.find((r) => r.kind === 'rollback')!;
		/* one row per change (R2-UX-16): with its change listed, the rollback folds into that row; alone, it stands as the change, #PR in its meta */
		const both = select(rec, { range: '24h', before: ev.at + 60_000 });
		expect(both.some((r) => r.id === ev.id.slice(3))).toBe(true);
		expect(both.some((r) => r.id === ev.id)).toBe(false);
		expect(ev.pr).not.toBeNull();
		expect(ev.title.startsWith('Rollback')).toBe(false);
		expect(select(rec, { range: '30d' }).some((r) => r.kind === 'rollback')).toBe(false);
		expect(select(rec, { range: '30d' }).some((r) => r.kind === 'manual')).toBe(true);
		expect(select(rec, { range: '30d', events: true }).some((r) => r.kind === 'manual')).toBe(true);
	});
});

import { readCut } from './shipped-ledger';
describe('readCut (R3-UX-08: what an operator types at 3am)', () => {
	const now = new Date(2026, 11, 9, 11, 28).getTime();
	const at = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m).getTime();
	it.each([
		['03:15', at(9, 3, 15)], ['3:15', at(9, 3, 15)], ['0315', at(9, 3, 15)], ['22:00', at(8, 22, 0)], ['3pm', at(8, 15, 0)], ['3:15 am', at(9, 3, 15)],
		['today 03:15', at(9, 3, 15)], ['yesterday 22:00', at(8, 22, 0)], ['Yesterday, 22:00', at(8, 22, 0)],
		['Dec 9, 05:00', at(9, 5, 0)], ['dec 8 23:10', at(8, 23, 10)], ['8 Dec 23:10', at(8, 23, 10)],
		['2026-12-09 03:15', at(9, 3, 15)], ['2026-12-09T03:15', at(9, 3, 15)]
	] as [string, number][])('%s', (t, want) => expect(readCut(t, now)).toBe(want));
	it.each(['', '15', '25:00', '03:61', 'last tuesday', 'Foo 9 03:00', '2026-02-30 03:00'])('rejects %s', (t) => expect(readCut(t, now)).toBeNull());
});

/* ---- r5 ---- */
import { rangeForCut, unrecordedCut, rollbackWord, binWord, type ShipRow } from './shipped-ledger';
describe('shipped ledger r5', () => {
	it('a cut picks the smallest range that holds it and its window (R5-DES-1)', () => {
		expect(rangeForCut(NOW - 2 * HOUR, 6, rec)).toBe('24h');
		expect(rangeForCut(NOW - 20 * HOUR, 6, rec)).toBe('7d');
		expect(rangeForCut(NOW - 4 * DAY, 6, rec)).toBe('7d');
		expect(rangeForCut(NOW - 10 * DAY, 6, rec)).toBe('30d');
		/* before the recording: the widest range that is on */
		expect(rangeForCut(rec.since - DAY, 6, rec)).toBe('30d');
	});
	it('a cut lists every prod deploy up to it whatever the range (R5-DES-1)', () => {
		const cut = NOW - 5 * DAY;
		const rows = select(rec, { range: '24h', before: cut });
		expect(rows.length).toBeGreaterThan(0);
		expect(rows.every((r) => r.at <= cut)).toBe(true);
	});
	it('a cut before or across the start is "not recorded", never a zero (R5-UX-3)', () => {
		expect(unrecordedCut(rec.since - DAY, 6, rec, 0)).toBe(true);
		expect(unrecordedCut(rec.since + 2 * HOUR, 6, rec, 0)).toBe(true);
		expect(unrecordedCut(rec.since + 2 * HOUR, 6, rec, 3)).toBe(false);
		expect(unrecordedCut(NOW - HOUR, 6, rec, 0)).toBe(false);
	});
	it('a rolled-back row says where the rollback falls against the cut (R5-UX-7)', () => {
		const cut = NOW - 3 * HOUR;
		expect(rollbackWord({ rolledBackAt: cut + 20 * 60_000 }, cut)).toBe('Rolled back after the cut');
		expect(rollbackWord({ rolledBackAt: cut - 25 * 60_000 }, cut)).toBe('Rolled back 25m before');
		expect(rollbackWord({ rolledBackAt: null }, cut)).toBeNull();
	});
	it('a bar names its own day in the list\'s words (R6-UX-4)', () => {
		const t = Date.parse('2026-12-03T00:00:00');
		expect(binWord(t, 'day', NOW)).toBe('Thursday · Dec 3');
		expect(binWord(NOW - DAY, 'day', NOW)).toBe('Yesterday');
		expect(binWord(startDay(NOW) + 14 * HOUR, 'hour', NOW)).toBe('Today 14:00');
		expect(binWord(t, 'week', NOW)).toBe('Dec 3 – Dec 9');
	});
	it('a direct commit is a row of the list, a rollback event is not (R5-UX-1)', () => {
		const manual: ShipRow = { id: 'm:abc1234', kind: 'manual', pr: null, sha: 'abc1234', title: 'x', repo: 'x/a', author: 'a', you: false, apps: ['a-api'], far: 'prod', state: 'prod', regions: null, at: NOW - HOUR, mergedAt: NOW - 2 * HOUR, href: '/c' };
		const r2: Recorded = { rows: [manual, { ...manual, id: 'rb:m:abc1234', kind: 'rollback' }], since: rec.since, now: NOW };
		expect(select(r2, { range: '24h' }).map((r) => r.kind)).toEqual(['manual']);
		expect(summary(select(r2, { range: '24h' })).reachedProd).toBe(1);
		expect(select(r2, { range: '24h', events: true }).length).toBe(1);
	});
});

/* ---- r6 ---- */
import { plotFrac, cutOfBar, reached, reachedProd, inProd, cutClock, chainOf } from './shipped-ledger';
const startDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const mk = (o: Partial<ShipRow>): ShipRow => ({ id: 'x#1', kind: 'change', pr: 1, sha: null, title: 't', repo: 'x/a', author: 'a', you: false, apps: ['a-api'], far: 'prod', state: 'prod', regions: null, at: NOW - HOUR, mergedAt: NOW - 2 * HOUR, href: '/c', ...o });
describe('shipped ledger r6', () => {
	it('"in prod" is any prod region, in chips, day headers, stats and the chart (R6-UX-2)', () => {
		const part = mk({ id: 'p#1', state: 'partial', regions: { names: ['eu'], missing: ['us'], of: 2 } });
		const held = mk({ id: 'h#1', far: 'staging', state: 'waiting', runs: false });
		const rb = mk({ id: 'r#1', state: 'rolledback' });
		const r2: Recorded = { rows: [part, held, rb, mk({ id: 'a#1' })], since: rec.since, now: NOW };
		expect(inProd(part)).toBe(true);
		expect(select(r2, { range: '24h', quick: 'prod' }).map((r) => r.id).sort()).toEqual(['a#1', 'p#1']);
		expect(select(r2, { range: '24h', quick: 'notprod' }).map((r) => r.id).sort()).toEqual(['h#1', 'r#1']);
		expect(dayGroups(select(r2, { range: '24h' }), NOW)[0].inProd).toBe(2);
		expect(summary(select(r2, { range: '24h' })).reachedProd).toBe(3);
		const B = buckets(select(r2, { range: '24h' }), '24h', r2);
		expect(B.bars.reduce((n, b) => n + b.n, 0)).toBe(3);
	});
	it('an app with no prod lands at its last env; the team ledger never counts it as prod (R6-UX-1)', () => {
		const cw = mk({ id: 'cw#1', apps: ['cw'], far: 'staging', chain: ['dev', 'staging'] });
		expect(reached(cw, 'staging')).toBe(true);
		expect(reachedProd(cw)).toBe(false);
		expect(inProd(cw, 'staging')).toBe(true);
		expect(chainOf(cw)).toEqual(['dev', 'staging']);
		expect(reachTrack(cw)).toEqual(['done', 'done']);
		expect(reachTrack(mk({ far: 'staging', state: 'waiting', runs: false, chain: ['staging', 'prod'] }))).toEqual(['todo', 'todo']);
	});
	it('the row word is the change page\'s, then the count (R6-UX-3)', () => {
		expect(stateWord(mk({ word: 'Checking \u00b7 2 of 5 regions' }))).toBe('Checking \u00b7 2 of 5 regions');
		expect(stateWord(mk({ word: null }))).toBe('');
		expect(stateWord(mk({ kind: 'rollback', word: 'x' }))).toBe('Rolled back');
	});
	it('bars are local calendar days, the same days as the list; a click cuts at the end of the bar (R6-UX-4)', () => {
		const B = buckets([], '30d', { now: NOW, since: NOW - 40 * DAY });
		expect(B.bars.length).toBe(30);
		expect(B.bars.every((b) => new Date(b.start).getHours() === 0)).toBe(true);
		expect(new Date(B.bars[29].start).getDate()).toBe(new Date(NOW).getDate());
		/* a row at 23:30 on Dec 5 is in the Dec 5 bar, and so in the Dec 5 day group */
		const at = new Date(2026, 11, 5, 23, 30).getTime();
		const rows = [mk({ at })];
		const b2 = buckets(rows, '30d', { now: NOW, since: NOW - 40 * DAY });
		expect(new Date(b2.bars.find((b) => b.n)!.start).getDate()).toBe(5);
		expect(dayGroups(rows, NOW)[0].date).toBe('Dec 5');
		const i = b2.bars.findIndex((b) => b.n);
		const cut = cutOfBar(b2, (i + 0.5) / 30, NOW);
		expect(new Date(cut).getDate()).toBe(5);
		expect(new Date(cut).getHours()).toBe(23);
		/* never past now */
		expect(cutOfBar(b2, 0.999, NOW)).toBe(NOW);
		expect(plotFrac(b2, b2.bars[15].start)).toBeCloseTo(0.5, 5);
	});
	it('under a cut the row time is a clock time, with a date only on another day (R6-DES-1)', () => {
		const cut = new Date(2026, 11, 8, 3, 0).getTime();
		expect(cutClock(new Date(2026, 11, 8, 1, 5).getTime(), cut)).toBe('01:05');
		expect(cutClock(new Date(2026, 11, 7, 23, 40).getTime(), cut)).toBe('Dec 7 23:40');
	});
});

/* ---- r7 ---- */
import { barCut, straddlesStart, afterCut, rolledBackOf } from './shipped-ledger';
describe('shipped ledger r7', () => {
	const now = new Date(2026, 11, 9, 11, 28).getTime();
	const at = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m).getTime();
	it('a bare day is the whole day: its last minute, capped at now (R7-UX-5)', () => {
		expect(readCut('Dec 5', now)).toBe(at(5, 23, 59));
		expect(readCut('yesterday', now)).toBe(at(8, 23, 59));
		expect(readCut('2026-11-19', now)).toBe(new Date(2026, 10, 19, 23, 59).getTime());
		expect(readCut('today', now)).toBe(now);
		expect(readCut('Dec 9', now)).toBe(now);
		expect(readCut('Dec 5 08:00', now)).toBe(at(5, 8, 0));
	});
	it('a click on a bar cuts at its end and carries the bar\'s whole span as the window (R7-DES-2)', () => {
		const day = startDay(at(6, 12, 0));
		const bars = [0, 1, 2].map((i) => ({ n: 1, rb: 0, start: day + i * DAY, end: day + (i + 1) * DAY }));
		const dec6 = barCut({ bars }, 0.1, now + 10 * DAY);
		expect(dec6).toEqual({ cut: day + DAY - 60_000, hours: 24 });
		const today = barCut({ bars: [{ n: 1, rb: 0, start: startDay(now), end: startDay(now) + DAY }] }, 0.5, now);
		expect(today.cut).toBe(now);
		expect(today.hours).toBe(12);
	});
	it('a window that starts before the recording but a cut inside it is a straddle, not "not recorded" (R7-UX-6)', () => {
		const since = at(1, 8, 42);
		expect(straddlesStart(at(1, 9, 0), 6, { since })).toBe(true);
		expect(straddlesStart(at(1, 8, 0), 6, { since })).toBe(false);
		expect(straddlesStart(at(2, 9, 0), 6, { since })).toBe(false);
	});
	it('rolled back means no prod place runs it, or the page\'s history holds a prod rollback (R7-UX-1)', () => {
		expect(rolledBackOf({ state: 'rolledback', rolledBackAt: null })).toBe(true);
		expect(rolledBackOf({ state: 'deploying', rolledBackAt: now })).toBe(true);
		expect(rolledBackOf({ state: 'prod', rolledBackAt: null })).toBe(false);
	});
	it('"after the cut" counts the scope it is given (R7-UX-2)', () => {
		const rows = [mk({ id: 'a#1', repo: 'a', at: now }), mk({ id: 'b#1', repo: 'b', at: now })];
		const r: Recorded = { rows, since: rec.since, now };
		expect(afterCut(r, now - HOUR, () => true)).toBe(2);
		expect(afterCut(r, now - HOUR, (x) => x.repo === 'a')).toBe(1);
	});
	it('the rolled-back chip, the stats and the chart cap count the same rows (R7-UX-1)', () => {
		const rb = mk({ id: 'r#1', state: 'prod', rolledBackAt: now - HOUR, at: now - 2 * HOUR });
		const r: Recorded = { rows: [rb, mk({ id: 'a#1', at: now - HOUR })], since: rec.since, now };
		expect(select(r, { range: '24h', quick: 'rolledback' }).map((x) => x.id)).toEqual(['r#1']);
		expect(summary(select(r, { range: '24h' })).rolledBack).toBe(1);
		expect(buckets(select(r, { range: '24h' }), '24h', r).bars.reduce((n, b) => n + b.rb, 0)).toBe(1);
	});
});

/* ---- r8 ---- */
import { readDayCut, readCut as readCutR8 } from './shipped-ledger';
describe('a typed bare day is the whole day, like a click on its bar (R8-DES-1)', () => {
	const now = new Date(2026, 11, 9, 15, 0).getTime();
	it.each(['Dec 6', 'dec 6', '6 Dec', '2026-12-06', 'yesterday'])('"%s" cuts at the end of the day over 24 hours', (t) => {
		const d = readDayCut(t, now)!;
		expect(d).toBeTruthy();
		const day = new Date(d.cut);
		expect([day.getHours(), day.getMinutes()]).toEqual([23, 59]);
		expect(d.hours).toBe(24);
		expect(readCutR8(t, now)).toBe(d.cut);
	});
	it('today is cut at now, over the hours since midnight', () => {
		const d = readDayCut('today', now)!;
		expect(d.cut).toBe(now);
		expect(d.hours).toBe(15);
	});
	it('a time is not a day', () => {
		expect(readDayCut('03:15', now)).toBeNull();
		expect(readDayCut('Dec 6 03:15', now)).toBeNull();
	});
});
