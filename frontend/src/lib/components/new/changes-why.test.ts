import { it, expect } from 'vitest';
import { changesWhy, wordOf, whyRollup, checkShort, heldCause, alsoOf, TEAM_STOPPED_CAP } from './changes-why';
import { homeFilm } from '$lib/components/home/film/home-film';
import { plumbOf, STOPS } from './changes-plumb';
import { classifyChanges } from './changes-page';
import { asksOf } from './home-page';
import { isViewer } from './data';
const othersAsk = (hs: 'incident' | 'calm') => { const k = new Set(asksOf(hs).map((a) => a.key)); return (p: { c: { who?: string | null }; ride: { row: { key: string } | null } }) => !isViewer(p.c.who) && !!p.ride.row && k.has(p.ride.row.key); };
import { STATE_WORD } from '$lib/view-models/app-state-word';

/* '' = a change resting at its stop: the done dot and the stop tag say it */
const WORDS = new Set([...Object.values(STATE_WORD), '', 'Not deployed', 'Failed']);

for (const hs of ['incident', 'calm'] as const) {
	it(`${hs}: Your changes holds the same changes at the same stops as the default page's line`, () => {
		const W = changesWhy(hs);
		const P = plumbOf(hs);
		expect(W.mine.stops.map((s) => s.col)).toEqual([...STOPS]);
		/* r2 D8: the line leaves out an ask another person's change carries (Attention has it); the ?opt=why page still lists it */
		const gone = new Set(classifyChanges(hs).mineP.filter((p) => othersAsk(hs)(p)).map((p) => p.c.key));
		const own = <T extends { person: string | null; key: string }>(rows: T[]) => rows.filter((r) => !r.person && !gone.has(r.key));
		expect(own(W.mine.stops.flatMap((s) => s.rows)).length).toBe(P.total);
		for (const s of P.stops) expect(own(W.mine.stops.find((x) => x.col === s.col)!.rows).map((r) => r.key).sort()).toEqual(s.rows.map((r) => r.key).sort());
		/* the same landings as the default page, newest first (r5: each with its own clock) */
		expect(W.landed.map((l) => l.key).sort()).toEqual(P.landed.map((l) => l.key).sort());
		for (let i = 1; i < W.landed.length; i++) expect(W.landed[i - 1].at).toBeGreaterThanOrEqual(W.landed[i].at);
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
		const C = classifyChanges(hs);
		/* identity r3: a change the viewer did not write is a team row, even when it waits on the viewer */
		const flying = [...C.teamP, ...C.mineP.filter((p) => !p.authored)].filter((p) => p.state !== 'landed');
		const moved = W.mine.stops.flatMap((s) => s.rows).filter((r) => r.person).length;
		expect(W.team.all.length + moved).toBe(flying.length);
		/* r5 (AD r4 D5): "in flight" and "at rest" never overlap; with the asks they are every team change */
		expect(W.team.counts.flying + W.team.counts.rest).toBe(W.team.all.filter((r) => !r.ask).length);
		expect(W.team.perStop.reduce((n, s) => n + s.n, 0)).toBe(W.team.all.length);
		expect(W.team.perStop.map((s) => s.col)).toEqual([...STOPS]);
		expect(W.team.stopped.every((r) => ['failed', 'held', 'approval', 'approval-yours'].includes(r.state))).toBe(true);
		expect(TEAM_STOPPED_CAP).toBe(3);
		/* r6 (AD r5 D1/P1): every stopped team change is under its group line (listed, or counted past the cap); the folds hold the rest
		   once each: "N more" the other in-flight ones, "N at rest" the resting ones; the three add up to every team change */
		const shown = W.team.groups.flatMap((g) => g.rows);
		expect(shown.length).toBe(Math.min(TEAM_STOPPED_CAP, W.team.stopped.length));
		expect(shown.length + W.team.groups.reduce((n, g) => n + g.hidden, 0)).toBe(W.team.stopped.length);
		const owned = W.team.groups.flatMap((g) => [...g.rows, ...g.extra]);
		expect(owned.length).toBe(W.team.stopped.length);
		expect(W.team.more.length + owned.length + W.team.rest.length).toBe(W.team.all.length);
		for (const r of owned) expect([...W.team.more, ...W.team.rest].includes(r)).toBe(false);
		expect(W.team.rest.every((r) => r.rest)).toBe(true);
		expect(W.team.rest.length).toBe(W.team.counts.rest);
		expect(new Set(W.team.groups.map((g) => g.key)).size).toBe(W.team.groups.length);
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
it('identity r3: a change someone else wrote that waits on YOU is a team row (Needs you / Attention carry it), never in Your changes', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const W = changesWhy(hs);
		expect(W.mine.stops.flatMap((s) => s.rows).filter((r) => r.person)).toEqual([]);
	}
});
it('a hold names its cause as "by X", several rules as the first +N', () => {
	expect(heldCause('Held by payments-svc')).toBe('by payments-svc');
	/* r5 (AD r4 P4): every hold is named; "+1" explained nothing on a phone */
	expect(heldCause('Held by Business hours, Payout sign-off')).toBe('by Business hours · Payout sign-off');
	expect(heldCause('Held by the deploy window')).toBe('by deploy window');
});
it('the rollup is neutral words from the table', () => {
	expect(whyRollup({ flying: 10, rest: 2, stopped: 3, failing: 1, held: 2, waiting: 0, toApprove: 0 })).toBe('10 in flight · 1 failing · 2 held');
	expect(whyRollup({ flying: 10, rest: 2, stopped: 3, failing: 1, held: 2, waiting: 0, toApprove: 0 }, false)).toBe('10 in flight');
	expect(whyRollup({ flying: 3, rest: 0, stopped: 0, failing: 0, held: 0, waiting: 0, toApprove: 0 })).toBe('3 in flight');
	expect(whyRollup({ flying: 4, rest: 6, stopped: 1, failing: 0, held: 0, waiting: 0, toApprove: 1 })).toBe('4 in flight · 1 to approve');
});
it('r5: Home\'s tracks are /changes\' in flight plus at rest; the asks are counted apart', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const W = changesWhy(hs);
		const H = homeFilm(hs);
		expect(W.mine.counts.flying + W.mine.counts.rest).toBe(H.tracks.length);
		expect(W.mine.counts.rest).toBe(W.mine.rest.length);
		/* the asks Home counts are other people's changes too (identity r3): Your changes counts only its own */
		expect(W.mine.counts.toApprove).toBeLessThanOrEqual(H.counts.toApprove);
	}
});
it('r4: the stop line counts every listed change once: the live rows plus the resting fold', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const W = changesWhy(hs);
		const n = W.mine.stops.reduce((a, s) => a + s.rows.length, 0);
		expect(W.mine.live.length + W.mine.rest.length).toBe(n);
		expect(W.mine.rest.every((r) => !r.word && !r.cause)).toBe(true);
		expect(W.mine.live.every((r) => r.word || r.cause)).toBe(true);
		/* R3-8: a change with no release source never draws the done dot */
		for (const r of W.mine.rest.filter((r) => r.noReleases)) expect(r.mark).toBe('notreached');
	}
});
it('r4: an approval ask that also waits on a window names both, as Home does', () => {
	expect(alsoOf({ alsoApproval: { other: 'Business hours', persistent: false, kind: 'window' } } as never)).toBe('deploy window');
	expect(alsoOf({ alsoApproval: { other: 'Payout sign-off', persistent: true } } as never)).toBe('by Payout sign-off');
	expect(alsoOf({ alsoApproval: null } as never)).toBe(null);
});
it('r6 (AD r5 D2/D3): the stop line counts what the rollup counts, and a change wears the glyph Home draws for it', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const W = changesWhy(hs);
		const onLine = W.mine.stops.reduce((n, s) => n + s.rows.filter((r) => !r.rest).length, 0);
		expect(onLine).toBe(W.mine.counts.flying + W.mine.live.filter((r) => r.ask).length);
		expect(onLine).toBe(W.mine.live.length);
		const H = homeFilm(hs);
		for (const t of H.tracks) {
			const r = [...W.mine.live, ...W.mine.rest].find((x) => x.key === t.key);
			if (r) expect(r.app).toBe(t.app);
		}
	}
});

