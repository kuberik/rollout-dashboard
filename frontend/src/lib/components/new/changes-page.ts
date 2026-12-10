/**
 * THE CHANGES PAGE VIEW-MODEL (r39 build; mock .work/home-r34/direction/r39/changes.html + kit/model.js `changesModel`).
 * Pure composition over the data.ts / change-view helpers (the SAME classification the change page and the old Changes page used: `rides()` with
 * `rideTruth`, so a change that runs healthily everywhere is landed, a change whose build fails in a place is failing there). Nothing is invented.
 *   banner     the lead failing change of yours (AlertPanel; the change line = that change's title / #ref / you)
 *   attention  the other changes that need you: failing first, then approvals you can give (title-led Attention cards)
 *   mine       "Your changes": one repo card per repo with something in flight (env row + beads, "N landed" at the end)
 *   rest       "At rest": your repos with nothing in flight (quiet rows, newest landed change)
 *   team       "Team": the others' repos in flight (quieter cards, same filled finish)
 * Honest fallbacks: no `observations[]` on the list payload, so a failing card leads with the check NAME + message (attention.ts), never a figure;
 * a prod approval card counts its regions (the region meter, as on Home); other approvals stay title-led.
 */
import { attentionRank } from '$lib/view-models/failure-actions';
import { shortRevision } from '$lib/version-utils';
import { oldestFirst } from '$lib/instant';
import { beadRank } from '$lib/view-models/severity';
import {
	changes, rollouts, ago, isViewer, approvalIdentity, personOf, personName, waitClock, avatarSrc, regionStates, type HomeState, type TChange, type TRow, type TierKey, noReleasesApp
} from './data';
import { rides, waitsOnMe, rideAction, ownTier, TIERS, type Ride } from './change-view';
import { dedupeCommitOfPr } from './change-cards';
import { rideTruth } from './change-truth';
import { inScope, scoped } from './derivation-scope';
import { sharedByState } from './shared-derived.svelte';
import { rowAction, actionHref } from './rollout-view';
import { attentionModel, type AttentionModel } from '$lib/view-models/attention';
import { repoCardModel, rollupParts, type RepoCardModel, type RepoChange, type RollupPart } from '$lib/view-models/repo-card';
import type { BeadState } from '$lib/view-models/bead';
import { attentionRollupOf } from './state-words';
import { failedBannerTitle } from '$lib/view-models/banner';
import { failingNowOf, bannerMeta, type BannerMeta, type ChangeLine } from './rollouts-page';
import { servicesOf, spreadOf, type Svc } from './change/service-spread';
import { asksOf, type AskItem } from './home-page';

const NONTIER = (w: string | null | undefined) => !!w && !/^(production|prod|staging|dev|test)$/.test(w);

/** the change's short ref: #PR, else the 7-char sha */
export const refOf = (c: Pick<TChange, 'prNumber' | 'ref'>): string => (c.prNumber ? `#${c.prNumber}` : shortRevision(String(c.ref ?? '')));
/** the tier whose gate holds the change / where it fails: a prod place is "prod", otherwise the change's own tier */
export const gateOf = (c: Pick<TChange, 'where' | 'at'>): string => (/prod/.test(c.where ?? '') ? 'prod' : c.at ?? '');
/** the region / cluster beside the tier when the place is not just the tier ("eu-west") */
export const placeOf = (c: Pick<TChange, 'where'>): string => (NONTIER(c.where) ? c.where.replace(/^prod-/, '').replace(/ prod regions$/, ' regions') : '');

export type PChange = {
	c: TChange;
	ride: Ride;
	state: BeadState;
	/** 'merged' | a tier | 'landed' */
	col: string;
	ref: string;
	mine: boolean;
	/** identity r3 (Luka ruling 2026-12-04): the viewer WROTE this change. "Your changes" (Home, /changes) lists only these; `mine` is wider
	 *  (it also holds a team change that waits on the viewer's approval, which Attention / Needs you carry with its author) */
	authored: boolean;
	/** a change that ships as several services: each at its own stage; `col`/`state` above are the headline (least advanced / worst service) and `worst` names that service */
	services?: Svc[];
	worst?: string;
};

export type AttentionItem = { key: string; /** r2 D3: the ask this item belongs to (the rollout row's key, Home's Needs-you key); several changes of one ride fold under one ask */ ask: string; p: PChange; model: AttentionModel; href: string; openHref: string; rollbackHref: string | null; /** the rollout the failure is on (where Retry lives), not the change page */ retryHref?: string; yours: boolean; id: { name: string; ref: string; person?: string; login?: string; you: boolean; repo?: string }; card: RepoCardModel };
export type RepoGroup = { repo: string; changes: PChange[]; landed: PChange[]; flying: number; worst: number; href: string };
export type RestRepo = { key: string; repo: string; href: string; ref: string; title: string; age: string };
export type Banner = { p: PChange; title: string; check: { name: string; message: string } | null; line: string | null; change: ChangeLine; openHref: string; rollbackHref: string | null; recovered?: boolean; meta: BannerMeta };
/** `fold`: the part is dropped on a phone when it is not the last (a count the header can do without there) */
export type Rollup = (string | { text: string; ink?: 'danger' | 'held'; fold?: boolean })[];

export type ChangesPage = {
	banner: Banner | null;
	attention: AttentionItem[];
	attentionRollup: Rollup;
	mine: { repo: string; href: string; card: RepoCardModel }[];
	mineRollup: Rollup;
	rest: RestRepo[];
	team: { repo: string; href: string; card: RepoCardModel }[];
	teamRollup: Rollup;
	counts: { failing: number; toApprove: number; repos: number; restRepos: number; teamRepos: number };
	empty: boolean;
};

/** a bead state's rank: `severity.ts`'s one order */
const SEV = (s: string): number => beadRank(s);

/** a ride's own state as a bead state: an approval the viewer can give is `approval-yours` */
function beadState(r: Ride): BeadState {
	if (r.state === 'approval') return rideAction(r)?.kind === 'approve' || !!r.row?.needsYou ? 'approval-yours' : 'approval';
	return r.state as BeadState;
}
/** the column a change sits in: a held/waiting change in the tier it reached (null = merged, not deployed yet), a moving / failing one where it is */
function colOf(c: TChange, r: Ride, s: BeadState): string {
	if (s === 'landed') return 'landed';
	if (s === 'approval' || s === 'approval-yours' || s === 'held') return c.reach ?? r.reach ?? 'merged';
	return c.at ?? r.reach ?? ownTier(c) ?? 'merged';
}

export function groupByRepo(ps: PChange[]): RepoGroup[] {
	const m = new Map<string, PChange[]>();
	for (const p of ps) m.set(p.c.repo, [...(m.get(p.c.repo) ?? []), p]);
	return [...m].map(([repo, xs]) => {
		xs.sort((a, b) => Date.parse(a.c.mergedAt) - Date.parse(b.c.mergedAt));
		const fly = xs.filter((x) => x.state !== 'landed');
		return { repo, changes: fly, landed: xs.filter((x) => x.state === 'landed'), flying: fly.length, worst: Math.min(SEV('none'), ...xs.map((x) => SEV(x.state))), href: xs[xs.length - 1].c.changeHref ?? xs[xs.length - 1].c.href };
	}).sort((a, b) => a.worst - b.worst || b.flying - a.flying || a.repo.localeCompare(b.repo));
}
export const rc = (p: PChange): RepoChange => ({ ref: p.ref, title: p.c.title, state: p.state, col: p.col, href: p.c.changeHref ?? p.c.href, key: p.c.key, recovered: p.state === 'failed' && !!p.c.failure?.recovered, noReleases: p.c.apps.length > 0 && p.c.apps.every((a) => !!noReleasesApp(a)) ? noReleasesApp(p.c.apps[0])!.label : undefined });
export function cardOf(g: RepoGroup, tiers: readonly string[], o: { team?: boolean } = {}): RepoCardModel {
	const apps = [...new Set([...g.changes, ...g.landed].flatMap((p) => p.c.apps))];
	return { ...repoCardModel({ repo: g.repo, tiers, changes: g.changes.map(rc), landed: g.landed.map((l) => ({ ref: l.ref, title: l.c.title })), team: o.team, compact: true }), apps };
}
export const tiersOf = (ps: PChange[]) => TIERS.filter((t) => ps.some((p) => p.c.tiers.includes(t)));
/** section rollup: failing takes ink, everything else is subtle (rail-d), then the scope word */
function sectionRollup(ps: PChange[], scope: string): Rollup {
	const parts = rollupParts(ps.map((p) => ({ state: p.state, recovered: p.state === 'failed' && !!p.c.failure?.recovered }))).map((x) => (x.ink === 'danger' ? { text: x.text, ink: 'danger' as const } : x.text));
	/* r2 D6: a count that is not apps names its unit: "31 changes moving" (the app pages say "11 in flight" over APPS). The unit rides the last count once, beside the scope. */
	const last = parts.length - 1;
	const withUnit = (t: string) => t.replace(/^(\d+) (?=(failing|failed|waiting|moving)$)/, (_m, n) => `${n} ${n === '1' ? 'change' : 'changes'} `);
	if (last >= 0) { const x = parts[last]; parts[last] = typeof x === 'string' ? withUnit(x) : { ...x, text: withUnit(x.text) }; }
	/* the scope count ("11 repos") folds away on a phone so the rollup stays one line beside the title */
	return [...parts, { text: scope, fold: true }];
}
const plural = (n: number, w: string, many = w + 's') => `${n} ${n === 1 ? w : many}`;

/** every live change classified once, as the Changes page and Home both read it: the viewer's (mine) and the team's, with the lead failing change's key */
export function classifyChanges(hs: HomeState): { mineP: PChange[]; teamP: PChange[]; leadKey: string | null } {
	/* inside a $derived / effect every consumer reads ONE shared derived (shared-derived.svelte.ts); anywhere else it is computed here */
	return classifyShared(hs);
}
const classifyShared = sharedByState((hs: HomeState) => inScope(() => scoped(`classify|${hs}`, () => classifyChangesRaw(hs))));
function classifyChangesRaw(hs: HomeState): { mineP: PChange[]; teamP: PChange[]; leadKey: string | null } {
	const C = changes(hs, { rolledBackLands: true });
	const R = rollouts(hs);
	/* Home truth (2026-12-04): an approval the viewer can give names ONE change (data.ts approvalIdentity: the build the gate holds). That
	   change also needs the viewer, even when its own place is a different, held one (billing-edge 5.8.0-62: held in staging, its prod
	   approval waits on the viewer). Without this Home said "1 to approve" and Changes listed no Attention. The change then waits at
	   the approval's place: same row, same state, one set. */
	const approvals = R.rows.filter((r) => r.needsYou && r.group !== 'failed');
	const asksMe = (i: TChange): TRow | null => {
		if (i.group === 'failed' || i.group === 'landed' || waitsOnMe(i, R.rows)) return null;
		return approvals.find((r) => i.apps.includes(r.app) && !!i.title && approvalIdentity(r).title === i.title) ?? null;
	};
	const live = dedupeCommitOfPr(C.items.filter((i) => !i.rolledBack)).map((i): TChange => {
		const r = asksMe(i);
		return r ? { ...i, mine: true, group: 'waiting', glyph: 'approval', href: r.href, youApprove: true } : i;
	});
	const isMine = (i: TChange) => i.mine || waitsOnMe(i, R.rows);
	const mineAll = live.filter(isMine);
	const teamAll = live.filter((i) => !isMine(i));
	const leadKey = C.lead && mineAll.includes(C.lead) ? C.lead.key : null;
	const truth = (c: TChange) => rideTruth(c, hs);
	const classify = (items: TChange[], lead: string | null, mine: boolean): PChange[] =>
		rides(items, R.rows, lead, truth).flatMap((ride) => ride.items.map((c) => {
			const state = beadState(ride);
			const p: PChange = { c, ride, state, col: colOf(c, ride, state), ref: refOf(c), mine, authored: mine && (c.who ? isViewer(c.who) : !c.youApprove) };
			const services = ride.state === 'landed' ? null : servicesOf(c, hs);
			if (services) { const sp = spreadOf(services); Object.assign(p, { services, col: sp.col, state: sp.state as BeadState, worst: sp.service }); }
			return p;
		}));
	return { mineP: classify(mineAll, leadKey, true), teamP: classify(teamAll, null, false), leadKey };
}

/** identity r3 (Luka ruling 2026-12-04): THE "Your changes" membership: the viewer's live classification narrowed to the changes the viewer
 *  wrote. Home, /changes (plumb + why) and the journey read this, never their own filter; a change someone else wrote is never in it. */
export function yourChangesP(hs: HomeState): PChange[] {
	return classifyChanges(hs).mineP.filter((p) => p.authored);
}

/** Attention order: failing now first, then the approvals, then recovered failures, the OLDEST ask first inside a tier (compared as instants; a change with no clock goes last). */
export function attentionOrder<T extends { state: string }>(ps: T[], askSince: (p: T) => string | null): T[] {
	/* tiers: a failure live now, an approval, then a recovered one (its checks are OK again); the oldest ask first only inside a tier */
	const tier = (p: T) => attentionRank(p.state === 'failed' ? 'failed' : 'approval', !!(p as { c?: { failure?: { recovered?: boolean } | null } }).c?.failure?.recovered);
	return [...ps].sort((a, b) => tier(a) - tier(b) || oldestFirst(askSince(a), askSince(b)));
}
/** When an Attention item began asking: an approval from its wait clock, a failure from when its check began failing
 *  (the instant its card prints), else the ride's or change's own clock. */
export function attentionSince(
	p: { state: string; c: { since?: string | null; failure?: { since?: string | null } | null }; ride: { since?: string | null } },
	approvalClock: () => string | null
): string | null {
	if (p.state === 'approval-yours') return approvalClock() ?? p.ride.since ?? p.c.since ?? null;
	if (p.state === 'failed') return p.c.failure?.since ?? p.ride.since ?? p.c.since ?? null;
	return p.ride.since ?? p.c.since ?? null;
}
/** the Attention rollup: only a check failing now is danger ink, a recovered `failed` and the rest follow (the shared failing/failed split, state-words `failedRollup`) */
export function attentionRollupParts(failing: number, recovered: number, toApprove: number): Rollup {
	return attentionRollupOf(failing, recovered, toApprove ? { text: `${toApprove} to approve`, ink: 'held' as const } : null);
}
export function changesPage(hs: HomeState): ChangesPage {
	return pageShared(hs);
}
const pageShared = sharedByState((hs: HomeState) => inScope(() => changesPageRaw(hs)));
function changesPageRaw(hs: HomeState): ChangesPage {
	const { mineP, teamP, leadKey } = classifyChanges(hs);

	/* the banner: the first failing change (rides() puts the lead first, then the shared urgency order) */
	const failedP = mineP.filter((p) => p.state === 'failed');
	const lead = failedP.find((p) => p.c.key === leadKey) ?? failedP[0] ?? null;
	const rowOf = (p: PChange): TRow | null => p.ride.row;
	const rollbackOf = (p: PChange): string | null => {
		const r = rowOf(p);
		const a = r ? rowAction(r) : null;
		if (a?.kind === 'rollback') return actionHref(a);
		return p.c.action && /rollback|roll back/i.test(p.c.action.label + p.c.action.href) ? p.c.action.href : null;
	};
	const changeLine = (p: PChange): ChangeLine => { const you = isViewer(p.c.who); const person = personName(p.c.who); return { title: p.c.title, ref: p.ref, person: you ? 'you' : person ?? undefined, you, src: you || !person ? null : avatarSrc(p.c.who) ?? null }; };
	const banner: Banner | null = lead
		? { p: lead, title: failedBannerTitle(lead.ride.app, gateOf(lead.c) || lead.c.at || '', placeOf(lead.c), failingNowOf(lead.ride.row)), check: lead.c.failure?.check ? { name: lead.c.failure.check, message: lead.c.failure.message ?? '' } : null, line: lead.c.failure?.line ?? null, change: changeLine(lead), meta: bannerMeta(lead.ride.row), openHref: lead.ride.href, rollbackHref: rollbackOf(lead), recovered: !!lead.ride.row?.failure?.recovered }
		: null;

	/* Attention (r2 D3): built from THE SAME asks Home's Needs you lists (home-page.ts `asksOf`), minus the banner's own. One ask = one rollout row;
	   the changes that ride that row fold under it ("N more for <app>"), whoever wrote them. An ask no change rides still shows (a stub carries the row). */
	const asksAll = asksOf(hs);
	const bannerRow = lead?.ride.row?.key ?? null;
	const asks = asksAll.filter((a) => a.key !== bannerRow);
	const ridersOf = (a: AskItem) => [...mineP, ...teamP].filter((p) => p.state !== 'landed' && p.ride.row?.key === a.key);
	const stubOf = (a: AskItem): PChange => ({
		c: { key: a.key, repo: a.app, title: a.id.title ?? a.app, apps: [a.app], tiers: [a.row.tier], who: null, mine: false, href: a.href, changeHref: a.href, failure: null } as unknown as TChange,
		ride: { key: a.key, state: a.failed ? 'failed' : 'approval', app: a.app, href: a.href, items: [], since: a.row.since ?? null, row: a.row, reach: null } as unknown as Ride,
		state: a.failed ? 'failed' : 'approval-yours', col: a.row.tier, ref: a.id.ref ?? '', mine: false, authored: false
	});
	const attention: AttentionItem[] = asks.flatMap((a) => {
		const riders = ridersOf(a);
		const head = riders.find((p) => !a.id.ref || p.ref === a.id.ref) ?? riders[0] ?? null;
		const p = head ?? stubOf(a);
		const one = (x: PChange): RepoGroup => ({ repo: x.c.repo, changes: [x], landed: [], flying: 1, worst: 0, href: '' });
		const mk = (x: PChange, model: AttentionModel, id: AttentionItem['id'], key: string): AttentionItem => ({
			key, ask: a.key, p: x, model, href: x.c.changeHref ?? a.href, openHref: x.c.changeHref ?? a.href, rollbackHref: a.rollbackHref, retryHref: a.href, yours: !a.failed, id,
			card: cardOf(one(x), TIERS.filter((t) => x.c.tiers.includes(t)))
		});
		const first = mk(p, a.model, { name: a.app, ref: a.id.ref ?? p.ref, person: a.id.you ? undefined : a.id.person, login: a.id.you ? undefined : a.id.login, you: !!a.id.you, repo: p.c.repo }, head ? head.c.key : a.key);
		const extra = riders.filter((x) => x !== head).map((x) => mk(x, { ...a.model, title: x.c.title }, { name: a.app, ref: x.ref, person: isViewer(x.c.who) ? undefined : personName(x.c.who) ?? undefined, login: isViewer(x.c.who) ? undefined : x.c.who ?? undefined, you: isViewer(x.c.who), repo: x.c.repo }, x.c.key));
		return [first, ...extra];
	});

	const yourP = mineP.filter((p) => p.authored);
	const mineG = groupByRepo(yourP), teamG = groupByRepo(teamP);
	const mineFly = mineG.filter((g) => g.flying), restG = mineG.filter((g) => !g.flying);
	const teamFly = teamG.filter((g) => g.flying);
	const people = new Set(teamP.filter((p) => p.state !== 'landed').map((p) => p.c.who)).size;
	const rest: RestRepo[] = restG.map((g) => { const n = g.landed[g.landed.length - 1]; return { key: g.repo, repo: g.repo, href: n.c.changeHref ?? n.c.href, ref: n.ref, title: n.c.title, age: `landed ${ago(n.ride.since ?? n.c.since ?? n.c.mergedAt)}` }; });
	/* the counts are the asks' (Home's rollup is the same numbers): one per ask row, never one per change */
	const failing = asks.filter((a) => a.failed).length;
	const recoveredN = asks.filter((a) => a.failed && !!a.row.failure?.recovered).length;
	const toApprove = asks.length - failing;

	return {
		banner, attention,
		attentionRollup: attentionRollupParts(failing, recoveredN, toApprove),
		mine: mineFly.map((g) => ({ repo: g.repo, href: g.href, card: cardOf(g, tiersOf([...g.changes, ...g.landed])) })),
		mineRollup: sectionRollup(yourP, plural(mineG.length, 'repo')),
		rest,
		team: teamFly.map((g) => ({ repo: g.repo, href: g.href, card: cardOf(g, tiersOf([...g.changes, ...g.landed]), { team: true }) })),
		teamRollup: sectionRollup(teamP, plural(people, 'person', 'people')),
		counts: { failing: failedP.length, toApprove, repos: mineG.length, restRepos: restG.length, teamRepos: teamFly.length },
		empty: !mineP.length && !teamP.length
	};
}
