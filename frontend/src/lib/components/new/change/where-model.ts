/**
 * change-page-why (`?opt=why`, 2026-12-03): the view-model of "Where it runs", the change page's focal card, and of its "Journey" milestones.
 * The why: a developer asks "where is my change now, and what holds it?", the on-call engineer "where else does it run, was it rolled back?"
 * (.work/review/film-restyle/CHANGE-PAGE-WHY.md). Both are about the change as ONE object across every app and place it touches.
 *
 * ONE MODEL: every place comes from `classified` (the page's place classification, shared with the strip, the banner and /changes); the state
 * word of a place is app-state-word.ts's (`STATE_WORD`), with the product's own failed / approval words; held places are `heldPlacesOf`'s list.
 * Nothing here invents a fact.
 *
 * VOLUME (FILM-BAR §5c, round 2): one row per app, each drawn as the film's environment strip (a pill per tier, one FilmMark per place up to
 * MAX_PILL_MARKS, past that one mark per distinct state with its count). At most MAX_APPS app rows (failing, held and rolled-back apps always sit
 * ahead of the cap); the rest is ONE "+N more" row; with more than FULL_APPS apps the apps that run the change everywhere are ONE aggregate row.
 * ONE SOURCE for a rollback's age: `rolledBackAge(href)` (data.ts' rolledBackSince), read by the banner, the place row and the Journey.
 */
import { classified, heldPlacesOf, firstBuildOf, spineOf, notReached, type Place } from './detail-model';
import { availableReleases, releaseCandidates } from '$lib/releases/registry.svelte';
import { historyOfChange, rolledBackAt, rolledBackSince, shortBuild, ago, type TChange, type HomeState, type TierKey } from '../data';
import type { Mark } from '$lib/components/home/film/home-film';
import { STATE_WORD, worstKey, type StateKey } from '$lib/view-models/app-state-word';
import { failedWord, approvalWord, failedParts } from '../state-words';
import { holdWord } from '../rollout-view';
import { tierRank } from '$lib/view-models/sites-waves';
import { findRolloutByPath } from '$lib/rollout-identity';
import { source } from '$lib/components/home/sketch/home-data';
import { autoRollbackView, triggerSentence } from '$lib/view-models/auto-rollback';
import { getDisplayVersion } from '$lib/utils';

/** when the controller rolled this place back, as an age ("3h"); the ONE source of a rollback's age on the change page */
export const rolledBackAge = (href: string | null | undefined): string => (href ? ago(rolledBackSince(href)) : '');

/**
 * The rollback a ROLLED BACK place shows, as the rollout tab's own banner draws it (Q1L, signed 2026-11-27): "Rolled back automatically",
 * the move `{failed} → {target}` and the trigger line. null when the controller's AutoRollback view names no rollback (a person rolled back:
 * the title is then just "Rolled back").
 */
export function rollbackOf(href: string): { auto: boolean; from: string | null; to: string | null; line: string | null; age: string } {
	const r = findRolloutByPath(source().rollouts as never[], href) as never;
	const v = autoRollbackView(r);
	const age = rolledBackAge(href);
	if (v?.state !== 'rolled-back') return { auto: false, from: null, to: null, line: null, age };
	return { auto: true, from: getDisplayVersion(v.failed.version as never), to: v.target, line: triggerSentence(v.triggers) || null, age };
}


/** the one mark of a place, pill mark or row: home-film's `Mark` (FilmMark draws every one of them), plus `back` (the rollback banner's undo disc) and `paused` */
export type WhereMark = Mark | 'back' | 'paused';
export type WhereRow = {
	key: string;
	href: string | null;
	tier: TierKey;
	/** the place's own label (whereWords' input) */
	label: string;
	/** the env chip's label as the tabs print it ("dev", "prod-us-east-1") */
	chip: string;
	mark: WhereMark;
	recovered: boolean;
	yours: boolean;
	state: StateKey | 'none';
	/** ONE neutral word: Deployed, Checking, Held, Waiting, Failing, Rolled back, Not reached */
	word: string;
	age: string;
	/** the build the place runs (or waits for), when it carries the change */
	build: string | null;
	/** r5: the place RUNS a build of the change (healthy, in flight or failing; the app page's "places on <build>"), not one that waits for it, was rolled back or is not reached */
	carries: boolean;
};
/** one mark of a tier pill: a place's own mark, or (a tier of more than MAX_PILL_MARKS places) one distinct state with its count */
export type PillMark = { mark: WhereMark; recovered: boolean; n: number | null };
/** one tier of one app on the film's environment strip */
export type WherePill = {
	tier: TierKey;
	/** the tier word as the film prints it, lowercase ("dev", "staging", "prod") */
	name: string;
	reached: boolean;
	marks: PillMark[];
	state: StateKey | 'none';
	/** ONE neutral state word, only when the tier is not at rest (Checking, Held, Waiting, Failing, Rolled back); null at rest and when not reached */
	word: string | null;
	/** the (worst) place's rollout */
	href: string | null;
	/** the build this tier runs, only when it differs from the app's newest (an app whose places run different builds of the change) */
	build: string | null;
	places: number;
	/** the age of the state when the tier is not at rest ("1h"), subtle ink beside the word */
	age: string;
	/** the tier's place count when it has several */
	count: number | null;
	/** r5 (R4B-1, binding): the ONE count a pill prints: null for one place, else the tier's places that CARRY this change of its places ("3 of 3", "2 of 3"), the app page's own count per tier; never the failing count (the mark says failing). The pill holds ONE mark, never one per region. */
	countText: string | null;
	/** a multi-app (> FULL_APPS) row's PASSED tier: a bare 8px dot on the line (no pill, no tier word). A tier not reached is always a labelled dashed pill, never bare; only the stopping tier keeps its mark pill */
	bare: boolean;
};
export type WhereApp = {
	app: string;
	/** the app's build; null when the page prints it once (every app runs the same one) or the app's places run different ones */
	build: string | null;
	state: StateKey | 'none';
	/** the app's worst state as the one 16px mark (every row has one) */
	mark: WhereMark;
	recovered: boolean;
	pills: WherePill[];
	/** r4: the row's ONE state word (the stopping tier's; "Deployed" when every tier is at rest; "Not reached" when none), drawn in the row's right-hand state column */
	word: string;
	/** the age of that state (the stopping tier's), "" at rest; the state column hides it when the banner prints the same age */
	age: string;
};
/** the ONE fold: the apps past the row cap and the apps that run the change everywhere, "N more apps" with the worst mark among them, a 44px button that expands. `states` is what is behind it, per state (the fold's invariant). */
export type WhereAggregate = { key: string; kind: 'more'; mark: WhereMark; recovered: boolean; count: number; text: string; states: Record<string, number>; apps: string[] };
export type Where = {
	/** the apps drawn as rows (MAX_APPS, plus any failing, held or rolled back one past it) */
	apps: WhereApp[];
	/** every app, as a row (what "Show every app" draws) */
	all: WhereApp[];
	aggregates: WhereAggregate[];
	total: number;
	/** the card's ONE count: "4 apps" (several apps; the prod pair is Journey's) or "6 of 8 places" */
	rollup: string;
	key: StateKey | null;
	/** every failed place of the change has all its checks OK again: the ONE source of Failing vs Failed (chip, banner, pills, Journey) */
	failedRecovered: boolean;
	/** the places the controller rolled back (the banner names them) */
	rolledBack: { app: string; tier: TierKey; label: string; href: string | null }[];
	/** the build id every app of the change runs, printed once in the header; null when apps differ */
	sharedBuild: string | null;
	/** r5: the apps that run the change in every prod place they have, of the apps that have a prod tier (the rollup's "2 of 4 apps in prod"; Journey's Production reads the same pair) */
	prodApps: { n: number; of: number };
	/** ?opt=better: the Summary's counts, from the SAME rows the strip draws (never a second model): places that run the change of every place, those held or waiting, those failing; production places that finished a deploy of every production place (the pills' own "k of n") */
	counts: { run: number; of: number; held: number; failing: number; prod: { n: number; of: number } };
};

export const FULL_APPS = 3;
/** app rows drawn before "N more apps" when a change ships as more than FULL_APPS apps; failing apps sit ahead of the cap and are never folded, held and rolled-back ones come next if they fit */
export const MAX_APPS = 3;
const PRIORITY = new Set<StateKey | 'none'>(['failed', 'stuck']);
export const MAX_PILL_MARKS = 5;

const chipOf = (tier: TierKey, label: string): string => (tier === 'prod' && label && label !== 'production' && label !== 'default' && !label.startsWith('prod-') ? `prod-${label}` : tier === 'prod' ? 'prod' : label || tier);

const recoveredPlace = (p: Place): boolean => !!(p.row ?? p.tabRow)?.failure?.recovered;

/** a place the change failed on and the controller rolled back: its current build no longer carries the change */
function rolledBackHere(c: TChange, scenario: HomeState, p: Place): boolean {
	if (p.kind !== 'unaffected' || !rolledBackAt(p.href)) return false;
	return historyOfChange(c, scenario).some((h) => h.href === p.href && h.outcome === 'Failed');
}

function rowOf(c: TChange, scenario: HomeState, p: Place): WhereRow {
	const base = { key: p.href, href: p.href, tier: p.tier, label: p.label, chip: chipOf(p.tier, p.label), recovered: false, yours: false, age: ago(p.at), build: p.build, carries: p.kind === 'running' || p.kind === 'failed' || !!p.newerFails };
	if (p.kind === 'failed' || p.newerFails) {
		const rec = !!(p.row ?? p.tabRow)?.failure?.recovered;
		return { ...base, mark: 'failed', recovered: rec, state: 'failed', word: failedWord(rec) };
	}
	if (p.kind === 'waiting') {
		if (p.group === 'held') return { ...base, mark: 'held', state: 'held', word: STATE_WORD.held };
		const yours = !!p.row?.needsYou;
		return { ...base, mark: yours ? 'approval-yours' : 'approval', yours, state: 'approval', word: approvalWord(yours) };
	}
	if (p.kind === 'running') {
		if (p.row?.state === 'checking') return p.row.paused ? { ...base, mark: 'paused', state: 'paused', word: STATE_WORD.paused } : { ...base, mark: 'checking', state: 'checking', word: STATE_WORD.checking };
		if (p.row?.state === 'deploying') return { ...base, mark: 'deploying', state: 'deploying', word: STATE_WORD.deploying };
		return { ...base, mark: 'done', state: 'rest', word: 'Deployed' };
	}
	if (rolledBackHere(c, scenario, p)) return { ...base, mark: 'back', state: 'rolledBack', word: STATE_WORD.rolledBack, age: rolledBackAge(p.href), build: null };
	/* a place whose build no longer carries a change it ran (replacedFrom) or runs a build off the release line: not counted, hollow ring, "Newer build" in neutral ink.
	   An OLDER build of the line is simply not reached (notReached returns its lag label, or '' when the line has no count: still not null). A NEWER build that CONTAINS the change is
	   not here at all: reach.ts makes that place run the change (a skipped build counts), so it is drawn with its own state and the age of the first containing deploy */
	if (p.current && notReached(p, scenario) === null) return { ...base, mark: 'notreached', state: 'none', word: 'Newer build', age: '', build: null };
	return { ...base, mark: 'notreached', state: 'none', word: 'Not reached', age: '', build: null };
}

const keyOf = (rows: { state: StateKey | 'none' }[]): StateKey | 'none' => {
	const ks = rows.map((r) => r.state).filter((s): s is StateKey => s !== 'none');
	return ks.length ? worstKey(ks) : 'none';
};
/** severity, worst first: the order the card draws apps in and the order a pill draws its marks in */
const RANK: Record<string, number> = { failed: 0, stuck: 1, rolledBack: 2, held: 3, approval: 4, deploying: 5, checking: 6, paused: 7, rest: 8, none: 9 };

/** the one mark of a state (the app row's mark, an aggregate's) */
function markOfState(s: StateKey | 'none', rows: WhereRow[]): { mark: WhereMark; recovered: boolean } {
	const of = rows.filter((r) => r.state === s);
	/* the green dot only when EVERY place runs the change: a tier not reached makes the app's mark the hollow ring */
	/* a place on a NEWER or custom build is past the change, not behind it: it never makes the app hollow */
	if (s === 'rest' && rows.some((r) => r.state === 'none' && r.word !== 'Newer build')) return { mark: 'notreached', recovered: false };
	switch (s) {
		case 'failed': case 'stuck': return { mark: 'failed', recovered: of.length > 0 && of.every((r) => r.recovered) };
		case 'rolledBack': return { mark: 'back', recovered: false };
		case 'held': return { mark: 'held', recovered: false };
		case 'approval': return { mark: of.some((r) => r.yours) ? 'approval-yours' : 'approval', recovered: false };
		case 'deploying': return { mark: 'deploying', recovered: false };
		case 'checking': return { mark: 'checking', recovered: false };
		case 'paused': return { mark: 'paused', recovered: false };
		case 'rest': return { mark: 'done', recovered: false };
		default: return { mark: 'notreached', recovered: false };
	}
}

function pillOf(tier: TierKey, rows: WhereRow[], newest: string | null, several: boolean): WherePill {
	const state = keyOf(rows);
	const reached = state !== 'none';
	const sorted = [...rows].sort((a, b) => RANK[a.state] - RANK[b.state]);
	const worst = reached ? sorted[0] : rows[0];
	/* r4: ONE mark per pill (the worst place's), never one per region; a tier not reached draws none (its dashed pill and its name say it) */
	const marks: PillMark[] = reached ? [{ mark: worst.mark, recovered: worst.recovered, n: null }] : [];
	const countText = rows.length < 2 || !reached ? null : `${rows.filter((r) => r.carries).length} of ${rows.length}`;
	const word = !reached ? (rows.every((r) => r.word === 'Newer build') ? 'Newer build' : null) : state === 'rest' ? null : state === 'failed' ? failedWord(worst.recovered) : state === 'approval' ? (worst.yours ? approvalWord(true) : STATE_WORD.approval) : STATE_WORD[state];
	return { tier, name: tier, reached, marks, state, word, href: worst.href, build: several && reached && worst.build && worst.build !== newest ? worst.build : null, places: rows.length, age: reached && state !== 'rest' ? worst.age : '', count: rows.length > 1 ? rows.length : null, countText, bare: false };
}

/** an app whose every place runs the change healthily, in every tier it has */
const doneEverywhere = (a: WhereApp): boolean => a.state === 'rest' && a.pills.every((p) => (p.reached && p.state === 'rest') || p.word === 'Newer build');

export function whereOf(c: TChange, scenario: HomeState): Where {
	const { places, unaffected } = classified(c, scenario);
	const all = [...places, ...unaffected];
	const appNames = [...new Set([...c.apps, ...all.map((p) => p.app)])].filter((a) => all.some((p) => p.app === a));
	const few = appNames.length <= FULL_APPS;
	const built = appNames.map((app) => {
		const mine = all.filter((p) => p.app === app).sort((a, b) => tierRank(a.tier, 0) - tierRank(b.tier, 0) || a.label.localeCompare(b.label));
		const rows = mine.map((p) => rowOf(c, scenario, p));
		const carrying = mine.filter((p) => p.kind !== 'unaffected' && p.build);
		const builds = new Set(carrying.map((p) => p.build!));
		const newest = [...carrying].sort((a, b) => Date.parse(b.since ?? '') - Date.parse(a.since ?? ''))[0]?.build ?? null;
		const build = firstBuildOf(c, scenario, app) ?? carrying[0]?.build ?? null;
		return { app, mine, rows, builds, newest, build };
	});
	/* the change's one build: every app's places run the same build id (printed once, in the header) */
	const every = new Set(built.flatMap((b) => [...b.builds]));
	const sharedBuild = every.size === 1 ? [...every][0] : null;
	const apps: WhereApp[] = built.map((b) => {
		const state = keyOf(b.rows);
		const several = b.builds.size > 1;
		const pills = [...new Set(b.rows.map((r) => r.tier))].map((t) => pillOf(t, b.rows.filter((r) => r.tier === t), b.newest, several));
		const { mark, recovered } = markOfState(state, b.rows);
		/* r4: the row's ONE word and its age: the stopping tier's (worst first), else Deployed / Not reached */
		const stop = [...pills].filter((p) => p.reached && p.state !== 'rest').sort((a, c2) => RANK[a.state] - RANK[c2.state])[0];
		/* the word pairs with the row's mark: a row whose mark is the hollow ring (a tier not reached) never reads Deployed */
		const word = stop?.word ?? (state === 'rest' && mark !== 'notreached' ? 'Deployed' : (pills.find((p) => p.word)?.word ?? 'Not reached'));
		return { app: b.app, build: sharedBuild ? null : several ? b.newest : b.build, state, mark, recovered, pills, word, age: stop?.age ?? '' };
	});
	/* more than FULL_APPS apps: a tier at rest is a bare 8px dot on the line; a tier not reached is still a labelled dashed pill; the stopping tier keeps its mark pill */
	if (!few) for (const a of apps) for (const p of a.pills) if (p.reached && p.state === 'rest') { p.bare = true; p.marks = [{ mark: 'done', recovered: false, n: null }]; p.countText = null; }
	if (apps.length > 1) apps.sort((a, b) => RANK[a.state] - RANK[b.state] || a.app.localeCompare(b.app));
	let shown: WhereApp[] = apps;
	const aggregates: WhereAggregate[] = [];
	if (!few) {
		/* failing, held and rolled-back apps are always rows; the others fill the cap; every other app is behind ONE fold, marked by the worst of them */
		const doneApps = apps.filter(doneEverywhere);
		const rest = apps.filter((a) => !doneEverywhere(a));
		const pri = rest.filter((a) => PRIORITY.has(a.state));
		const other = rest.filter((a) => !PRIORITY.has(a.state));
		const room = Math.max(0, MAX_APPS - pri.length);
		shown = [...pri, ...other.slice(0, room)];
		const over = [...other.slice(room), ...doneApps];
		if (over.length) {
			const states: Record<string, number> = {};
			for (const a of over) states[a.state] = (states[a.state] ?? 0) + 1;
			const lead = [...over].sort((a, b) => RANK[a.state] - RANK[b.state] || Number(b.mark === 'notreached') - Number(a.mark === 'notreached'))[0];
			aggregates.push({ key: 'more', kind: 'more', mark: lead.mark, recovered: lead.recovered, count: over.length, text: `${over.length} more app${over.length === 1 ? '' : 's'}`, states, apps: over.map((a) => a.app) });
		}
	}
	const ks = apps.map((a) => a.state).filter((s): s is StateKey => s !== 'none');
	const prodApps = apps.filter((a) => a.pills.some((p) => p.tier === 'prod'));
	const inProd = prodApps.filter((a) => a.pills.filter((p) => p.tier === 'prod').every((p) => p.state === 'rest')).length;
	const failedPl = places.filter((p) => p.kind === 'failed' || p.newerFails);
	/* the app page's own count (stages-model `rollup`): the places that RUN the change in any state, a failing one included (it runs a build of the change), then the failing part */
	const runN = places.filter((p) => p.kind === 'running' || p.kind === 'failed').length;
	const failN = failedPl.length, recN = failedPl.filter((p) => recoveredPlace(p)).length;
	/* r5 (M2, one count once): with several apps the prod pair ("2 of 4") is Journey's Production fact; the card's rollup states a different fact, how many apps the change ships as */
	const rollup = apps.length > 1 ? `${apps.length} apps` : [`${runN} of ${all.length} place${all.length === 1 ? '' : 's'}`, ...failedParts(failN, recN)].join(' · ');
	const failedRecovered = failedPl.length > 0 && failedPl.every((p) => !!(p.row ?? p.tabRow)?.failure?.recovered);
	const heldN = built.flatMap((b) => b.rows).filter((r) => r.state === 'held' || r.state === 'approval').length;
	const prodRows = built.flatMap((b) => b.rows.filter((r) => r.tier === 'prod'));
	const counts = { run: runN, of: all.length, held: heldN, failing: failN, prod: { n: prodRows.filter((r) => r.state === 'rest').length, of: prodRows.length } };
	return { counts, apps: shown, all: apps, aggregates, total: apps.length, rollup, key: ks.length ? worstKey(ks) : null, failedRecovered, rolledBack: built.flatMap((b) => b.rows.filter((r) => r.state === 'rolledBack').map((r) => ({ app: b.app, tier: r.tier, label: r.label, href: r.href }))), sharedBuild, prodApps: { n: inProd, of: prodApps.length } };
}

/* ═══ Journey: four fixed milestones (merged, built, first deploy, production), the same size for 3 deploys or 300 ═══ */
/** a milestone is `done` (the green check) ONLY if it succeeded; the others are the one mark of their state, as the place rows draw it */
export type MilestoneMark = 'done' | 'pending' | 'failed' | 'held' | 'approval' | 'back' | 'checking' | 'deploying';
export type Milestone = { key: 'merged' | 'built' | 'first' | 'prod'; name: string; mark: MilestoneMark; /** a short fact beside the name: the first deploy's place ("dev"), the production's partial progress ("2 of 4") and its ONE state word */ fact: string | null; factMono: boolean; /** the age on the right track, from the one clock (`ago()`) */ time: string | null };

type Rel = { version?: string; tag?: string; revision?: string; created?: string };
/** `builds` = the builds that carry the change; `ps` = every place whose catalogue may list them (a place on a newer or custom build still lists the release line's builds) */
function releaseCreated(ps: Place[], builds: Set<string>): string | null {
	const ts: string[] = [];
	for (const p of ps) {
		const r = findRolloutByPath(source().rollouts as never[], p.href) as never;
		if (!r) continue;
		for (const x of [...((availableReleases(r) as Rel[] | undefined) ?? []), ...((releaseCandidates(r) as Rel[] | undefined) ?? [])])
			if (x.created && builds.has(shortBuild(x.version ?? x.tag ?? x.revision) ?? '')) ts.push(x.created);
	}
	return ts.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
}

export function journeyOf(c: TChange, scenario: HomeState): Milestone[] {
	const { places, all, unaffected } = classified(c, scenario);
	const events = spineOf(c, scenario, places);
	const merged = c.prNumber != null ? 'Merged' : 'Committed';
	const rel = events.filter((e) => e.kind === 'released').sort((a, b) => Date.parse(a.at ?? '') - Date.parse(b.at ?? ''))[0] ?? null;
	const builds = [...new Set([...c.apps.map((a) => firstBuildOf(c, scenario, a)), ...places.filter((p) => p.kind === 'waiting').map((p) => p.build)].filter((b): b is string => !!b))];
	/* when the build that carries the change was released: the spine's release instant, else the `created` of that build's release in a place's catalogue (a build that only waits has one too); none when no catalogue lists it, never invented */
	const builtAge = rel?.at ?? releaseCreated([...places, ...unaffected], new Set(places.filter((p) => p.kind !== 'unaffected' && p.build).map((p) => p.build!)));
	/* first deploy: the change's EARLIEST deploy, and how it ended */
	const h0 = [...historyOfChange(c, scenario)].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0] ?? null;
	const at0 = h0 ? [...places, ...unaffected].find((p) => p.href === h0.href) : null;
	let fm: MilestoneMark = !h0 ? 'pending' : h0.outcome === 'Succeeded' ? 'done' : h0.outcome === 'Failed' ? 'failed' : h0.outcome === 'Deploying' ? 'deploying' : 'checking';
	/* production: the change's prod places (every app), worst first */
	const prod = [...places, ...unaffected].filter((p) => p.tier === 'prod');
	const prodRun = prod.filter((p) => p.kind === 'running' && !p.newerFails);
	const prodFail = prod.filter((p) => p.kind === 'failed' || p.newerFails);
	const prodHeld = heldPlacesOf(prod);
	const prodWait = prod.filter((p) => p.kind === 'waiting');
	const prodBack = prod.filter((p) => rolledBackHere(c, scenario, p));
	const moving = prodRun.filter((p) => p.row?.state === 'checking' || p.row?.state === 'deploying');
	let pm: MilestoneMark = 'pending';
	let pfact: string | null = null;
	let prodTime: string | null = null;
	const prodAt = events.find((e) => e.reachedProd)?.reachedProd ?? prodRun.map((p) => p.since).filter(Boolean).sort()[0] ?? null;
	/* r5 (R4A-4, binding): Production shows PARTIAL progress whenever any app (several apps) or prod place (one app) runs the change and not all do:
	   "2 of 4" (the Where rollup's own pair for several apps; the prod places that carry it for one app), with the FIRST arrival's age */
	const carryProd = prod.filter((p) => p.kind === 'running' || p.kind === 'failed' || !!p.newerFails);
	const severalApps = new Set(prod.map((p) => p.app)).size > 1 || c.apps.length > 1;
	const pa = severalApps ? whereOf(c, scenario).prodApps : { n: carryProd.length, of: prod.length };
	const firstArrival = [...carryProd.map((p) => p.since), prodAt].filter((x): x is string => !!x).sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
	const partial = pa.n > 0 && pa.n < pa.of ? `${pa.n} of ${pa.of}` : null;
	/* the age is the place row's own (`p.at`: when the failure began, when the wait began); a rollback's is `rolledBackAge`; pending has none. The mark says Failing / Held / Rolled back and the banner names it, so the fact is only ever a wait for a person with no banner (Journey fact rule, r4) */
	const ageOf = (p: Place | undefined): string | null => (p?.at ? ago(p.at) : null);
	if (prodFail.length) { pm = 'failed'; prodTime = ageOf(prodFail[0]); }
	else if (prodBack.length) { pm = 'back'; prodTime = rolledBackAge(prodBack[0].href) || null; }
	else if (prodHeld.length) { pm = 'held'; prodTime = ageOf(prodHeld[0]); }
	else if (prodWait.length) { pm = 'approval'; pfact = prodWait.some((p) => !!p.row?.needsYou) ? approvalWord(true) : STATE_WORD.approval; prodTime = ageOf(prodWait[0]); }
	else if (moving.length) { pm = moving.some((p) => p.row?.state === 'deploying') ? 'deploying' : 'checking'; pfact = pm === 'deploying' ? STATE_WORD.deploying : STATE_WORD.checking; }
	else if (prodRun.length && prodRun.length === prod.length) { pm = 'done'; prodTime = prodAt ? ago(prodAt) : null; }
	if (partial) { pfact = pfact ? `${partial} · ${pfact}` : partial; if (firstArrival) prodTime = ago(firstArrival); }
	void all;
	/* the milestone the change is STUCK AT carries the mark: a change with no deploy yet that is held, waiting or failing somewhere never got its FIRST deploy done, so the mark sits there and Production stays pending */
	let firstTime: string | null = h0 ? ago(h0.at) : null;
	if (!h0) {
		const failedPl = places.filter((p) => p.kind === 'failed' || p.newerFails);
		const heldPl = heldPlacesOf(places);
		const waitPl = places.filter((p) => p.kind === 'waiting' && p.group !== 'held');
		const [m, pool] = failedPl.length ? (['failed', failedPl] as const) : heldPl.length ? (['held', heldPl] as const) : waitPl.length ? (['approval', waitPl] as const) : ([null, []] as const);
		const early = [...pool].sort((x, y) => Date.parse(x.at ?? '') - Date.parse(y.at ?? ''))[0];
		if (m && early) { fm = m; firstTime = ageOf(early); pm = 'pending'; pfact = null; prodTime = null; }
	}
	return [
		{ key: 'merged', name: merged, mark: 'done', fact: null, factMono: false, time: ago(c.mergedAt) },
		{ key: 'built', name: 'Built', mark: rel || builds.length ? 'done' : 'pending', fact: null, factMono: false, time: builtAge ? ago(builtAge) : null },
		{ key: 'first', name: 'First deploy', mark: fm, fact: at0 ? chipOf(at0.tier, at0.label) : (h0?.place ?? null), factMono: false, time: firstTime },
		{ key: 'prod', name: 'Production', mark: pm, fact: pfact, factMono: false, time: prodTime }
	];
}

/** apps per state: `shown` = the rows drawn + the apps behind an aggregate row; otherwise every app. The fold must keep the two equal for every state that is adverse or in flight. */
export function stateCounts(w: Where, shown: boolean): Map<string, number> {
	const m = new Map<string, number>();
	if (!shown) { for (const a of w.all) m.set(a.state, (m.get(a.state) ?? 0) + 1); return m; }
	for (const a of w.apps) m.set(a.state, (m.get(a.state) ?? 0) + 1);
	for (const g of w.aggregates) for (const [k, n] of Object.entries(g.states)) m.set(k, (m.get(k) ?? 0) + n);
	return m;
}

/* ═══ ?opt=better: the strip's fold (round 2, B1). Only FULLY DEPLOYED apps are ever folded; every held / failing / waiting / checking / deploying / not-reached-yet app is a row at rest ═══ */
export const BETTER_FOLD_CAP = 8;
export type BetterFold = { key: 'pending' | 'deployed'; text: string; count: number; apps: string[] };
export type BetterRows = { rows: WhereApp[]; folds: BetterFold[] };
/**
 * The rows of the better strip. <= FULL_APPS apps: every app. Otherwise: every non-deployed app at rest (cap BETTER_FOLD_CAP; the overflow is a SECOND fold
 * that names its mix, "4 more · 2 checking · 2 waiting"), and the deployed apps ONE fold "N more apps · deployed" (with no non-deployed app, the first
 * FULL_APPS deployed apps stay as rows). `expanded`: every app, no fold. Never mixes deployed and non-deployed apps in one fold.
 */
export function betterRowsOf(all: WhereApp[], expanded = false): BetterRows {
	if (all.length <= FULL_APPS || expanded) return { rows: all, folds: [] };
	const pending = all.filter((a) => !doneEverywhere(a));
	const deployed = all.filter(doneEverywhere);
	const rows = pending.slice(0, BETTER_FOLD_CAP);
	const over = pending.slice(BETTER_FOLD_CAP);
	const folds: BetterFold[] = [];
	if (over.length) {
		const mix = new Map<string, number>();
		for (const a of over) mix.set(a.word.toLowerCase(), (mix.get(a.word.toLowerCase()) ?? 0) + 1);
		folds.push({ key: 'pending', text: [`${over.length} more`, ...[...mix].map(([w, n]) => `${n} ${w}`)].join(' · '), count: over.length, apps: over.map((a) => a.app) });
	}
	const keep = rows.length ? 0 : FULL_APPS;
	rows.push(...deployed.slice(0, keep));
	const hid = deployed.slice(keep);
	if (hid.length) folds.push({ key: 'deployed', text: `${hid.length} more app${hid.length === 1 ? '' : 's'} · deployed`, count: hid.length, apps: hid.map((a) => a.app) });
	return { rows, folds };
}
