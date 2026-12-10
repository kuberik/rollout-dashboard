import { afterAll, describe, expect, it } from 'vitest';
import { recordedFromFleet, historyStarts, pinHistoryStart } from './shipped-fleet';
import { changes, NOW } from './data';
import { findChange } from './change/detail-model';
import { select, summary, reachedProd, DAY } from './shipped-ledger';

/* the mock's histories are shallow (hours, for most apps), so the tests that need a long ledger pin a 30-day window explicitly; the page never does */
pinHistoryStart(NOW.getTime() - 30 * DAY); /* at collection time: the describes below build their ledger when they are read */
afterAll(() => pinHistoryStart(null));
const deep = () => recordedFromFleet('incident');

describe('the ledger is derived from the fleet fixture (R5-UX-4, R5-UX-6)', () => {
	const rec = deep();
	it('every row opens a change page: same address shape as In flight, never "does not exist"', () => {
		const rows = rec.rows.filter((r) => r.kind !== 'rollback');
		expect(rows.length).toBeGreaterThan(20);
		for (const r of rows) {
			expect(r.href).toMatch(/^\/changes\/github\.com\/[^/]+\/[^/]+\/(pull\/\d+|[0-9a-f]{7,40})$/);
			expect(findChange(r.href.replace(/^\/changes\//, ''), 'incident'), r.href).not.toBeNull();
		}
	}, 30_000);
	it('In flight\'s changes that landed in the last 24h are rows of the ledger, in the same place', () => {
		const items = changes('incident').items.filter((i) => i.group === 'landed' && !i.rolledBack && i.reach === 'prod' && Date.parse(i.since ?? '') > rec.now - DAY);
		expect(items.length).toBeGreaterThan(0);
		for (const i of items) {
			const row = rec.rows.find((r) => r.href === i.changeHref && r.kind !== 'rollback');
			expect(row, i.title).toBeTruthy();
			expect(reachedProd(row!), i.title).toBe(true);
		}
	});
	it('the ledger counts every prod change once: the team ledger and an app History agree', () => {
		const all = select(rec, { range: '30d' });
		expect(new Set(all.map((r) => r.id)).size).toBe(all.length);
		for (const app of new Set(all.map((r) => r.apps[0]))) {
			const own = select(rec, { range: '30d', app, events: true });
			expect(summary(own).reachedProd).toBe(all.filter((r) => r.apps.includes(app) && reachedProd(r)).length);
		}
	});
});

/* ---- r6: each row speaks with the change page ---- */
import { classified, statementOf } from './change/detail-model';
import { stateWord } from './shipped-ledger';
describe('the ledger row agrees with the change page (R6-UX-1, R6-UX-3)', () => {
	const rec = deep();
	const fresh = rec.rows.filter((r) => r.kind === 'change' && rec.now - r.at < 9 * DAY);
	it('draws the app\'s own chain, and the furthest env is one it has', () => {
		for (const r of fresh) { expect(r.chain!.length, r.id).toBeGreaterThan(0); expect(r.chain, r.id).toContain(r.far); }
		const cw = rec.rows.find((r) => r.apps[0] === 'checkout-worker' && r.kind !== 'rollback');
		expect(cw!.chain).toEqual(['dev', 'staging']);
		expect(rec.rows.some((r) => r.chain!.includes('test'))).toBe(true);
	});
	it('a held or approval-waiting change says what the page banner says; a landed one says no state', () => {
		for (const r of fresh) {
			const c = findChange(r.href.replace(/^\/changes\//, ''), 'incident')!;
			const { all, places } = classified(c, 'incident');
			const st = statementOf(c, places, all);
			const w = stateWord(r);
			if (st.kind === 'held') expect(w, r.id).toMatch(/^Held/);
			if (st.kind === 'waiting') expect(w, r.id).toMatch(/^Waiting/);
			if (st.kind === 'failed') expect(w, r.id).toMatch(/^Fail/);
			if (st.kind === 'landed' && !r.appsOf && r.state !== 'partial' && !/^(Checking|Deploying)/.test(w)) expect(w, r.id).toBe('');
		}
	}, 30_000);
	it('a change that ships as several apps says "N of M apps"', () => {
		const multi = rec.rows.find((r) => r.apps.length > 1 && r.appsOf);
		if (multi) expect(stateWord(multi)).toMatch(/\d of \d apps/);
	});
});

/* ---- r7: one rollback truth, one word for a change nothing runs ---- */
import { historyOfChange } from './data';
import { NOT_DEPLOYED } from './shipped-fleet';
import { rolledBackOf, stateWord as sw } from './shipped-ledger';
describe('the ledger and the change page tell one rollback story (R7-UX-1)', () => {
	const rec = deep();
	const rows = rec.rows.filter((r) => r.kind !== 'rollback');
	const prodBacks = (r: (typeof rows)[number]) => { const c = findChange(r.href.replace(/^\/changes\//, ''), 'incident')!; return historyOfChange(c, 'incident').filter((h) => h.kind === 'rollback' && /prod/i.test(h.place)); };
	it('a row is rolled back exactly when the change page\'s own history holds a prod rollback of it', () => {
		for (const r of rows) expect(rolledBackOf(r), r.id).toBe(prodBacks(r).length > 0 || r.state === 'rolledback');
	}, 60_000);
	it('every rolled-back row\'s change page has the rollback in its history (the unit fixture holds none; the mock server holds four)', () => {
		const rb = rows.filter(rolledBackOf);
		for (const r of rb) expect(prodBacks(r).length > 0 || r.state === 'rolledback', r.id).toBe(true);
	}, 60_000);
	it('the synthetic tail invents no rollback: every rollback event row belongs to a change the page rolled back', () => {
		const ids = new Set(rows.filter(rolledBackOf).map((r) => r.id));
		for (const e of rec.rows.filter((r) => r.kind === 'rollback')) expect(ids.has(e.id.slice(3)), e.id).toBe(true);
	});
	it('a change nothing runs and nothing holds says one word and never a tag over an empty stop (R7-UX-4)', () => {
		const idle = rows.filter((r) => r.runs === false && sw(r) === NOT_DEPLOYED);
		for (const r of idle) { expect(r.state, r.id).toBe('waiting'); expect(r.far, r.id).toBe(r.chain![0]); }
		for (const r of rows.filter((x) => x.runs === false && x.state === 'waiting')) expect(sw(r) !== '', r.id).toBe(true);
	});
});

/* ---- r8 ---- */
describe('a change that returned to prod after a rollback (R8-DES-2)', () => {
	const rec = deep();
	it('is placed and timed after its rollback, and keeps the rolled-back fact', () => {
		for (const r of rec.rows.filter((x) => x.kind === 'change' && x.state !== 'rolledback' && x.rolledBackAt != null && x.far === 'prod' && x.runs !== false)) {
			expect(r.at, r.id).toBeGreaterThan(r.rolledBackAt!);
		}
	});
});

describe('History starts per app', () => {
	const pl = (app: string, ...ts: number[]) => ({ app, hist: ts.map((t) => ({ at: t })) });
	it('an app starts at the latest of its places\' oldest kept deploys', () => {
		const h = historyStarts([pl('a', 100, 500), pl('a', 300, 400), pl('a', 50)], 1000);
		expect(h.byApp).toEqual({ a: 300 });
	});
	it('one busy app does not cut the others short: the fleet starts at the earliest app', () => {
		const h = historyStarts([pl('a', 900), pl('b', 100, 200), pl('c', 400)], 1000);
		expect(h.byApp).toEqual({ a: 900, b: 100, c: 400 });
		expect(h.since).toBe(100);
		expect(h.partial).toBe(true);
	});
	it('ignores a place with no history; an app with none has no start', () => {
		const h = historyStarts([pl('a'), pl('a', 200, 900), pl('b')], 1000);
		expect(h.byApp).toEqual({ a: 200 });
		expect(h.partial).toBe(false);
	});
	it('starts now when no place has history', () => {
		expect(historyStarts([pl('a')], 1000).since).toBe(1000);
		expect(historyStarts([], 1000).since).toBe(1000);
	});
	it('the fleet ledger lists a row only when its lead app\'s history covers it', () => {
		pinHistoryStart(null);
		const rec = recordedFromFleet('incident');
		expect(rec.rows.every((r) => r.at >= (rec.appSince?.[r.apps[0]] ?? -Infinity))).toBe(true);
		expect(rec.since).toBe(Math.min(...Object.values(rec.appSince!)));
	});
});
