import { describe, it, expect } from 'vitest';
import { whyEnvs } from './why-model';
import { environmentsPipeline } from './pipeline';
import { stageSummaries } from './stage-model';

describe('whyEnvs: the environment as an object', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const E = whyEnvs(hs);
		it(`${hs}: one block per env, in flow order, agreeing with the pipeline's stages`, () => {
			const S = stageSummaries(environmentsPipeline(hs));
			expect(E.map((e) => e.tier)).toEqual(S.map((s) => s.tier));
			for (const e of E) {
				const s = S.find((x) => x.tier === e.tier)!;
				/* the same apps, the same adverse tallies, the same worst mark */
				expect(e.total).toBe(s.total);
				expect(e.tallies.map((t) => t.text)).toEqual(s.tallies.map((t) => t.text));
			}
		});
		it(`${hs}: waiting to enter comes from the previous env; the first env has none`, () => {
			expect(E[0].prev).toBeNull();
			expect(E[0].waiting).toEqual([]);
			for (const e of E.slice(1)) expect(e.prev).toBe(E[E.indexOf(e) - 1].tier);
		});
		it(`${hs}: prod's waves are sub-steps in order, each place in one wave`, () => {
			const prod = E.find((e) => e.tier === 'prod');
			if (!prod || !prod.waves.length) return;
			expect(prod.waves.map((w) => w.wave)).toEqual([...prod.waves.map((w) => w.wave)].sort((a, b) => a - b));
			expect(prod.waves.flatMap((w) => w.places).length).toBe(prod.places.length);
		});
		it(`${hs}: a place counts its apps; a held or failing app is never dropped from its place's tallies`, () => {
			for (const e of E) for (const p of e.places) {
				const n = p.parts.failing + p.parts.held + p.parts.rolledBack + p.parts.moving + p.parts.healthy;
				expect(n).toBe(p.total);
				if (p.parts.failing) expect(p.tallies.some((t) => t.kind === 'failing' || t.kind === 'recovered')).toBe(true);
			}
		});
	}
});
