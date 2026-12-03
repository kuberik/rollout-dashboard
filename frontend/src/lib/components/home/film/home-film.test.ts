import { describe, it, expect } from 'vitest';
import { trackOf, homeFilm, lanesOf, askUrgency, askRank, meterOf } from './home-film';
import { homePage } from '$lib/components/new/home-page';
import { STATE_WORD } from '$lib/view-models/app-state-word';
import { approvalWord, failedWord } from '$lib/components/new/state-words';
import { needsRollup, tracksRollup } from './rollups';

const kinds = (t: ReturnType<typeof trackOf>) => t.stops.map((s) => `${s.tier}:${s.kind}:${s.mark}`);

describe('trackOf: where one change is on its environments', () => {
	it('a deploying change is HERE at its column, done before, ahead after', () => {
		const t = trackOf(['dev', 'staging', 'prod'], 'staging', 'deploying');
		expect(kinds(t)).toEqual(['dev:done:done', 'staging:here:deploying', 'prod:next:notreached']);
		expect(t.gateAfter).toBeNull();
	});
	it('a healthy change resting at staging is still HERE (named), with the done dot', () => {
		expect(kinds(trackOf(['dev', 'staging', 'prod'], 'staging', 'healthy'))).toEqual(['dev:done:done', 'staging:here:done', 'prod:next:notreached']);
	});
	it('a WAITING change reached its column; the gate sits on the line after it, never on a place', () => {
		const t = trackOf(['dev', 'staging', 'prod'], 'staging', 'approval-yours');
		expect(kinds(t)).toEqual(['dev:done:done', 'staging:done:done', 'prod:next:notreached']);
		expect(t.gateAfter).toBe(1);
		expect(t.gateMark).toBe('approval-yours');
	});
	it('a change held before its first environment carries the gate before the first stop', () => {
		const t = trackOf(['dev', 'prod'], 'merged', 'held');
		expect(t.gateAfter).toBe(-1);
		expect(kinds(t)).toEqual(['dev:next:notreached', 'prod:next:notreached']);
	});
	it('a failing change is HERE in failed; tiers come in promotion order whatever the input order', () => {
		expect(kinds(trackOf(['prod', 'dev', 'staging'], 'prod', 'failed'))).toEqual(['dev:done:done', 'staging:done:done', 'prod:here:failed']);
	});
});

describe('homeFilm: the same facts homePage draws, reshaped', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const F = homeFilm(hs);
		const P = homePage(hs);
		it(`${hs}: one need per ask, same keys, same order`, () => {
			expect(F.needs.map((n) => n.key)).toEqual(P.asks.map((a) => a.key));
			expect(F.calm).toBe(P.calm);
		});
		it(`${hs}: a change that an ask already carries is not repeated under Your changes`, () => {
			const askApps = new Set(P.asks.map((a) => a.key));
			for (const t of F.tracks) expect(askApps.has(t.key)).toBe(false);
		});
		it(`${hs}: every state word is the product's own (app-state-word / state-words)`, () => {
			const vocab = new Set([...Object.values(STATE_WORD), approvalWord(true), approvalWord(false), failedWord(true), failedWord(false), 'Deployed']);
			for (const t of F.tracks) expect(vocab.has(t.word) || /^Held by /.test(t.word), t.word).toBe(true);
			for (const n of F.needs) expect(vocab.has(n.word), n.word).toBe(true);
		});
		it(`${hs}: every track has exactly one place it is at, or a gate it waits at`, () => {
			for (const t of [...F.tracks.map((x) => x.track), ...F.needs.map((x) => x.track)]) {
				const here = t.stops.filter((s) => s.kind === 'here').length;
				expect(here + (t.gateAfter !== null ? 1 : 0)).toBe(1);
			}
		});
		it(`${hs}: the fleet is homePage's, unchanged`, () => {
			expect(F.fleet).toEqual(P.fleet);
		});
	}
	it('the rollups say what they count, in neutral words', () => {
		expect(needsRollup({ needs: [] })).toBe('All clear');
		expect(tracksRollup({ tracks: [] })).toBe('None in flight');
		const F = homeFilm('incident');
		expect(needsRollup(F)).toMatch(/to approve|failing|failed/);
	});
});

describe('lanesOf: the LaneBoard lanes', () => {
	const F = homeFilm('incident');
	it('asks lead, then changes, at most `limit` changes', () => {
		const L = lanesOf(F, { needs: true, limit: 3 });
		expect(L.slice(0, F.needs.length).every((l) => l.kind === 'need')).toBe(true);
		expect(L.filter((l) => l.kind === 'change').length).toBe(Math.min(3, F.tracks.length));
	});
	it('a change resting healthy where it is carries no word (its disc says where; "Deployed" would read as finished)', () => {
		for (const l of lanesOf(F, { needs: false, limit: 99 })) {
			const t = F.tracks.find((x) => x.key === l.key)!;
			expect(l.word).toBe(t.mark === 'done' ? null : t.word);
		}
	});
});

describe('an app that is both an ask and a Fleet row: each row names its build', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const F = homeFilm(hs);
		it(`${hs}: a build is printed on BOTH rows or on neither`, () => {
			for (const n of F.needs) {
				const fleetKeys = F.fleet.trouble.filter((t) => t.app === n.app && F.fleetBuilds[t.key]).map((t) => t.key);
				expect(!!n.build, n.app).toBe(fleetKeys.length > 0);
			}
			const askApps = new Set(F.needs.map((n) => n.app));
			for (const k of Object.keys(F.fleetBuilds)) expect(askApps.has(k.split('|')[0])).toBe(true);
		});
	}
	it('incident: billing-edge (prod approval) and its staging hold both carry a build', () => {
		const F = homeFilm('incident');
		const ask = F.needs.find((n) => n.app === 'billing-edge');
		if (!ask) return;
		expect(ask.build).toBeTruthy();
		expect(Object.keys(F.fleetBuilds).some((k) => k.startsWith('billing-edge|'))).toBe(true);
	});
});

describe('askUrgency: the one order of the asks (exp/home-h2)', () => {
	const n = (k: string, o: Partial<{ failed: boolean; recovered: boolean; tier: string; ageAt: string | null }>) => ({ k, failed: false, recovered: false, tier: 'staging', ageAt: null, ...o });
	it('prod failure, other failure, approvals oldest first, recovered failures last', () => {
		const out = askUrgency([
			n('rec', { failed: true, recovered: true, tier: 'prod' }),
			n('apNew', { ageAt: '2026-12-03T10:00:00Z' }),
			n('stg', { failed: true }),
			n('apOld', { ageAt: '2026-12-03T08:00:00Z' }),
			n('prod', { failed: true, tier: 'prod' })
		]);
		expect(out.map((x) => x.k)).toEqual(['prod', 'stg', 'apOld', 'apNew', 'rec']);
	});
	it('ranks are 0..3 and ties keep the input order', () => {
		expect([askRank({ failed: true, recovered: false, tier: 'prod' }), askRank({ failed: true, recovered: false, tier: 'dev' }), askRank({ failed: false, recovered: false, tier: 'prod' }), askRank({ failed: true, recovered: true, tier: 'prod' })]).toEqual([0, 1, 2, 3]);
		expect(askUrgency([n('a', { failed: true }), n('b', { failed: true })]).map((x) => x.k)).toEqual(['a', 'b']);
	});
});

describe('meterOf: a change as segments, no labels per row (exp/home-h2)', () => {
	const kindsOf = (m: ReturnType<typeof meterOf>) => m.segs.map((s) => s.kind).join(' ');
	it('a deploying change is AT its column', () => {
		const m = meterOf(trackOf(['dev', 'staging', 'prod'], 'staging', 'deploying'));
		expect(kindsOf(m)).toBe('passed at ahead');
		expect([m.where, m.reached, m.total]).toEqual(['staging', 2, 3]);
	});
	it('a waiting change is AT the place its gate guards', () => {
		const m = meterOf(trackOf(['dev', 'staging', 'prod'], 'staging', 'held'));
		expect(kindsOf(m)).toBe('passed passed at');
		expect(m.where).toBe('prod');
	});
	it('a change held before its first environment is AT the first one', () => {
		expect(meterOf(trackOf(['dev', 'prod'], 'merged', 'approval')).where).toBe('dev');
	});
	it('every meter has exactly one `at` segment', () => {
		for (const hs of ['calm', 'incident'] as const) for (const t of homeFilm(hs).tracks) expect(meterOf(t.track).segs.filter((s) => s.kind === 'at')).toHaveLength(1);
	});
});
