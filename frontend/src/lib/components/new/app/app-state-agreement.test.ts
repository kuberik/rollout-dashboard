import { describe, it, expect } from 'vitest';
import { apps, placeHolds, heldCauses, appHolds, rollouts, type PlaceHold } from '../data';
import { cardWord } from '../AppCard.svelte';
import { pillOf, placesInPillState } from './app-model';
import { appKeyOf, bannerSeverityOf, pillOverride, stateKeyOf, STATE_WORD } from '$lib/view-models/app-state-word';
import type { Lane, LaneNode, NodeState, Tier } from '$lib/view-models/promotion-lanes';

/**
 * One app, one state word (ship lane stateword, 2026-11-30): the /apps card, the app page's header pill and the statement banner's
 * tone are three readers of ONE function (view-models/app-state-word.ts). checkout-api used to read Held on the card, CHECKING in
 * the pill and drew its "Waits on payments-svc" banner in blue info.
 */
const nodeState = (p: PlaceHold): NodeState => (p.state === 'failed' ? 'failed' : p.state === 'deploying' ? 'deploying' : p.state === 'checking' ? (p.bakePaused ? 'paused' : 'checking') : p.state === 'held-by-rule' || p.state === 'awaiting-approval' ? 'held' : 'newest');
const laneOf = (places: PlaceHold[]): Lane => {
	const nodes = places.map((p) => ({ tier: p.tier as Tier, env: p.env, state: nodeState(p), behind: 0, card: { ns: p.env, name: 'a', href: p.href, heldCause: p.state === 'awaiting-approval' ? 'person' : p.state === 'held-by-rule' ? 'rule' : null } }) as unknown as LaneNode);
	const byTier: Lane['byTier'] = {};
	for (const n of nodes) (byTier[n.tier] ??= []).push(n);
	return { app: 'a', byTier, stages: nodes.filter((n) => n.tier !== 'prod'), prod: nodes.filter((n) => n.tier === 'prod'), state: 'newest', lead: null };
};
const surfaces = (app: string, sc: 'incident' | 'calm' | 'quiet' = 'incident') => {
	const places = placeHolds(app, sc);
	const key = appKeyOf(places);
	const pill = pillOf(places, sc);
	return { places, key, card: cardWord(laneOf(places), () => false).word, pill: pill?.word ?? '', tone: bannerSeverityOf(key) };
};

describe('card word, header pill and banner tone come from one state', () => {
	it('a rule hold reads Held on all three: checkout-api', () => {
		const s = surfaces('checkout-api');
		expect(s.key).toBe('held');
		expect(s.card).toBe('Held');
		expect(s.pill).toBe('HELD');
		expect(s.tone).toBe('held');
	});
	it('every app: the pill and the card say the same word whenever the app holds or moves', () => {
		for (const sc of ['incident', 'calm', 'quiet'] as const)
			for (const a of apps(sc).items) {
				const s = surfaces(a.app, sc);
				if (s.key === 'rest' || s.key === 'failed' || s.key === 'stuck') continue;
				expect(s.pill, `${sc}/${a.app} pill`).toBe(s.card.toUpperCase());
				expect(s.pill, `${sc}/${a.app} word`).toBe(STATE_WORD[s.key].toUpperCase());
				expect(s.tone, `${sc}/${a.app} tone`).toBe(s.key === 'held' || s.key === 'paused' ? 'held' : s.key === 'approval' ? 'approval' : s.key === 'checking' ? 'checking' : 'info');
			}
	});
	it('a held app is never DEPLOYED or CHECKING and never gets the blue info tone', () => {
		for (const sc of ['incident', 'calm', 'quiet'] as const)
			for (const a of apps(sc).items) {
				const s = surfaces(a.app, sc);
				if (s.key !== 'held') continue;
				expect(['DEPLOYED', 'CHECKING', 'ROLLED BACK']).not.toContain(s.pill);
				expect(s.tone).not.toBe('info');
			}
	});
	it('the places listed beside the pill are the places in that state', () => {
		const P = placeHolds('checkout-api', 'incident');
		const held = P.filter((p) => p.state === 'held-by-rule');
		expect(held.length).toBeGreaterThan(0);
		const build = held[0].deployedBuild ?? '';
		expect(placesInPillState(P, build, 'HELD').every((p) => p.state === 'held-by-rule')).toBe(true);
	});
});

describe('the state function', () => {
	it('precedence: failed > approval > held > deploying > paused > checking > rest', () => {
		const k = (...s: string[]) => appKeyOf(s.map((state) => ({ state })));
		expect(k('healthy', 'checking', 'held-by-rule')).toBe('held');
		expect(k('deploying', 'awaiting-approval', 'held-by-rule')).toBe('approval');
		expect(k('checking', 'deploying')).toBe('deploying');
		expect(k('healthy', 'healthy')).toBe('rest');
		expect(k('failed', 'held-by-rule')).toBe('failed');
	});
	it('a stopped bake clock is Paused, in the held role, and outranks Checking', () => {
		expect(stateKeyOf('checking', true)).toBe('paused');
		expect(appKeyOf([{ state: 'checking' }, { state: 'checking', bakePaused: true }])).toBe('paused');
		expect(pillOverride('paused')).toEqual({ word: 'PAUSED', role: 'held' });
	});
	it('a settled or failed app keeps the tab\'s own word', () => {
		expect(pillOverride('rest')).toBeNull();
		expect(pillOverride('failed')).toBeNull();
	});
});

describe('a held cause names its concrete cause, one way: "Held by <cause>"', () => {
	const GENERIC = /Held by (a rule|a dependency|a check|rules)\b|Waits on|Waits for the deploy window/;
	it('no held cause, app hold or held row word is the generic phrase', () => {
		for (const sc of ['incident', 'calm', 'quiet'] as const) {
			for (const c of heldCauses(sc)) expect(c.cause, `${sc} heldCauses`).not.toMatch(GENERIC);
			for (const a of apps(sc).items) for (const h of appHolds(a, sc)) expect(h.text, `${sc}/${a.app} appHolds`).not.toMatch(GENERIC);
			for (const r of rollouts(sc).rows) if (r.state === 'held-by-rule') expect(r.word, `${sc}/${r.key} row word`).not.toMatch(/Waits on/);
		}
	});
	it('a dependency hold reads Held by <service>', () => {
		const h = appHolds(apps('incident').items.find((a) => a.app === 'checkout-api')!, 'incident');
		expect(h.map((x) => x.text).join('|')).toMatch(/Held by payments-svc/);
	});
});
