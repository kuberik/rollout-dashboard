import { describe, it, expect } from 'vitest';
import { changes, type HomeState, type TChange } from '../data';
import { classified, heldPlacesOf } from './detail-model';
import { whereOf, journeyOf, FOLD_TIER, MAX_APPS } from './where-model';

/** change-page-why: "Where it runs" and the Journey read the page's ONE place classification; they never say a held or failing place is Deployed. */
const SC: HomeState[] = ['incident', 'calm', 'quiet'];
const all = (sc: HomeState) => (changes(sc) as unknown as { items: TChange[] }).items;

describe('where it runs', () => {
	it('every held place of the change is a Held row, and no held or failed place reads Deployed', () => {
		let n = 0;
		for (const sc of SC)
			for (const c of all(sc)) {
				const w = whereOf(c, sc);
				const rows = w.apps.flatMap((a) => a.rows);
				const { places } = classified(c, sc);
				for (const p of heldPlacesOf(places)) {
					const r = rows.find((x) => x.href === p.href);
					if (!r) continue; /* folded past MAX_APPS */
					n++;
					expect(r.word, `${sc} ${c.refLabel} ${p.href}`).toBe('Held');
				}
				for (const p of places.filter((x) => x.kind === 'failed')) {
					const r = rows.find((x) => x.href === p.href);
					if (r) expect(r.word, `${sc} ${c.refLabel}`).toMatch(/^Fail/);
				}
			}
		expect(n).toBeGreaterThan(0);
	});
	it('the words are the product vocabulary, neutral, one word per state', () => {
		const ok = new Set(['Deployed', 'Checking', 'Deploying', 'Paused', 'Held', 'Waiting', 'Needs your approval', 'Waiting for approval', 'Failing', 'Failed', 'Rolled back', 'Not reached']);
		for (const sc of SC) for (const c of all(sc)) for (const r of whereOf(c, sc).apps.flatMap((a) => a.rows)) expect(ok.has(r.word), r.word).toBe(true);
	});
	it('is bounded: a resting tier folds past FOLD_TIER places, and at most MAX_APPS apps are drawn', () => {
		for (const sc of SC)
			for (const c of all(sc)) {
				const w = whereOf(c, sc);
				expect(w.apps.length).toBeLessThanOrEqual(MAX_APPS);
				for (const a of w.apps)
					for (const t of new Set(a.rows.map((r) => r.tier))) {
						const rest = a.rows.filter((r) => r.tier === t && r.state === 'rest' && !r.count);
						expect(rest.length, `${c.refLabel} ${a.app} ${t}`).toBeLessThanOrEqual(FOLD_TIER);
					}
			}
	});
	it('the journey is four milestones whatever the change, and Merged is always done', () => {
		for (const sc of SC)
			for (const c of all(sc)) {
				const j = journeyOf(c, sc);
				expect(j.map((s) => s.key)).toEqual(['merged', 'built', 'first', 'prod']);
				expect(j[0].mark).toBe('done');
			}
	});
});
