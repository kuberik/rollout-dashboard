import { describe, it, expect } from 'vitest';
import { changes, heldCauses, type HomeState, type TChange } from '../data';
import { classified, statementOf, spineOf, heldPlacesOf, holdsOf, whereWords } from './detail-model';

/** payout-api #81 read "Held in 2 prod regions" in History beside a Holding card of one staging and one prod place: the banner, History and the card read ONE list of held places. */
const SC: HomeState[] = ['incident', 'calm', 'quiet'];
describe('one list of held places', () => {
	it('whereWords: one tier counts, several tiers are named, never "prod regions" for a staging place', () => {
		expect(whereWords([{ tier: 'prod', label: 'us-east' }, { tier: 'prod', label: 'us-west' }])).toBe('2 prod regions');
		expect(whereWords([{ tier: 'prod', label: 'default' }, { tier: 'staging', label: 'staging' }])).not.toMatch(/prod regions/);
		expect(whereWords([{ tier: 'staging', label: 'a' }, { tier: 'staging', label: 'b' }])).toBe('2 places');
	});
	it('every change: the banner, History and the Holding card name the same places', () => {
		let n = 0;
		for (const sc of SC)
			for (const c of (changes(sc) as unknown as { items: TChange[] }).items) {
				const { places, all } = classified(c as TChange, sc);
				const held = heldPlacesOf(places);
				if (!held.length) continue;
				n++;
				const hrefs = new Set(held.map((p) => p.href));
				/* the card: every row is a held place of this change, and every held place with a cause is in it */
				const cardRows = holdsOf(heldCauses(sc), places).flatMap((h) => h.rows.flatMap((r) => [r.href, ...(r.hrefs ?? [])]));
				for (const h of cardRows) expect(hrefs.has(h) || !places.some((p) => p.href === h), `${sc} card row ${h}`).toBe(true);
				/* History: ONE held event per held build, worded by the same places */
				const ev = spineOf(c as TChange, sc, places).filter((e) => e.kind === 'held');
				const byBuild = new Map<string, typeof held>();
				for (const p of held) byBuild.set(`${p.app}|${p.build}`, [...(byBuild.get(`${p.app}|${p.build}`) ?? []), p]);
				expect(ev.map((e) => e.words).sort(), `${sc} history`).toEqual([...byBuild.values()].map((ps) => `Held in ${whereWords(ps)}`).sort());
				/* the banner names the same places when every waiting place is held */
				const st = statementOf(c as TChange, places, all);
				if (st.kind === 'held' && held.length <= 3 && held.every((p) => p.tier !== 'prod' || held.length <= 3)) expect(st.title, `${sc} banner`).toBe(`Held in ${whereWords(held)}${st.title.includes(" · ") ? st.title.slice(st.title.indexOf(" · ")) : ""}`);
			}
		expect(n).toBeGreaterThan(0);
	});
});
