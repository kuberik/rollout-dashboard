import { describe, it, expect, afterEach } from 'vitest';
import { apps, placeHolds, heldCauses, appHolds, rollouts, tabPill, rolledBackAt, type PlaceHold } from '../data';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { source, resetHomeModel, NOW } from '$lib/components/home/sketch/home-data';
import { sentenceParts } from '../rollouts-page';
import { markOf } from '../rollout-view';
import { rolloutStateChip } from '$lib/view-models/rollout-state-chip';
import { stepPausedOf } from '$lib/pipeline';
import { rolledBackFresh } from '$lib/view-models/auto-rollback';
import { cardWord } from '../AppCard.svelte';
import { pillOf, placesInPillState } from './app-model';
import { appKeyOf, bannerSeverityOf, pillOverride, stateKeyOf, STATE_WORD } from '$lib/view-models/app-state-word';
import type { Lane, LaneNode, NodeState, Tier } from '$lib/view-models/promotion-lanes';

/**
 * One app, one state word (ship lane stateword, 2026-11-30): the /apps card, the app page's header pill and the statement banner's
 * tone are three readers of ONE function (view-models/app-state-word.ts). checkout-api used to read Held on the card, CHECKING in
 * the pill and drew its "Waits on payments-svc" banner in blue info.
 */
const nodeState = (p: PlaceHold): NodeState => (p.state === 'failed' ? 'failed' : p.state === 'deploying' ? (p.bakePaused ? 'paused' : 'deploying') : p.state === 'checking' ? (p.bakePaused ? 'paused' : 'checking') : p.state === 'held-by-rule' || p.state === 'awaiting-approval' ? 'held' : 'newest');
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
	it('a failing app never reads DEPLOYED in the pill, wherever the failing place is (app-page-film AD r1: staging fails while prod is deployed)', () => {
		for (const sc of ['incident', 'calm', 'quiet'] as const)
			for (const a of apps(sc).items) {
				const s = surfaces(a.app, sc);
				if (s.key !== 'failed') continue;
				expect(['FAILED', 'FAILING'], `${sc}/${a.app} pill`).toContain(s.pill);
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


/* ---- ship lane stateword, item 2 + 3: one word for a rolled-back app and for a paused canary step, on every surface ---- */
type Obj = Record<string, any>;
afterEach(() => { installLiveSource(null); resetHomeModel(); });
const HOUR = 3600e3;
/** the fixture source with invoice-api's dev canary step PAUSED (what a `pause: {}` step reads) and invoice-api-staging rolled back automatically `ageH` hours ago */
function patched(o: { paused?: boolean; rolledBackAgeH?: number }) {
	const base = source() as Obj;
	const now = NOW.getTime(); /* the product's clock: the fixture's, or the live one */
	const kruiseRollouts = base.kruiseRollouts.map((k: Obj) =>
		o.paused && k.metadata.name === 'invoice-api-canary-dev' ? { ...k, status: { ...k.status, canaryStatus: { currentStepIndex: 3, currentStepState: 'StepPaused', lastUpdateTime: new Date(now).toISOString() } } } : k
	);
	const rollouts = base.rollouts.map((r: Obj) => {
		if (o.rolledBackAgeH == null || r.metadata.namespace !== 'invoice-api-staging') return r;
		const head = r.status.history[0];
		const rb = { ...head, id: 99, deployKind: 'AutoRollback', rollbackOf: head.id ?? 98, bakeStatus: 'Succeeded', timestamp: new Date(now - o.rolledBackAgeH * HOUR).toISOString() };
		const failed = { ...head, id: head.id ?? 98, bakeStatus: 'Failed' };
		return { ...r, status: { ...r.status, history: [rb, failed, ...r.status.history.slice(1)], conditions: [...(r.status.conditions ?? []), { type: 'AutoRollback', status: 'True', reason: 'RolledBack', message: 'Rolled back', lastTransitionTime: rb.timestamp }] } };
	});
	installLiveSource({ ...base, kruiseRollouts, rollouts } as never);
	resetHomeModel();
}
const only = (app: string, sc: 'incident', place: string) => placeHolds(app, sc).filter((p) => p.place === place || p.label === place || p.env === place);

describe('invoice-api, paused at a canary step, reads Paused on every surface (never Deployed)', () => {
	it('card, app header pill, /rollouts row, tab pill and rollout page chip all say Paused', () => {
		patched({ paused: true });
		const dev = only('invoice-api', 'incident', 'dev');
		expect(dev).toHaveLength(1);
		expect(dev[0].state).toBe('deploying');
		expect(dev[0].bakePaused, 'the place carries the flag').toBe(true);
		expect(cardWord(laneOf(dev), () => false).word, 'the /apps card').toBe('Paused');
		expect(pillOf(dev, 'incident')?.word, 'the app header pill').toBe('PAUSED');
		expect(placesInPillState(dev, dev[0].deployedBuild ?? '', 'PAUSED').map((p) => p.place), 'the places beside the pill').toEqual(dev.map((p) => p.place));
		const row = rollouts('incident').rows.find((r) => r.app === 'invoice-api' && r.href === dev[0].href)!;
		expect(row.word, 'the /rollouts row data').toBe('Paused');
		expect(sentenceParts(row, 'incident')[0].join(''), 'the /rollouts row as drawn').toBe('Paused');
		expect(markOf(row), 'its mark is the held one, not the deploying sweep').toBe('held');
		expect(tabPill(row).word, 'the tab pill').toBe('PAUSED');
		/* the rollout page: the same krs the managed-resources query hands it */
		const s = source() as Obj;
		const ro = s.rollouts.find((r: Obj) => r.metadata.namespace === 'invoice-api-dev');
		expect(stepPausedOf(ro, s.kruiseRollouts)).toBe(true);
		expect(rolloutStateChip('Deploying', ro.status.history[0], false, true)).toMatchObject({ role: 'held', label: 'paused' });
		for (const w of [cardWord(laneOf(dev), () => false).word, pillOf(dev, 'incident')!.word, row.word, tabPill(row).word]) expect(w.toUpperCase()).not.toBe('DEPLOYED');
	});
	it('an unpaused canary step still reads Deploying everywhere', () => {
		const dev = only('invoice-api', 'incident', 'dev');
		expect(dev[0].bakePaused).toBe(false);
		expect(cardWord(laneOf(dev), () => false).word).toBe('Deploying');
		expect(rolloutStateChip('Deploying', null, false, false).label).toBe('deploying');
	});
	it('a StepPaused left over from the PREVIOUS deploy does not pause this one', () => {
		const ro = { status: { history: [{ bakeStatus: 'Deploying', timestamp: '2026-11-30T12:00:00Z' }] } } as never;
		const kr = { status: { canaryStatus: { currentStepState: 'StepPaused', lastUpdateTime: '2026-11-30T11:00:00Z' } } } as never;
		expect(stepPausedOf(ro, [kr])).toBe(false);
	});
});

describe('a rolled-back app reads Rolled back, amber, on the card, the pill and beside the pill', () => {
	it('fresh rollback: key rolledBack outranks rest, loses to anything moving or held', () => {
		expect(stateKeyOf('healthy', false, true)).toBe('rolledBack');
		expect(appKeyOf([{ state: 'healthy', rolledBack: true }, { state: 'healthy' }])).toBe('rolledBack');
		expect(appKeyOf([{ state: 'healthy', rolledBack: true }, { state: 'checking' }])).toBe('checking');
		expect(appKeyOf([{ state: 'healthy', rolledBack: true }, { state: 'held-by-rule' }])).toBe('held');
		expect(STATE_WORD.rolledBack).toBe('Rolled back');
		expect(pillOverride('rolledBack')).toEqual({ word: 'ROLLED BACK', role: 'held' });
		expect(bannerSeverityOf('rolledBack')).toBe('held');
	});
	it('the product source agrees: a rollback under 24h old is Rolled back on the card, the pill and the places list; one older is not', () => {
		patched({ rolledBackAgeH: 6 });
		const st = placeHolds('invoice-api', 'incident').filter((p) => p.env === 'staging');
		expect(st).toHaveLength(1);
		const href = st[0].href;
		expect(rolledBackAt(href)).toBe(true);
		expect(st[0].rolledBack).toBe(true);
		const lane = laneOf(st);
		expect(cardWord(lane, () => false, () => true).word, 'the /apps card').toBe('Rolled back');
		expect(pillOf(st, 'incident')?.word, 'the app header pill').toBe('ROLLED BACK');
		expect(placesInPillState(st, st[0].deployedBuild ?? '', 'ROLLED BACK')).toHaveLength(1);
		expect(['DEPLOYED']).not.toContain(pillOf(st, 'incident')?.word);
		installLiveSource(null); resetHomeModel();
		patched({ rolledBackAgeH: 30 });
		expect(rolledBackAt(href), 'a day later it is not news').toBe(false);
		expect(pillOf(placeHolds('invoice-api', 'incident').filter((p) => p.env === 'staging'), 'incident')?.word).not.toBe('ROLLED BACK');
	});
	it('rolledBackFresh is the rollback banner\'s own test: the controller said RolledBack and the head is under 24h old', () => {
		const mk = (ageH: number, reason = 'RolledBack') => ({ status: { conditions: [{ type: 'AutoRollback', status: 'True', reason }], history: [{ id: 2, deployKind: 'AutoRollback', rollbackOf: 1, timestamp: new Date(Date.now() - ageH * HOUR).toISOString(), version: { tag: '2.3.0' } }, { id: 1, version: { tag: '2.4.0' } }] } }) as never;
		expect(rolledBackFresh(mk(2))).toBe(true);
		expect(rolledBackFresh(mk(25))).toBe(false);
		expect(rolledBackFresh(mk(2, 'NotATrigger'))).toBe(false);
		expect(rolledBackFresh(null)).toBe(false);
	});
});
