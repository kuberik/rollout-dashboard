import { describe, it, expect } from 'vitest';
import { changes, historyOfChange, type HomeState, type TChange } from '../data';
import { classified, heldPlacesOf } from './detail-model';
import { whereOf, journeyOf, MAX_APPS, MAX_PILL_MARKS, FULL_APPS, stateCounts } from './where-model';

/** change-page-why: "Where it runs" and the Journey read the page's ONE place classification; they never say a held or failing place is Deployed. */
const SC: HomeState[] = ['incident', 'calm', 'quiet'];
const all = (sc: HomeState) => (changes(sc, { rolledBackLands: true }) as unknown as { items: TChange[] }).items;

const IN_FLIGHT_OR_ADVERSE = ['failed', 'stuck', 'rolledBack', 'held', 'approval', 'deploying', 'checking', 'paused'];

describe('where it runs', () => {
	it('every held place of the change reads Held (a pill mark, and a place row when the change ships as few apps), never Deployed', () => {
		let n = 0;
		for (const sc of SC)
			for (const c of all(sc)) {
				const w = whereOf(c, sc);
				const { places } = classified(c, sc);
				for (const p of heldPlacesOf(places)) {
					const app = w.all.find((a) => a.app === p.app)!;
					const pill = app.pills.find((x) => x.tier === p.tier)!;
					n++;
					expect(pill.marks.some((m) => m.mark === 'held'), `${sc} ${c.refLabel} ${p.href}`).toBe(true);
					const row = app.rows.find((r) => r.href === p.href);
					if (w.total <= FULL_APPS) expect(row?.word, `${sc} ${c.refLabel} ${p.href}`).toBe('Held');
					if (row) expect(row.word).not.toBe('Deployed');
				}
				for (const p of places.filter((x) => x.kind === 'failed')) {
					const row = w.all.find((a) => a.app === p.app)!.rows.find((r) => r.href === p.href);
					if (row) expect(row.word, `${sc} ${c.refLabel}`).toMatch(/^Fail/);
				}
			}
		expect(n).toBeGreaterThan(0);
	});
	it('the words are the product vocabulary, neutral, one word per state', () => {
		const rowWords = new Set(['Held', 'Waiting', 'Needs your approval', 'Waiting for approval', 'Failing', 'Failed', 'Rolled back']);
		const pillWords = new Set(['Checking', 'Deploying', 'Paused', 'Held', 'Waiting', 'Failing', 'Failed', 'Stuck', 'Rolled back']);
		for (const sc of SC)
			for (const c of all(sc))
				for (const a of whereOf(c, sc).all) {
					for (const r of a.rows) expect(rowWords.has(r.word), r.word).toBe(true);
					for (const p of a.pills) if (p.word) expect(pillWords.has(p.word), p.word).toBe(true);
					for (const p of a.pills) if (p.state === 'rest' || p.state === 'none') expect(p.word).toBeNull();
				}
	});
	it('every app has one mark; a tier of more than MAX_PILL_MARKS places draws one mark per distinct state with its count', () => {
		for (const sc of SC)
			for (const c of all(sc))
				for (const a of whereOf(c, sc).all) {
					expect(a.mark).toBeTruthy();
					for (const p of a.pills) {
						expect(p.marks.length).toBeGreaterThan(0);
						if (p.places > MAX_PILL_MARKS && p.reached) {
							expect(p.marks.length).toBeLessThanOrEqual(p.places);
							expect(p.marks.reduce((s, m) => s + (m.n ?? 0), 0)).toBe(p.places);
						}
						if (p.places <= MAX_PILL_MARKS) for (const m of p.marks) expect(m.n).toBeNull();
					}
				}
	});
	it('is bounded: MAX_APPS app rows (failing, held and rolled-back apps always ahead of the cap), the rest ONE "+N more" row', () => {
		for (const sc of SC)
			for (const c of all(sc)) {
				const w = whereOf(c, sc);
				if (w.total <= FULL_APPS) { expect(w.aggregates).toEqual([]); continue; }
				const pri = w.apps.filter((a) => ['failed', 'stuck', 'held', 'rolledBack'].includes(a.state)).length;
				expect(w.apps.length).toBeLessThanOrEqual(Math.max(MAX_APPS, pri));
				expect(w.aggregates.filter((g) => g.kind === 'more').length).toBeLessThanOrEqual(1);
				expect(w.aggregates.filter((g) => g.kind === 'rest').length).toBeLessThanOrEqual(1);
				/* every failing, held or rolled-back app is a row, never behind +N more */
				for (const g of w.aggregates) for (const s of Object.keys(g.states)) expect(['failed', 'stuck', 'held', 'rolledBack'], `${sc} ${c.refLabel}`).not.toContain(s);
			}
	});
	it('only an app that runs the change healthily in EVERY place folds into "Deployed everywhere"', () => {
		let n = 0;
		for (const sc of SC)
			for (const c of all(sc)) {
				const w = whereOf(c, sc);
				for (const g of w.aggregates.filter((x) => x.kind === 'rest'))
					for (const name of g.apps) {
						n++;
						const a = w.all.find((x) => x.app === name)!;
						expect(a.state, `${sc} ${c.refLabel} ${name}`).toBe('rest');
						for (const p of a.pills) { expect(p.reached).toBe(true); expect(p.state).toBe('rest'); }
					}
			}
		void n;
	});
	it('the fold never hides an adverse or in-flight app: shown + aggregate counts equal the app count, state by state', () => {
		for (const sc of SC)
			for (const c of all(sc)) {
				const w = whereOf(c, sc);
				const got = stateCounts(w, true), want = stateCounts(w, false);
				for (const [s, n] of want) expect(got.get(s) ?? 0, `${sc} ${c.refLabel} ${s}`).toBe(n);
				expect([...got.values()].reduce((a, b) => a + b, 0)).toBe(w.total);
				for (const s of IN_FLIGHT_OR_ADVERSE) expect(got.get(s) ?? 0).toBe(want.get(s) ?? 0);
			}
	});
	it('place rows exist only for places that need a person, and only when the change ships as at most FULL_APPS apps', () => {
		for (const sc of SC)
			for (const c of all(sc)) {
				const w = whereOf(c, sc);
				for (const a of w.all) {
					if (w.total > FULL_APPS) expect(a.rows).toEqual([]);
					for (const r of a.rows) expect(['failed', 'stuck', 'held', 'approval', 'rolledBack']).toContain(r.state);
				}
			}
	});
	it('a build id every app shares is printed once (the header), never on a row', () => {
		for (const sc of SC)
			for (const c of all(sc)) {
				const w = whereOf(c, sc);
				if (w.sharedBuild) for (const a of w.all) { expect(a.build).toBeNull(); for (const p of a.pills) expect(p.build).toBeNull(); }
			}
	});
});

describe('journey', () => {
	it('is four milestones whatever the change, and Merged is always done', () => {
		for (const sc of SC)
			for (const c of all(sc)) {
				const j = journeyOf(c, sc);
				expect(j.map((s) => s.key)).toEqual(['merged', 'built', 'first', 'prod']);
				expect(j[0].mark).toBe('done');
			}
	});
	it('a milestone is a green check only if it succeeded: a first deploy that failed never reads done', () => {
		let failedFirst = 0, doneFirst = 0;
		for (const sc of SC)
			for (const c of all(sc)) {
				const h0 = [...historyOfChange(c, sc)].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];
				const first = journeyOf(c, sc)[2];
				if (!h0) { expect(first.mark, `${sc} ${c.refLabel}`).toBe('pending'); continue; }
				if (h0.outcome === 'Failed') { failedFirst++; expect(first.mark, `${sc} ${c.refLabel}`).toBe('failed'); }
				if (h0.outcome === 'Succeeded') { doneFirst++; expect(first.mark).toBe('done'); }
			}
		expect(doneFirst).toBeGreaterThan(0);
		void failedFirst;
	});
	it('production is done only when no prod place of any app waits, fails or was rolled back; its fact is one state word, none when done', () => {
		for (const sc of SC)
			for (const c of all(sc)) {
				const prod = journeyOf(c, sc)[3];
				const w = whereOf(c, sc);
				const prodPills = w.all.flatMap((a) => a.pills.filter((p) => p.tier === 'prod'));
				if (prod.mark === 'done') {
					expect(prod.fact).toBeNull();
					for (const p of prodPills) expect(p.state, `${sc} ${c.refLabel}`).toBe('rest');
				}
				if (prodPills.some((p) => p.state === 'failed')) expect(prod.mark).toBe('failed');
				if (prod.fact) expect(prod.fact).not.toMatch(/\d/);
			}
	});
});
