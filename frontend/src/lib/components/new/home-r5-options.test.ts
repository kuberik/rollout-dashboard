import { it, expect } from 'vitest';
import { homePage, oneWave } from './home-page';

/* r5-home (2026-11-30): the Home options draw the Fleet rows' wave words ("[PROD] wave N of M · <state>") and the change a row moves or holds. */
it('oneWave: a row says a wave only when every place sits in the same wave of one multi-wave tier', () => {
	const p = (...t: string[]) => t.map((tier) => ({ tier }));
	expect(oneWave([{ n: 1, m: 2 }], p('prod'))).toEqual({ n: 1, m: 2 });
	expect(oneWave([{ n: 1, m: 2 }, { n: 1, m: 2 }], p('prod', 'prod'))).toEqual({ n: 1, m: 2 });
	expect(oneWave([{ n: 1, m: 2 }, { n: 2, m: 2 }], p('prod', 'prod'))).toBeNull(); /* spans waves */
	expect(oneWave([{ n: 1, m: 2 }, null], p('prod', 'prod'))).toBeNull(); /* one place unknown */
	expect(oneWave([{ n: 1, m: 2 }, { n: 1, m: 2 }], p('dev', 'prod'))).toBeNull(); /* spans tiers */
	expect(oneWave(undefined, p('prod'))).toBeNull();
	expect(oneWave([], [])).toBeNull();
});
it('incident: Fleet rows carry a wave only for one tier, the change title with a display name, and a since', () => {
	const P = homePage('incident');
	for (const t of P.fleet.trouble) {
		if (t.wave) {
			expect(new Set(t.places.map((p) => p.tier)).size).toBe(1);
			expect(t.wave.n).toBeLessThanOrEqual(t.wave.m);
			expect(t.wave.m).toBeGreaterThan(1);
		}
		if (t.change?.person) expect(t.change.person).not.toMatch(/^danielreed$/i);
	}
	expect(P.fleet.trouble.some((t) => t.change?.title)).toBe(true);
});
