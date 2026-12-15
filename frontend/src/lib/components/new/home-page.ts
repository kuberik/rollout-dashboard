/**
 * THE HOME PAGE VIEW-MODEL (r39 build; mock .work/home-r34/direction/r39/home.html + kit/model.js `homeModel`/`homeAsks`/`fleetModel`).
 * Pure composition over the data.ts helpers and the Changes view-model (the SAME classification of the viewer's changes), so Home, Changes and
 * Rollouts can never disagree about a rollout or a change. Nothing is invented here:
 *   asks      the rollouts that need the viewer (data.ts `inbox`: failures of their changes, approvals they can give), failures first
 *   repos     "Your changes": the viewer's repos with something in flight, MINUS the changes an ask already carries (each fact once)
 *   landed    the viewer's changes that landed today (the section header's right-hand link)
 *   fleet     trouble elsewhere (failing / held rollouts that are not the viewer's) and the last deploys
 * Honest fallbacks: the list payload has no `observations[]`, so a failing ask leads with the check NAME + message (attention.ts), never a
 * figure; an approval ask leads with "N of M prod regions" only when `regionStates` says several prod regions wait (the count the change's own
 * line prints), else it is title-led. The viewer is 'you', never their own avatar; the lane drawing is built by the component (Footprint `laneOf`).
 */
import { attentionRank } from '$lib/view-models/failure-actions';
import { inScope } from './derivation-scope';
import { withinDay } from './landed-window';
import { oldestFirst, newestFirst, earliest, latest as latestInstant } from '$lib/instant';
import { liveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { withSource } from '$lib/components/home/sketch/home-data';
import { approvalIdentity,
	inbox, rollouts, pinOnlyPlaces, waveOfHref, heldRegionsPhrase, type PinOnlyPlace, fleet24hEvents, ago, isViewer, personOf, waitClock, gateName, regionStates, pretty, buildIdentity, NOW, type HomeState, type TRow
} from './data';
import { rowAction, actionHref, holdWord } from './rollout-view';
import { chipPlace, changeLineOf } from './rollouts-page';
import { classifyChanges, groupByRepo, cardOf, tiersOf, type RepoGroup, type Rollup } from './changes-page';
import { TIERS } from './change-view';
import { severity, approvalWord, failedWord, attentionRollupOf } from './state-words';
import { siteCount, siteKey, regionsPhrase } from '$lib/view-models/regions';
import { attentionModel, type AttentionModel } from '$lib/view-models/attention';
import type { RepoCardModel } from '$lib/view-models/repo-card';

export type AskItem = {
	key: string;
	row: TRow;
	model: AttentionModel;
	app: string;
	href: string;
	failed: boolean;
	rollbackHref: string | null;
	/** the change the ask is about: its PR ref and title, who wrote it ('you' = the viewer) */
	id: { name: string; ref?: string; title?: string; person?: string; /** the person's GitHub login (the avatar is looked up by it; `person` is the display name) */ login?: string; you?: boolean };
};
/** `mark` is the StatusMark state of the row: failing, held by a rule, waiting on an approval, or moving (QA #6: an approval-held or moving rollout must show on Home even when it is not the viewer's ask). */
export type FleetTrouble = { /** r5-home: the tier's wave when the row is one place in a multi-wave tier ("[PROD] wave N of M · <state>"); the change the row moves or holds; since when (ISO) */ wave?: { n: number; m: number } | null; change?: { ref?: string; title: string; person?: string } | null; since?: string; key: string; app: string; failing: boolean; mark: 'failed' | 'held' | 'approval' | 'deploying' | 'checking'; word: 'Failing' | 'Failed' | 'Held' | `Held by ${string}` | `Held by ${string}` | 'Waiting for approval' | 'Needs your approval' | 'Deploying' | 'Checking' | 'Paused'; href: string; places: { tier: string; place: string }[]; /** a failed row whose every failed place has its checks OK again: the ring, not the solid disc */ recovered?: boolean; /** a failed row: its failing check, the folded "Failing elsewhere" line */ reason?: string | null };
export type FleetDeploy = { key: string; app: string; tier: string; place: string; at: string; age: string; failing: boolean; href: string; /** the app's failed places all have their checks OK again: the ring, not the solid disc */ recovered?: boolean };
/** Home's "Failing elsewhere" card (the rail's Fleet card cut to its failures): `live` apps failing now; `apps` every failed app that is not the viewer's, live first, with its rollout, tier and failing check. */
export type FleetFailing = { live: number; apps: { app: string; href: string; tier: string; recovered: boolean; reason: string | null }[] };
export type HomePage = {
	asks: AskItem[];
	asksRollup: Rollup;
	repos: { repo: string; href: string; card: RepoCardModel; /** r5-home options: the repo's newest change in flight (its ref, title, merged how long ago), the row's third column on a wide row */ latest?: { ref: string; title: string; age: string } | null }[];
	landedToday: { count: number; title: string; href: string } | null;
	fleet: { trouble: FleetTrouble[]; deploys: FleetDeploy[] };
	/** ship-home 2026-11-30 (no rail): the fleet's failing apps that are not the viewer's (the last card of the one column); null when none */
	elsewhere: FleetFailing | null;
	counts: { failing: number; toApprove: number };
	/** nothing needs the viewer: the calm state */
	calm: boolean;
};

/** the one severity order (state-words.ts SEVERITY), keyed by the row's mark */
const SEV_STATE = { failed: 'failed', approval: 'awaiting-approval', held: 'held-by-rule', deploying: 'deploying', checking: 'checking' } as const;
const TROUBLE_ORDER = (m: keyof typeof SEV_STATE) => severity(SEV_STATE[m]);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

const nice = (p: string | null | undefined): string | undefined => (p ? pretty(p) ?? p : undefined);

/** who wrote the change an ask is about: the failing build for a failure, the held build for an approval */
function identityOf(r: TRow, hs: HomeState, failed: boolean): AskItem['id'] {
	if (failed) {
		const c = changeLineOf(r);
		return { name: r.app, ref: c?.ref, title: c?.title, person: c?.you ? undefined : nice(c?.person), login: c?.you ? undefined : c?.person, you: c?.you };
	}
	const a = approvalIdentity(r);
	return { name: r.app, ref: a.ref, title: a.title, person: a.person, login: a.login, you: a.you };
}

/** one ask (the card model of a failing place or an approval the viewer can give); `noTier` = the page is one tier (/envs/<name>): no tier chip, the place is the title line's */
export function askOf(r: TRow, hs: HomeState, o: { noTier?: boolean } = {}): AskItem {
	const failed = r.group === 'failed';
	const a = rowAction(r);
	const id = identityOf(r, hs, failed);
	const model = attentionModel({
		state: failed ? 'failed' : 'approval',
		age: failed ? ago(r.failure?.since ?? r.since) : ago(waitClock(r, hs)),
		ageAt: failed ? (r.failure?.since ?? r.since ?? null) : null,
		tier: o.noTier ? '' : r.tier, place: (/regions?$/.test(chipPlace(r) ?? '') ? '' : chipPlace(r)) ?? '',
		check: failed ? { name: r.failure?.check ?? null, message: r.failure?.message ?? r.failure?.line ?? '' } : null,
		observations: failed ? r.failure?.observations ?? null : null,
		cls: failed ? r.failure?.cls : undefined,
		note: failed ? r.failure?.note ?? null : null,
		recovered: failed ? !!r.failure?.recovered : false,
		recoveredAt: failed ? r.failure?.recoveredAt ?? null : null,
		regions: !failed && r.tier === 'prod' ? regionStates(r.app, hs) : null,
		gateSentence: failed ? null : gateName(r, hs)?.sentence ?? null,
		title: id.title ?? r.app
	});
	return { key: r.key, row: r, model, app: r.app, href: r.href, failed, rollbackHref: failed && a?.kind === 'rollback' ? actionHref(a) : null, id };
}

/**
 * Folds the places only a pin holds into each app's one held row of Home's Fleet (`${app}|held`): the row's place for a tier names the regions
 * its held rows already name PLUS the pinned ones, each label once, so "Held 3 of 5" reads the same as the Apps tile, the app page and the
 * rollout page. Any tier (a staging pin included); `heldRegions` = app -> tier -> the regions the held rows name.
 */
export function foldPinIntoFleet(by: Map<string, FleetTrouble & { since: string }>, heldRegions: Map<string, Map<string, string[]>>, pins: PinOnlyPlace[]): void {
	for (const p of pins) {
		const k = `${p.app}|held`;
		const regs = heldRegions.get(p.app) ?? heldRegions.set(p.app, new Map()).get(p.app)!;
		const x = by.get(k) ?? { key: k, app: p.app, failing: false, mark: 'held' as const, word: 'Held' as const, href: p.href, places: [] as FleetTrouble['places'], since: p.since };
		const mine = [...new Set([...(regs.get(p.tier) ?? []), p.label])];
		regs.set(p.tier, mine);
		const place = chipPlace({ tier: p.tier, regions: mine, where: '' }) ?? '';
		const at = x.places.findIndex((q) => q.tier === p.tier);
		if (at >= 0) x.places[at] = { tier: p.tier, place };
		else x.places.push({ tier: p.tier, place });
		by.set(k, x);
	}
}

/** the one wave every place of a Fleet row sits in (one tier, one wave, all known), else null: a row spanning waves or tiers says no wave */
export function oneWave(ws: ({ n: number; m: number } | null)[] | undefined, places: { tier: string }[]): { n: number; m: number } | null {
	if (!ws?.length || ws.length !== places.length || new Set(places.map((p) => p.tier)).size !== 1) return null;
	const w = ws[0];
	return w && ws.every((x) => x && x.n === w.n && x.m === w.m) ? w : null;
}

/** a held row's specific cause, from the one source /rollouts reads (`holdWord`: window name, dependency, approver, else the rule's own name); null when the model names none, never the generic "a rule" */
export function heldCauseOf(r: Parameters<typeof holdWord>[0], hs: HomeState): `Held by ${string}` | null {
	const c = holdWord(r, hs) ?? r.word;
	return /^Held by (?!a rule$)/.test(c) ? (c as `Held by ${string}`) : null;
}

export function homePage(hs: HomeState, starred?: ReadonlySet<string>): HomePage {
	return inScope(() => homePageRaw(hs, starred));
}
/** the Needs-you rollup: failures live now, failures whose checks recovered (`failed`, the word every page uses), then the approvals */
export const asksRollupOf = (failing: number, recovered: number, toApprove: number): (string | { text: string; ink: 'danger' | 'held' })[] => attentionRollupOf(failing, recovered, toApprove ? { text: `${toApprove} to approve`, ink: 'held' as const } : null);

/** a live failure, then the approvals, then a recovered one (its checks are OK again); the sort is stable */
const askRank = (r: TRow) => attentionRank(r.group === 'failed' ? 'failed' : 'approval', !!r.failure?.recovered);
/** THE ONE LIST OF ASKS (ported from changes r2): Home's Needs you and /rollouts' Waiting both read the inbox rows, failures first; neither derives its own. */
export function asksOf(hs: HomeState, starred?: ReadonlySet<string>): AskItem[] {
	return inbox(hs, starred).items.map((i) => i.row).sort((a, b) => askRank(a) - askRank(b)).map((r) => askOf(r, hs));
}
function homePageRaw(hs: HomeState, starred?: ReadonlySet<string>): HomePage {
	const R = rollouts(hs, starred);
	/* failures first (prod before the rest: the roster's urgency order already does it), then approvals; the sort is stable */
	const asks = asksOf(hs, starred);
	const rows = asks.map((a) => a.row);
	const failing = asks.filter((a) => a.failed).length;
	const recovered = asks.filter((a) => a.failed && !!a.row.failure?.recovered).length;
	const toApprove = asks.length - failing;
	const askKeys = new Set(rows.map((r) => r.key));

	const { mineP } = classifyChanges(hs);
	/* "Your changes": what is in flight and not already carried by an ask above; a repo whose every change is an ask is not repeated */
	const live = mineP.filter((p) => p.state !== 'landed' && !(p.ride.row && askKeys.has(p.ride.row.key)));
	const landedAll = mineP.filter((p) => p.state === 'landed');
	const groups = groupByRepo(live).map((g): RepoGroup => ({ ...g, landed: landedAll.filter((l) => l.c.repo === g.repo) }));
	const repos = groups.map((g) => { const n = g.changes[g.changes.length - 1]; return { repo: g.repo, href: g.href, card: cardOf(g, tiersOf([...g.changes, ...g.landed])), latest: n ? { ref: n.ref, title: n.c.title, age: ago(n.c.mergedAt) } : null }; });

	const landedTodayP = landedAll.filter((p) => withinDay(p.ride.since ?? p.c.since));
	const landedToday = landedTodayP.length
		? { count: landedTodayP.length, title: landedTodayP.map((p) => `${p.ride.app} ${p.ref} ${p.c.title}`).join('\n'), href: '/changes' }
		: null;

	/* Fleet: what is going on elsewhere = failing / held / approval-waiting / moving rollouts that are not the viewer's and not an ask, one per app + state */
	const mineKeys = new Set(mineP.map((p) => p.ride.row?.key).filter((k): k is string => !!k));
	const by = new Map<string, FleetTrouble & { since: string }>();
	/* r5-home: each row's places' waves; a row reads "wave N of M" only when every place it names sits in the SAME wave of one multi-wave tier */
	const heldCauseRows = new Map<string, string[]>(); /* row key -> the distinct held causes of its rows, first seen first */
	const waveRows = new Map<string, ({ n: number; m: number } | null)[]>();
	const reasons = new Map<string, string | null>(); /* app -> its first failed row's check: message (the Failing elsewhere row) */
	const heldRegions = new Map<string, Map<string, string[]>>(); /* app -> tier -> the regions its held rows name */
	for (const r of R.rows) {
		if ((r.group !== 'failed' && r.group !== 'held' && r.group !== 'approval' && r.group !== 'moving') || askKeys.has(r.key) || mineKeys.has(r.key)) continue;
		const failedRow = r.group === 'failed';
		const k = `${r.app}|${r.group}`;
		const place = (chipPlace(r) ?? '');
		const kind = failedRow ? { mark: 'failed' as const, word: failedWord(!!r.failure?.recovered) }
			: r.group === 'held' ? { mark: 'held' as const, word: (r.paused ? 'Paused' : (heldCauseOf(r, hs) ?? 'Held')) as FleetTrouble['word'] }
			: r.group === 'approval' ? { mark: 'approval' as const, word: approvalWord(false) as FleetTrouble['word'] }
			: r.paused ? { mark: 'held' as const, word: 'Paused' as const } : r.state === 'checking' ? { mark: 'checking' as const, word: 'Checking' as const } : { mark: 'deploying' as const, word: 'Deploying' as const };
		const cl = changeLineOf(r);
		const x = by.get(k) ?? { change: cl ? { ref: cl.ref, title: cl.title, person: cl.you ? 'you' : nice(cl.person) } : null, key: k, app: r.app, failing: failedRow, recovered: failedRow && !!r.failure?.recovered, ...kind, href: r.href, places: [] as FleetTrouble['places'], since: r.since ?? '' };
		if (failedRow && !reasons.has(r.app)) reasons.set(r.app, r.failure ? [r.failure.check, r.failure.message || r.failure.line].filter(Boolean).join(': ') || null : null);
		if (failedRow && !r.failure?.recovered) { x.word = 'Failing'; x.recovered = false; } /* one live failure among the app's failed places makes the row Failing */
		x.places.push({ tier: r.tier, place });
		if (r.group === 'held' && !r.paused) { const hc = heldCauseOf(r, hs); if (hc) { const cs = heldCauseRows.get(k) ?? heldCauseRows.set(k, []).get(k)!; if (!cs.includes(hc)) cs.push(hc); } }
		(waveRows.get(k) ?? waveRows.set(k, []).get(k)!).push(waveOfHref(r.href));
		x.since = earliest([x.since, r.since]) ?? '';
		by.set(k, x);
		if (r.group === 'held') (heldRegions.get(r.app) ?? heldRegions.set(r.app, new Map()).get(r.app)!).set(r.tier, [...(heldRegions.get(r.app)?.get(r.tier) ?? []), ...r.regions]);
	}
	/* a place a pin holds is held (`pinHoldsBuilds`): only the places no row, ask or "yours" already carries join the app's held row, by union */
	foldPinIntoFleet(by, heldRegions, pinOnlyPlaces(R.c.m.apps as never, R.rows, new Set([...askKeys, ...mineKeys])));
	/* a held app's prod chip says the same count the Apps tile, the app page and the rollout page say: "3 of 5 regions" (every cause and the pin once), not the rows' own region count */
	for (const x of by.values()) if (x.mark === 'held') { const ph = heldRegionsPhrase(x.app, hs); const pr = x.places.find((q) => q.tier === 'prod'); if (ph && pr) pr.place = ph; }
	const trouble = [...by.values()].sort((a, b) => TROUBLE_ORDER(a.mark) - TROUBLE_ORDER(b.mark) || Number(!!a.recovered) - Number(!!b.recovered) || oldestFirst(a.since, b.since)).map((t0) => { const cs = t0.mark === 'held' && t0.word !== 'Paused' ? heldCauseRows.get(t0.key) : undefined; const t = { ...t0, ...(cs && cs.length > 1 ? { word: `${cs[0]} +${cs.length - 1}` as FleetTrouble['word'] } : {}), wave: oneWave(waveRows.get(t0.key), t0.places) }; return t.mark === 'failed' ? { ...t, reason: reasons.get(t.app) ?? null } : t; });

	const failedT = trouble.filter((t) => t.mark === 'failed');
	const elsewhere: FleetFailing | null = failedT.length
		? { live: failedT.filter((t) => !t.recovered).length, apps: failedT.map((t) => ({ app: t.app, href: t.href, tier: t.places[0]?.tier ?? '', recovered: !!t.recovered, reason: reasons.get(t.app) ?? null })) }
		: null;

	const failingApps = new Set(R.rows.filter((r) => r.group === 'failed').map((r) => r.app));
	const recoveredApps = new Set([...failingApps].filter((a) => R.rows.every((r) => r.app !== a || r.group !== 'failed' || !!r.failure?.recovered)));
	/* QA round 2 B1: ONE row per app, never a batch named after its first app. The row is the app's latest deploy: its build, the FURTHEST environment that build reached (a build the dev tier took and staging has not is "dev"), when it last moved. No fact lives only in a tooltip. */
	const byApp = new Map<string, ReturnType<typeof fleet24hEvents>>();
	for (const e of fleet24hEvents(hs)) byApp.set(e.app, [...(byApp.get(e.app) ?? []), e]);
	const deploys: FleetDeploy[] = [...byApp.entries()].map(([app, evs]) => {
		const latest = [...evs].sort((p, q) => newestFirst(p.at, q.at))[0];
		const same = evs.filter((x) => x.kind === latest.kind && x.build === latest.build);
		const top = Math.max(...same.map((x) => TIERS.indexOf(x.tier)));
		const there = same.filter((x) => TIERS.indexOf(x.tier) === top);
		const e = there.sort((p, q) => newestFirst(p.at, q.at))[0];
		const raw = e.place.replace(/^prod-/, '');
		/* QA #10: count SITES (distinct places), never events: three redeploys of one build in one place are one place, and a lone default site has no region wording at all */
		const nSites = siteCount(there.map((i) => i.place));
		const place = regionsPhrase(nSites) ?? (siteKey(raw) === 'default' ? '' : raw);
		const at = latestInstant([e.at, ...same.map((x) => x.at)]) ?? e.at;
		return { key: `${latest.kind}|${latest.build}|${app}`, app, tier: e.tier, place, at, age: ago(at), failing: latest.kind === 'failed' && failingApps.has(app), recovered: latest.kind === 'failed' && recoveredApps.has(app), href: nSites === 1 ? e.href : `/apps/${encodeURIComponent(app)}` };
	}).sort((a, b) => newestFirst(a.at, b.at)).slice(0, 5);

	return {
		asks,
		asksRollup: asksRollupOf(failing, recovered, toApprove),
		repos, landedToday,
		fleet: { trouble, deploys },
		elsewhere,
		counts: { failing, toApprove },
		calm: !asks.length
	};
}
export { plural as _plural, TIERS as _TIERS };

/**
 * The Home nav item's badge: how many asks Home's Attention shows (the same `inbox` rows `homePage` draws as cards), read from the LIVE
 * source only. Null until a page has installed the live FleetSource (FleetGate), so the badge never counts the built-in fixture.
 */
export function homeAskCount(): number | null {
	const s = liveSource();
	if (!s) return null;
	/* label-grouping: a page whose own source is narrowed by a URL label filter still shows the app-wide count: it is taken over the unfiltered source (FleetGate carries it),
	   so it is right on a deep link and follows every poll (R1-QA-5) */
	if (s.labelFiltered && s.unfiltered) return withSource(s.unfiltered as FleetSource, () => inbox('incident').items.length);
	return inbox('incident').items.length;
}
