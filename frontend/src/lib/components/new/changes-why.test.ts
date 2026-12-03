import { it, expect } from 'vitest';
import { changesWhy, wordOf, whyRollup, checkShort, heldCause, TEAM_STOPPED_CAP } from './changes-why';
import { plumbOf, STOPS } from './changes-plumb';
import { classifyChanges } from './changes-page';
import { STATE_WORD } from '$lib/view-models/app-state-word';

/* '' = a change resting at its stop: the done dot and the stop tag say it */
const WORDS = new Set([...Object.values(STATE_WORD), '', 'Not deployed', 'Failed']);

for (const hs of ['incident', 'calm'] as const) {
	it(`${hs}: Your changes holds the same changes at the same stops as the default page's line`, () => {
		const W = changesWhy(hs);
		const P = plumbOf(hs);
		expect(W.mine.stops.map((s) => s.col)).toEqual([...STOPS]);
		const own = <T extends { person: string | null }>(rows: T[]) => rows.filter((r) => !r.person);
		expect(own(W.mine.stops.flatMap((s) => s.rows)).length).toBe(P.total);
		for (const s of P.stops) expect(own(W.mine.stops.find((x) => x.col === s.col)!.rows).map((r) => r.key).sort()).toEqual(s.rows.map((r) => r.key).sort());
		expect(W.landed).toEqual(P.landed);
	});
	it(`${hs}: every word comes from the one word table, and only a stopped row carries a cause`, () => {
		const W = changesWhy(hs);
		for (const r of [...W.mine.stops, ...W.team.stops].flatMap((s) => s.rows)) {
			expect(WORDS.has(r.word)).toBe(true);
			if (r.cause) expect(['failed', 'held', 'approval', 'approval-yours']).toContain(r.state);
		}
	});
	it(`${hs}: the team digest counts every team change once, and lists at most the cap`, () => {
		const W = changesWhy(hs);
		const flying = classifyChanges(hs).teamP.filter((p) => p.state !== 'landed');
		const moved = W.mine.stops.flatMap((s) => s.rows).filter((r) => r.person).length;
		expect(W.team.counts.flying + moved).toBe(flying.length);
		expect(W.team.perStop.reduce((n, s) => n + s.n, 0)).toBe(W.team.counts.flying);
		expect(W.team.perStop.map((s) => s.col)).toEqual([...STOPS]);
		expect(W.team.stopped.every((r) => ['failed', 'held', 'approval', 'approval-yours'].includes(r.state))).toBe(true);
		expect(TEAM_STOPPED_CAP).toBe(5);
	});
}
it('a held change released but not deployed says Held with its cause, never "Not deployed"', () => {
	const w = wordOf({ state: 'held', col: 'merged', c: { failure: null, repo: 'payout-api' } }, 'Held by Business hours');
	expect(w).toEqual({ word: 'Held', cause: 'by Business hours', mark: 'held' });
	expect(wordOf({ state: 'checking', col: 'merged', c: { failure: null, repo: 'x' } }, null).word).toBe('Not deployed');
});
it('an approval names whose and the env it opens', () => {
	expect(wordOf({ state: 'approval-yours', col: 'staging', c: { failure: null, repo: 'x' } }, null)).toEqual({ word: 'Waiting', cause: 'your approval for prod', mark: 'approval-yours' });
	expect(wordOf({ state: 'approval', col: 'dev', c: { failure: null, repo: 'x' } }, null).cause).toBe('approval for test');
});
it('a failing row names its check without the repo prefix the row already prints', () => {
	expect(checkShort('search-indexer-error-rate', 'search-indexer')).toBe('error-rate');
	expect(checkShort('HighErrorRate', 'checkout-api')).toBe('HighErrorRate');
	expect(checkShort(null, 'x')).toBe(null);
});
it('a team change Home asks YOU to approve sits in Your changes, worded Waiting · your approval', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const W = changesWhy(hs);
		expect(W.team.stopped.some((r) => r.state === 'approval-yours')).toBe(false);
		for (const r of W.mine.stops.flatMap((s) => s.rows).filter((r) => r.person)) expect(r.cause).toMatch(/^your approval/);
	}
});
it('a hold names its cause as "by X", several rules as the first +N', () => {
	expect(heldCause('Held by payments-svc')).toBe('by payments-svc');
	expect(heldCause('Held by Business hours, Payout sign-off')).toBe('by Business hours +1');
	expect(heldCause('Held by the deploy window')).toBe('by deploy window');
});
it('the rollup is neutral words from the table', () => {
	expect(whyRollup({ flying: 10, stopped: 3, failing: 1, held: 2, waiting: 0 })).toBe('10 in flight · 1 failing · 2 held');
	expect(whyRollup({ flying: 3, stopped: 0, failing: 0, held: 0, waiting: 0 })).toBe('3 in flight');
});
