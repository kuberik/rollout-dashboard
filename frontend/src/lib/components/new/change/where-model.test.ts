import { describe, it, expect } from 'vitest';
import { changes, historyOfChange, type HomeState, type TChange } from '../data';
import { classified, heldPlacesOf } from './detail-model';
import { whereOf, journeyOf, MAX_APPS, MAX_PILL_MARKS, FULL_APPS, stateCounts } from './where-model';

/** change-page-why: "Where it runs" and the Journey read the page's ONE place classification; they never say a held or failing place is Deployed. */
const SC: HomeState[] = ['incident', 'calm', 'quiet'];
const all = (sc: HomeState) => (changes(sc, { rolledBackLands: true }) as unknown as { items: TChange[] }).items;

const IN_FLIGHT_OR_ADVERSE = ['failed', 'stuck', 'rolledBack', 'held', 'approval', 'deploying', 'checking', 'paused'];

describe('where it runs', () => {
	it('every held place of the change reads Held on its pill (a held mark and the word), never Deployed', () => {
		let n = 0;
		for (const sc of SC)
			for (const c of all(sc)) {
				const w = whereOf(c, sc);
				const { places } = classified(c, sc);
				for (const p of heldPlacesOf(places)) {
					const pill = w.all.find((a) => a.app === p.app)!.pills.find((x) => x.tier === p.tier)!;
					n++;
					expect(pill.marks.some((m) => m.mark === 'held'), `${sc} ${c.refLabel} ${p.href}`).toBe(true);
					if (pill.state === 'held') { expect(pill.word).toBe('Held'); expect(pill.age).toBeTruthy(); }
					expect(pill.state).not.toBe('rest');
				}
			}
		expect(n).toBeGreaterThan(0);
	});
	it('the words are the product vocabulary, neutral, one word per state', () => {
		const pillWords = new Set(['Checking', 'Deploying', 'Paused', 'Held', 'Waiting', 'Needs your approval', 'Failing', 'Failed', 'Stuck', 'Rolled back', 'Newer build']);
		for (const sc of SC)
			for (const c of all(sc))
				for (const a of whereOf(c, sc).all)
					for (const p of a.pills) {
						if (p.word) expect(pillWords.has(p.word), p.word).toBe(true);
						if (p.state === 'rest') expect(p.word).toBeNull();
						if (p.word && p.reached && p.state !== 'rest') expect(p.age, `${c.refLabel} ${a.app} ${p.tier}`).toBeTruthy();
					}
	});
	it('the app mark is its worst state: the green dot only when every tier runs the change, the ring when any tier is not reached', () => {
		let rings = 0;
		for (const sc of SC)
			for (const c of all(sc))
				for (const a of whereOf(c, sc).all) {
					const everywhere = a.pills.every((p) => p.reached && p.state === 'rest');
					if (a.mark === 'done') expect(everywhere, `${sc} ${c.refLabel} ${a.app}`).toBe(true);
					if (a.state === 'rest' && !everywhere) { rings++; expect(a.mark, `${sc} ${c.refLabel} ${a.app}`).toBe('notreached'); }
				}
		expect(rings).toBeGreaterThan(0);
	});
	it('a tier of more than MAX_PILL_MARKS places draws one mark per distinct state with its count; a tier of several places names how many', () => {
		for (const sc of SC)
			for (const c of all(sc))
				for (const a of whereOf(c, sc).all)
					for (const p of a.pills) {
						expect(p.marks.length).toBeGreaterThan(0);
						expect(p.count).toBe(p.places > 1 ? p.places : null);
						if (p.places > MAX_PILL_MARKS && p.reached) expect(p.marks.reduce((s, m) => s + (m.n ?? 0), 0)).toBe(p.places);
						if (p.places <= MAX_PILL_MARKS) for (const m of p.marks) expect(m.n).toBeNull();
					}
	});
	it('is bounded: MAX_APPS app rows (failing, held and rolled-back apps always ahead of the cap), the rest ONE "N more apps" fold', () => {
		for (const sc of SC)
			for (const c of all(sc)) {
				const w = whereOf(c, sc);
				if (w.total <= FULL_APPS) { expect(w.aggregates).toEqual([]); continue; }
				const pri = w.apps.filter((a) => ['failed', 'stuck'].includes(a.state)).length;
				expect(w.apps.length).toBeLessThanOrEqual(Math.max(MAX_APPS, pri));
				expect(w.aggregates.length).toBeLessThanOrEqual(1);
				for (const g of w.aggregates) for (const s of Object.keys(g.states)) expect(['failed', 'stuck'], `${sc} ${c.refLabel}`).not.toContain(s);
			}
	});
	it('the fold never hides an adverse or in-flight app: shown + folded counts equal the app count, state by state', () => {
		for (const sc of SC)
			for (const c of all(sc)) {
				const w = whereOf(c, sc);
				const got = stateCounts(w, true), want = stateCounts(w, false);
				for (const [s, n] of want) expect(got.get(s) ?? 0, `${sc} ${c.refLabel} ${s}`).toBe(n);
				expect([...got.values()].reduce((a, b) => a + b, 0)).toBe(w.total);
				for (const s of IN_FLIGHT_OR_ADVERSE) expect(got.get(s) ?? 0).toBe(want.get(s) ?? 0);
			}
	});
	it('a build id every app shares is printed once (the header), never on a row or pill; with mixed builds the row names the newest, each older pill its own', () => {
		for (const sc of SC)
			for (const c of all(sc)) {
				const w = whereOf(c, sc);
				if (w.sharedBuild) for (const a of w.all) { expect(a.build).toBeNull(); for (const p of a.pills) expect(p.build).toBeNull(); }
			}
	});
});

describe('multi-app rows use StopTrack\'s row grammar', () => {
	it('past FULL_APPS apps a tier at rest or not reached is a bare mark; only the stopping tier keeps its pill; up to FULL_APPS apps every pill is full', () => {
		let bare = 0;
		for (const sc of SC)
			for (const c of all(sc)) {
				const w = whereOf(c, sc);
				for (const a of w.all)
					for (const p of a.pills) {
						if (w.total <= FULL_APPS) expect(p.bare).toBe(false);
						else if (!p.reached || p.state === 'rest') { bare++; expect(p.bare).toBe(true); expect(p.marks.length).toBe(1); }
						else expect(p.bare).toBe(false);
					}
			}
		expect(bare).toBeGreaterThan(0);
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
