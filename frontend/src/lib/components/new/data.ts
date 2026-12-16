/**
 * r34 — THE DATA LAYER for the five list pages (data only, no UI). Wraps roster-data's derivations over the
 * real HomeModel on the pinned incident fixture, and is the ONE place the coordinator's truth defects are
 * fixed (.work/home-r34/TRUTH-TODO.md). Every page reads facts from here, never from roster-data directly,
 * so a fix lands on every page at once. roster-data.ts / v09/rowstate.ts stay untouched (older lab versions
 * import them); the wrappers below override by composition.
 *
 * ── THE DATA-TRUTH CONTRACT (for page lanes; tools/truth.mjs reads it) ─────────────────────────────────
 * Every element that links to a rollout tab (`/rollouts/<cluster>/<ns>/<name>`) and prints a fact about that
 * rollout carries these attributes, on the link itself or on its nearest ancestor row. Spread the helper:
 *     <a href={row.href} {...truthAttrs(row)}>…</a>            (a RolloutRow from rollouts()/inbox()/apps())
 *     <a href={c.href}  {...changeTruth(c)}>…</a>               (a ChangeItem from changes())
 *   data-truth-state  EnvState of the place ('failed','awaiting-approval','held-by-rule','deploying','checking','healthy')
 *   data-truth-steps  'Started:done|Stage 1:active|Check:todo' (stepsOf)
 *   data-truth-age    ISO instant the tab's header age counts from = when the build shown was deployed (deployedAt). A row that prints
 *                     "waiting 5h" / "failing 20m" prints time-in-state (row.since) and that is data-truth-since; tabs do not show it
 *                     except the failing-check line's own age, which truth.mjs compares for failed rows
 *   data-truth-since  ISO instant of row.since (time in the current state)
 *   data-truth-cause  failureReason(row).line for a failing row, else the hold word; '' when none
 *   data-truth-build  the build (version) the row is about
 *   data-truth-place  placeLabel(row): 'production' | 'eu-west' | '5 prod regions' | 'staging' …
 * What a page PRINTS for steps / cause / age / place must come from the same helpers (stepsOf, failureReason,
 * placeLabel, ago) so the attribute and the text cannot diverge.
 *
 * ── Defects fixed here (numbers are TRUTH-TODO.md's) ───────────────────────────────────────────────────
 *  1 rolled back but live again (#38)        -> changes(): a rolled-back place whose model entry is `liveAgain` is landed, not failed
 *  2 #41/#42/#43 -> staging tab              -> changes(): a change held downstream links to the held place's tab
 *  3 duplicate refs                          -> fixture retitled (payments-core #90/#91); `refLabel` qualifies a ref with its repo when ambiguous
 *  4 landed but only reached dev (#89)       -> changes(): reach by ancestry; landed only at the app's last tier, else "In dev · not in staging yet" (moving)
 *  5 "production" listed as a region         -> environments(): `regions` are real regions only, regionless prod places are `regionless`
 *  6 region row linked to another place      -> Region.href is the WORST place's own tab, `places` lists every tab
 *  7 gated build shown as Started            -> stepsOf(): the waiting build's nodes, all todo (AD: no hold node, no done nodes of the old build)
 *  8 step names                              -> stepsOf(): 'Started', 'Stage N', 'Check' exactly as the tab (DeploymentPipelineCard.shortLabel)
 *  9 failure reason                          -> failureReason(): check name + message + the bake phrase, from the rollout's own history
 */
import { whereWords } from './change/where-words';
import { findRolloutByPath } from '$lib/rollout-identity';
import { sourceClusterName } from '$lib/source-dashboard';
import { bakeHeldMs, bakePaused } from '$lib/bake-hold';
import { oldestFirst, newestFirst, earliest, isNotEarlier, instantMs } from '$lib/instant';
import { availableReleases, releaseCandidates, noReleasesOf } from '$lib/releases/registry.svelte';
import { catalogueOrder, newestOf, behindIn, catalogueBehind } from '$lib/releases/order';
import { ledgerCustomOf } from './app/app-model';
import { containsBuild } from './reach';
import type { NoReleases } from '$lib/releases/catalogue';
import { formatTimeAgoCompact, buildAge } from '$lib/utils';
import { HELD_BY_PIN, newerBuildsShown, pinSince, dashboardManagesWantedVersion, WANTED_VERSION_OWNED_REASON } from '$lib/view-models/pin-hold';
import { formatShortDuration } from '$lib/view-models/stage-advance';
import { behindOfStatus } from '$lib/view-models/behind';
import { newerReleaseCountLive } from '$lib/view-models/failed-builds';
import { failedHere, liveForPlace, waveBlockingRevisions, waveFailedRevisions } from '$lib/view-models/failed-builds';
import { failedHereVerdict, shaNamesBuild } from '$lib/view-models/deploy-risk';
import { siteCount, siteKey, placeLabel } from '$lib/view-models/regions';
import { gateDisplayName } from '$lib/view-models/rollout-gates';
import { scheduleLabelOfGate } from '$lib/view-models/gate-name';
import { gateLabel, gateLabelText, labelPart, causeText, joinCause, mapPlain, type GateLabel, type Cause } from '$lib/view-models/gate-label';
import { approvalWrite, approvalGateOf, refusingGates, deployableTags, type PlaceVerdict } from '$lib/view-models/place-verdict';
export { deployableTags, approvalWrite };
import { gateKindOf, type GateKind } from '$lib/view-models/gate-kind';
import { heldBy, windowHeld, windowNameOf, windowOpensClause } from '$lib/view-models/window-words';
import { heldHereOf, heldKeyOfHref } from '$lib/view-models/held-here.svelte';
import { displayVersionForTag, shortRevisionOrNull, shortRevision } from '$lib/version-utils';
import { TIERS as TIER_LIST, TIER_RANK as TIER_RANKS } from '$lib/view-models/sites-waves';
import { gatePrettyOf } from '$lib/view-models/gate-pretty.svelte';
import { githubAbsenceSentence } from '$lib/api/github';
import { formatWhen } from '$lib/display-time';
import { rolledBackFresh, autoRollbackView, shortRef } from '$lib/view-models/auto-rollback';
import { deployReason, deployMark } from '$lib/view-models/activity-note';
import { avatarForActor, avatarForLogin } from '$lib/github-avatar';
import { respondGithub } from '$lib/demo/github-data';
import { githubJson, rangeUrl } from './github-read.svelte';
import { rolloutStateChip } from '$lib/view-models/rollout-state-chip';
import { checkHoldSentence } from '$lib/view-models/check-hold-sentence';
import { deployActs } from '$lib/history-marks';
import { upToDateHeadline } from '$lib/view-models/up-to-date';
import * as RD from '$lib/components/home/roster/roster-data';
import { alsoApprovalAsk } from '../home/sketch/sketch-home';
import { changeBySha, homeModel as homeModelRaw, resetHomeModel, source, isLive, viewerLogin, NOW, type HomeState } from '$lib/components/home/sketch/home-data';
import { approvalRev, bumpApprovals } from './approval-rev.svelte';
import { scoped } from './derivation-scope';
/** `homeModel` once per derivation scope (the calm/quiet lenses rebuild the sketch on every call) */
const homeModel = (state: HomeState): ReturnType<typeof homeModelRaw> => scoped(`hm|${state}`, () => homeModelRaw(state));
import { stateWord as sharedWord, severity, failedWord } from './state-words';
import type { EnvPipeline, EnvState } from '$lib/view-models/home-model';
import { buildTopology, deployNameOf, siteNodeOf, upstreamOf, type AppTopology } from '$lib/view-models/sites-waves';
import type { Environment, HealthObservation, HealthCheck } from '../../../types';
import { failedHeadSince } from '../../view-models/event-age';
import { evidenceLine, failingNowList, worstOf, failureSince, poolOf, checkView, clock, type SnapCheck, type CheckView } from '../../view-models/health-failures';
import type { Rollout } from '$lib/../types';
import { stepPausedOf, kruiseRolloutsForRollout } from '$lib/pipeline';
import { placeStateWithPin } from '$lib/view-models/pin-hold';
import type { TierKey, RolloutRow, ChangeItem, ChangeGroupKey, Region as RDRegion, AppItem, ArrivalRow } from '$lib/components/home/roster/roster-data';

export {
	needsYouCount, appTiers, heldDownstream, liveLabels, pretty, isMe, TIER_NAME, GROUP_NAME, CHANGE_GROUP_NAME, TIERS, NOW, ME,
	arrivalRows
} from '$lib/components/home/roster/roster-data';
export type { RolloutRow, RolloutGroup, RestApp, Change, ChangeItem, ChangeGroupKey, GroupKey, AppItem, ArrivalRow, TierKey } from '$lib/components/home/roster/roster-data';
export { pipelineSegs, rowMeter, reachMeter, appMeter, failingAt, failStep, worstOf, meterKey } from '$lib/components/home/roster/v09/rowstate';
export type { Seg, Meter, ReachTone } from '$lib/components/home/roster/v09/rowstate';
export type { HomeState } from '$lib/components/home/sketch/home-data';

/** roster-data (the lab versions still import it) spells the approval wait "Waits for [your] approval". This is the one place that vocabulary is translated
 *  into the product's (state-words.ts), so no page prints or parses the old string; pages read `TApp.approval` / `Hold.approval` instead of matching text. */
const rosterWait = (t: string): string => t.replace(/^Waits for (your )?approval/, (_m, y: string | undefined) => sharedWord('approval', { yours: !!y })!);

/** ONE age format everywhere: the tab header's compact form ("25m", "9h", "3d"), counted from the fixture clock. */
export const ago = (iso: string | null | undefined): string => (iso ? formatTimeAgoCompact(iso, RD.NOW) : '');
/** a build's OWN age, labelled ("built 11mo ago"), in the fixture clock: the one form wherever a build's age sits beside a place or a hold */
export const builtAgo = (iso: string | null | undefined): string => (iso ? buildAge(iso, RD.NOW) : '');
export const ARRIVALS_WINDOW = '12h';

/* ═══ raw fixture access (the tab is served from this same data) ═══ */
type RawEntry = { id?: number; bakeHoldStartTime?: string; bakeHeldDuration?: string; message?: string; triggeredBy?: { kind?: string; name?: string }; bakeStartTime?: string; bakeEndTime?: string; version: { revision?: string; tag?: string; version?: string }; timestamp: string; bakeStatus?: string; bakeStatusMessage?: string; failedHealthChecks?: { name: string; message?: string }[] };
type RawRollout = { metadata: { name: string; namespace: string }; spec?: { wantedVersion?: string; bakeTime?: string }; status: { source?: string; history?: RawEntry[]; gates?: { name: string; kind?: GateKind; displayName?: string; passing?: boolean; allowedVersions?: string[] | null; message?: string }[]; wantedVersion?: string; currentVersion?: string } };
const raws = (): RawRollout[] => source().rollouts as unknown as RawRollout[];
const hrefParts = (href: string) => { const p = href.split('/').filter(Boolean); return p[0] === 'rollouts' ? { cluster: p[1], ns: p[2], name: p[3] } : null; };
/* Every release list goes through the catalogue accessors (ReleaseSlices plus status.candidates). */
type RawRel = { tag?: string; version?: string; revision?: string; created?: string };
const relsOf = (r: RawRollout | null | undefined) => availableReleases(r as unknown as Rollout) as RawRel[] | undefined;
const candsOf = (r: RawRollout | null | undefined) => releaseCandidates(r as unknown as Rollout) as RawRel[] | undefined;
/** the "no releases" state (no source, or an empty catalogue) of the Rollout behind a place's href, or undefined: THE rule every surface reads */
export const noReleasesAt = (href: string): NoReleases | undefined => noReleasesOf(rawOf(href) as unknown as Rollout) ?? undefined;
/** the retired `spec.releasesImagePolicy` a Rollout still sets (its name), or null: the notice says where it goes now */
export const legacyPolicyAt = (href: string): string | null => {
	const raw = (rawOf(href)?.spec as { releasesImagePolicy?: string | { name?: string } } | undefined)?.releasesImagePolicy;
	return (typeof raw === 'string' ? raw.split('/').pop() : raw?.name) || null;
};
/** an app none of whose rollouts has releases (by rollout name): its changes cannot be promoted */
export const noReleasesApp = (app: string): NoReleases | undefined => { const rs = raws().filter((r) => r.metadata.name === app); const ns = rs.map((r) => noReleasesOf(r as unknown as Rollout)); return rs.length > 0 && ns.every(Boolean) ? ns[0]! : undefined; };
const rawOf = (href: string) => { approvalRev(); return hrefParts(href) ? findRolloutByPath(raws(), href) : null; };
/** rollouts-alt r4-r6 (2026-12-04): the raw Rollout behind a row (its status.history feeds the 7-day deploy sparkline) */
export const rawAt = (href: string) => rawOf(href);

/** Why Roll back is refused on the rollout behind `href` (a rollout path, a query allowed): another controller owns its wanted version. The ONE reason every Roll back entry point (cards, banners, tiles, the palette) disables with; null when the dashboard may pin. */
export const rollbackOwnedReason = (href: string | null | undefined): string | null => {
	const raw = href ? rawOf(href.split(/[?#]/)[0]!) : null;
	return raw && !dashboardManagesWantedVersion(raw as unknown as Rollout) ? WANTED_VERSION_OWNED_REASON : null;
};

/* ═══ steps (defects 7, 8) ═══ */
export type StepState = 'done' | 'active' | 'fail' | 'todo' | 'hold';
/** `name` is exactly the tab's pipeline node label: 'Started', 'Stage 1'.. (numbered inside each KruiseRollout, as the tab does), 'Check'.
 *  `gate` is retired (no row has a gate node any more); kept so older callers type-check. */
export type Step = { name: string; state: StepState; gate?: boolean };
const stState = (s: string): StepState => (s === 'done' ? 'done' : s === 'fail' ? 'fail' : s === 'active' ? 'active' : 'todo');
function pipelineNodes(p: EnvPipeline | null | undefined): Step[] {
	if (!p) return [{ name: 'Started', state: 'done' }, { name: 'Check', state: 'todo' }];
	if (p.isFallback) {
		const deploy = p.tracks[0]?.stages[0]?.state ?? 'pending';
		/* defect 8: while the deploy is still rolling the tab's Check node is "Pending" (it waits for health), never active */
		return [{ name: 'Started', state: 'done' }, { name: 'Check', state: deploy === 'active' ? 'todo' : stState(deploy === 'fail' ? deploy : p.bake) }];
	}
	const out: Step[] = [{ name: 'Started', state: 'done' }];
	for (const t of p.tracks) t.stages.forEach((s, i) => out.push({ name: `Stage ${i + 1}`, state: stState(s.state) }));
	out.push({ name: 'Check', state: stState(p.bake) });
	return out;
}
/** The pipeline nodes the tab's card shows for the row, named exactly as the tab names them ('Started', 'Stage N', 'Check').
 *  - waiting for approval / held by a rule: the DEPLOYED build's finished steps, all `done`; no gate node (see `gate(row)`).
 *  - deploying / checking: exactly ONE `active` node, the live one: deploying = the stage in flight (fallback pipeline: Started), checking = Check.
 *  - failed and healthy rows: as the tab shows. */
export function stepsOf(row: Pick<RolloutRow, 'state' | 'pipeline'> & { stillChecking?: boolean }): Step[] {
	const nodes = pipelineNodes(row.pipeline);
	/* a gated place's pipeline card shows the DEPLOYED build, finished (2/2 Checked); the gate is drawn by the page from `gate(row)`, not as a node */
	if ((row.state === 'awaiting-approval' || row.state === 'held-by-rule') && !row.stillChecking && !nodes.some((n) => n.state === 'active')) return nodes.map((n): Step => ({ name: n.name, state: 'done' }));
	if (row.state === 'awaiting-approval' || row.state === 'held-by-rule') return nodes;
	if (row.state === 'checking') return nodes.map((n, i): Step => ({ name: n.name, state: i === nodes.length - 1 ? 'active' : 'done' }));
	/* r5 R1: a place WITHOUT a KruiseRollout (the fallback pipeline: Started · Check) that is deploying shows on the tab "Started done · Check DEPLOYING" (1/2 steps): the
	   deploy has been applied, the Check step is the one in flight. Staged pipelines keep the stage the tab marks active. */
	if (row.state === 'deploying' && (!row.pipeline || row.pipeline.isFallback)) return nodes.map((n, i): Step => ({ name: n.name, state: i < nodes.length - 1 ? 'done' : 'active' }));
	if (row.state === 'deploying') {
		let at = nodes.findIndex((n) => n.state === 'active');
		if (at < 0) at = nodes.findIndex((n) => n.state === 'todo' && n.name !== 'Check');
		if (at < 0) at = 0;
		return nodes.map((n, i): Step => ({ name: n.name, state: i < at ? 'done' : i === at ? 'active' : 'todo' }));
	}
	return nodes;
}
export const stepsKey = (s: Step[]) => s.map((x) => `${x.name}:${x.state}`).join('|');

/* ═══ history + path (AD round 1) ═══ */
/** The place's last healthy history entry (the History tab's "Healthy at …" row). For a gated place the deployed build is the current one and counts;
 *  for any other row the entry before the current build. */
export function lastHealthy(row: Pick<RolloutRow, 'state' | 'href'>): { build: string; at: string } | null {
	const hist = rawOf(row.href)?.status.history ?? [];
	const from = row.state === 'awaiting-approval' || row.state === 'held-by-rule' ? 0 : 1;
	const e = hist.slice(from).find((h) => (h.bakeStatus ?? 'Succeeded') === 'Succeeded');
	/* the tab prints the version tag when the app uses tags (2.64.0-64), a short SHA otherwise */
	return e ? { build: shortBuild(e.version.version ?? e.version.tag ?? e.version.revision) ?? '', at: e.timestamp } : null;
}
/** What the place's current deploy replaced, for the facts line "Replaces <build>". Normally the last healthy build before this one. After a ROLLBACK the
 *  controller writes the older version as a NEW history entry, so that older healthy entry is the SAME build the place runs now ("X replaces X");
 *  then the line names the entry the rollback displaced (the build that ran just before it), flagged `rolledBack` so the label
 *  reads "Rolled back from <build>" — the product's one rollback phrasing (history tab, activity) — instead of "Replaces". null when there is nothing different to name. */
type HistV = { version: { version?: string | null; tag?: string | null; revision?: string | null }; timestamp: string; bakeStatus?: string | null };
export function replacedFrom(hist: HistV[], lh: { build: string; at: string } | null): { build: string; at: string; rolledBack?: true } | null {
	const id = (e: HistV) => shortBuild(e.version.version ?? e.version.tag ?? e.version.revision) ?? '';
	const cur = hist[0] ? id(hist[0]) : null;
	if (!lh || cur === null || lh.build !== cur) return lh;
	const e = hist.slice(1).find((h) => id(h) !== cur);
	return e ? { build: id(e), at: e.timestamp, rolledBack: true } : null;
}
export const replacedBuild = (row: Pick<RolloutRow, 'state' | 'href'>) => replacedFrom((rawOf(row.href)?.status.history ?? []) as HistV[], lastHealthy(row));
/**
 * "N of M places on the newest build", as DATA. `n` places of the `m` counted run `build`, the app's newest build in THE ONE catalogue order
 * (releases/order.ts: the same newest the Builds card, `placesOf().newest` and the app page's ledger read; it can be a build no place runs yet).
 * A place whose Rollout has no releases is not counted (no release = not affected), unless NO place has any; a failing place on the newest build
 * counts (the tab counts by BUILD; Apps' own `onNewest` excludes failing on purpose, the app page says "2 of 3 · 1 failed").
 * Every page that prints this fact phrases it from these numbers with `reachSentence`; nothing parses the sentence back (it used to be built, then regex-read in
 * Slipway and the change page). `build` is null for an app with no catalogue.
 */
export type PathReach = { n: number; m: number; build: string | null };
export function pathReach(row: Pick<RolloutRow, 'app'>, state: HomeState = 'incident'): PathReach {
	const all = placesOf(state, row.app);
	const p = all.some((x) => !noReleasesAt(x.href)) ? all.filter((x) => !noReleasesAt(x.href)) : all;
	return { n: p.filter((x) => x.onBuild).length, m: p.length, build: p.find((x) => x.newest)?.newest ?? null };
}
/** the Gates tab's Runs-in rollup, with its unit and object spelled out (owner 2026-11-02: no bare fractions) */
export function reachSentence({ n, m }: Pick<PathReach, 'n' | 'm'>): string {
	if (m === 0) return 'Never deployed';
	const places = `${m} place${m === 1 ? '' : 's'}`;
	return n === m ? `All ${places} on the newest build` : `${n} of ${places} on the newest build`;
}
/** The Gates tab's Runs-in rollup, word for word: `reachSentence(pathReach(...))`. */
export const pathPosition = (row: Pick<RolloutRow, 'app'>, state: HomeState = 'incident'): string => reachSentence(pathReach(row, state));

/* ═══ failure reason (defect 9) ═══ */
export type FailureReason = { /** the failing check's class (glyph lookup) */ cls?: string; /** health evidence: a quiet line under the fact and whether everything recovered */ note?: string | null; recovered?: boolean; short?: string; /** the checks the banners draw evidence and Details from (poolOf), the pending count and the worst failing check's `lastChangeTime` (the age every surface prints) */ pool?: CheckView[]; pendingN?: number; since?: string | null; /** recovered: "09:34" */ recoveredAt?: string | null; check: string | null; message: string | null; phrase: string | null; line: string; /** what the failing check measures (the HealthCheck's `status.observations`, else the snapshot on the history entry): the Attention card's figure */ observations: HealthObservation[] };
/** The tab's failing-check line ("invoice-api-error-rate: error rate 8.2% over a 1% budget") and, where the history carries one that is not
 *  the generic bake sentence, the controller's own phrase ("HighErrorRate firing · paged on-call"). null unless the place is failing. */
export function failureReason(row: Pick<RolloutRow, 'group' | 'href'>): FailureReason | null {
	if (row.group !== 'failed') return null;
	const h = rawOf(row.href)?.status.history?.[0];
	if (!h) return null;
	type Snap = { name: string; message?: string; observations?: HealthObservation[] };
	/* the check the line names is one failing now when there is one (a recovered check never fronts a failing rollout), else the first */
	const hpEarly = hrefParts(row.href);
	const liveEarly = hpEarly ? ((source().healthChecks ?? []).find((i) => i.metadata.namespace === hpEarly.ns && i.metadata.name === hpEarly.name)?.healthChecks ?? []) : [];
	const snaps = (h.failedHealthChecks ?? []) as Snap[];
	/* the check failing now, even when the history record never named it; the record's first only when nothing is failing now */
	const fc = failingNowList(snaps as SnapCheck[], liveEarly as HealthCheck[])[0] as Snap | undefined;
	const generic = /^A HealthCheck reported an error/.test(h.bakeStatusMessage ?? '');
	const phrase = h.bakeStatusMessage && !generic ? h.bakeStatusMessage : null;
	const check = fc?.name ?? null, message = fc?.message ?? null;
	/* the tab's failing-check line carries the first clause of the message ("…over a 1% budget"); the rest is detail */
	const lead = message?.split(/;\s/)[0] ?? null;
	const line = check && lead ? `${check}: ${lead}` : check ?? lead ?? phrase ?? 'Failing';
	/* the live HealthCheck first (what the tab's card reads), the snapshot the controller left on the history entry otherwise */
	const hp = hrefParts(row.href);
	const live = hp ? (source().healthChecks ?? []).find((i) => i.metadata.namespace === hp.ns && i.metadata.name === hp.name)?.healthChecks.find((c) => c.metadata?.name === check) : undefined;
	const observations = (live?.status as { observations?: HealthObservation[] } | undefined)?.observations ?? fc?.observations ?? [];
	/* the worst failing observation across the history entry's checks (the live HealthChecks first, the snapshot otherwise), read from observations only */
	const liveAll = hp ? ((source().healthChecks ?? []).find((i) => i.metadata.namespace === hp.ns && i.metadata.name === hp.name)?.healthChecks ?? []) : [];
	const winStart = new Date(Math.max(Date.parse(h.timestamp ?? '') || 0, Date.parse((h as { lastRetryTimestamp?: string }).lastRetryTimestamp ?? '') || 0));
	const ev = evidenceLine(poolOf(liveAll as HealthCheck[], (h.failedHealthChecks ?? []) as SnapCheck[], winStart));
	if (ev) {
		const pool = poolOf(liveAll as HealthCheck[], (h.failedHealthChecks ?? []) as SnapCheck[], winStart);
		const pendingN = (liveAll as HealthCheck[]).filter((x) => checkView(x, winStart, (h.failedHealthChecks ?? []) as SnapCheck[]).verdict === 'pending').length;
		const since = failureSince(pool);
		return { check: ev.name, message: ev.message, phrase, line: ev.cause, cls: ev.cls, observations: ev.observations, note: ev.note, recovered: ev.recovered, short: ev.short, pool, pendingN, since, recoveredAt: ev.okSince ? clock(ev.okSince) : null };
	}
	return { check, message, phrase, line, observations };
}

/** A failed place whose checks are all OK again (what its Attention card, Fleet row and strip box read as "Failed", not "Failing"): the failure reason's own `recovered`, by href. */
export const failureRecovered = (href: string): boolean => !!failureReason({ group: 'failed', href })?.recovered;
/** A failed place with a health check failing right now (its pill reads "FAILING"); false for a deploy failure with no check involved and for all-recovered checks. The `failingNowOf` rule, by href. */
export const failingNowAt = (href: string): boolean => {
	const r = failureReason({ group: 'failed', href });
	if (!r) return false;
	if (r.pool) return r.pool.some((c) => c.verdict === 'failing');
	/* app-page-film r3 (truth): no live HealthCheck answered but the history entry names a check that fails and nothing says it recovered: the row, banner and ledger
	   already read it as failing now (failedWord of an unknown recovery is Failing), so the pill does too: one word per failure */
	return !!r.check && !r.recovered;
};
/** THE ONE age of a failed place: when its failure began (the instant the banners and the Health checks card print), null when no health evidence was kept */
/** the recovered flag of a place that is STILL failed (its newest deploy failed): history of an earlier failure is never "recovered" by the place's later health */
export const failureRecoveredNow = (href: string): boolean => rawOf(href)?.status.history?.[0]?.bakeStatus === 'Failed' && failureRecovered(href);
export const failureSinceAt = (href: string): string | null => failureReason({ group: 'failed', href })?.since ?? null;
/** a failed place's age when no live check carries one: its head entry's failure (snapshot observation, else bake end), never the deploy start */
export const failedHeadAt = (href: string): string | null => { const h = rawOf(href)?.status.history?.[0]; return h?.bakeStatus === 'Failed' ? failedHeadSince(h as never) : null; };

/* ═══ places (defect 5) ═══ */
/* the one place word lives in view-models/regions.ts (Home reads it too); re-exported for every surface that imported it from here */
export { placeLabel };

/* ═══ rollouts ═══ */
export type TRow = RolloutRow & { steps: Step[]; failure: FailureReason | null; place: string; deployedAt: string | null; /** AD f: a folded production row covers n of the app's `of` production regions (null when not folded) */ regionsOf: { n: number; of: number } | null; /** AD v2 (a): classed as an approval wait while its own deploy is still being checked (the tab shows both) */ stillChecking: boolean; /** the "no releases" state of this place's Rollout (no ReleaseSource, or a source that published nothing): it has no builds to show (null otherwise) */ noReleases: NoReleases | null };
const enrich = (r: RolloutRow): TRow => {
	const failure = failureReason(r);
	const t = r as TRow;
	t.steps = stepsOf(r);
	t.failure = failure;
	t.place = placeLabel(r);
	t.deployedAt = rawOf(r.href)?.status.history?.[0]?.timestamp ?? r.since ?? null; /* what the tab header's "9h ago" counts from */
	if (failure) {
		/* a failure whose checks have all recovered is `Failed`; `Failing` is a check failing now (state-words.ts failedWord) */
		if (failure.recovered && t.word === 'Failing') t.word = failedWord(true);
		t.cause = failure.line;
		/* the tab ages "Deployment failed … · 20m ago" from the failing bake's END (the failed check's moment), not from the deploy timestamp */
		const be = rawOf(r.href)?.status.history?.[0]?.bakeEndTime;
		if (be) t.since = be;
		/* with observation evidence the age is the worst failing check's own ("failing 6m"), the same on the hero, the cards and the Overview banner */
		if (failure.since) t.since = failure.since;
	}
	/* a Rollout with no ReleaseSource has no builds to show: its row says why, in the controller's words */
	t.noReleases = noReleasesAt(r.href) ?? null;
	void 0; /* defect 9: the row's one line of cause is the tab's failing check */
	return t;
};
/** The tab's TITLE form of the build (hello-frontend-app: "2.66.0-66"; apps without tags: the short SHA), and the META form (the SHA when it differs from the title). */
export const buildTitle = (r: Pick<RolloutRow, 'href' | 'version'>): string => {
	const v = rawOf(r.href)?.status.history?.[0]?.version;
	return (v ? shortBuild(v.version ?? v.tag ?? v.revision) : null) ?? r.version ?? '';
};
export const buildMeta = (r: Pick<RolloutRow, 'href' | 'version'>): string | null => {
	const rev = shortRevisionOrNull(rawOf(r.href)?.status.history?.[0]?.version.revision) ?? null;
	return rev && rev !== buildTitle(r) ? rev : null;
};
/** The build id the tab prints (short revision of the deployed history entry), falling back to the row's version. */
export const buildOf = (r: Pick<RolloutRow, 'href' | 'version'>): string => {
	const rev = rawOf(r.href)?.status.history?.[0]?.version.revision;
	return rev ? shortRevision(rev) : r.version ?? '';
};
/** data-truth-* attributes for a rollout row (spread onto the link). */
export function truthAttrs(r: TRow | RolloutRow): Record<string, string> {
	const t = r as TRow;
	const steps = t.steps ?? stepsOf(r);
	/* an approval's dwell is the WAITING build's (buildInQuestionFacts().since, the tab's Newer-builds age), never the row's */
	const wb = r.group === 'approval' ? buildInQuestionFacts(r) : null;
	return {
		'data-truth-state': r.state,
		'data-truth-steps': stepsKey(steps),
		'data-truth-age': t.deployedAt ?? rawOf(r.href)?.status.history?.[0]?.timestamp ?? r.since ?? '',
		'data-truth-since': wb?.since ?? r.since ?? '',
		...(wb ? { 'data-truth-wait-build': wb.build } : {}),
		'data-truth-cause': (t.failure ?? failureReason(r))?.line ?? r.cause ?? (r.state === 'awaiting-approval' ? sharedWord('approval')! : r.word),
		'data-truth-build': buildTitle(r),
		'data-truth-place': placeLabel(r)
	};
}
/* ═══ urgency: ONE order for every page ═══ */
/** production failure > failure elsewhere > approval wait > rule hold > moving > rest; newest `since` first within a class. */
export const urgencyClass = (r: Pick<RolloutRow, 'state' | 'group' | 'tier'> | null | undefined): number =>
	!r ? 9 : r.group === 'failed' ? (r.tier === 'prod' ? 0 : 1) : r.state === 'awaiting-approval' ? 2 : r.state === 'held-by-rule' ? 3 : r.state === 'deploying' || r.state === 'checking' ? 4 : 5;
export const urgency = (a: Pick<RolloutRow, 'state' | 'group' | 'tier' | 'since'> | null, b: Pick<RolloutRow, 'state' | 'group' | 'tier' | 'since'> | null): number =>
	urgencyClass(a) - urgencyClass(b) || Number(!!(b as { needsYou?: boolean } | null)?.needsYou) - Number(!!(a as { needsYou?: boolean } | null)?.needsYou) /* r34 build-fairway: within a class the viewer's OWN action (a rollback or approval only they can press) leads, so Needs you, /rollouts and /environments name one lead */ || newestFirst(a?.since, b?.since);
/** The fleet's single most urgent place: failure, approval or rule hold, else the newest moving place (calm/quiet); null when nothing is in motion. Pages exclude it from their lists. */
export function lead(state: HomeState): TRow | null {
	const r = rollouts(state).rows[0];
	return r && urgencyClass(r) <= 4 ? r : null; /* calm/quiet: with nothing urgent it is the newest moving place */
}

/** An approval gate that refuses every candidate: the tab says "waiting on an approval, N newer builds" whatever the deployed build is doing (a place can be Checking and gated at once). */
const approvalHold = (href: string): number => {
	const st = rawOf(href)?.status;
	const cands = (liveCands(st) ?? []).map((c) => c.tag ?? c.version ?? '');
	if (!cands.length) return 0;
	return approvalGateOf(st?.gates ?? [], cands) ? cands.length : 0;
};
/** THE viewer's action on a row (the one helper every page asks; hand-rolled copies are defects). data.ts answers "the viewer's action": Roll back on a failing place and Approve on an approval the
 *  signed-in viewer can give, exactly as the model labels them, and NOTHING else. A row with no action (hello-frontend-app production, a calm approval someone else gives) offers no button: its row
 *  links to the rollout tab, which answers "available actions" (Retry, Roll back, Review approval) for anyone. `state` is accepted so callers pass the page's state, but the model already carries it. */
export function actionFor(row: Pick<TRow, 'group' | 'action'>, _state?: HomeState): TRow['action'] {
	const a = row.action;
	if (!a) return null;
	if (row.group === 'failed') return a.kind === 'rollback' ? a : null;
	if (row.group === 'approval') return a.kind === 'approve' ? a : null;
	return null;
}
export function rollouts(state: HomeState, starred?: ReadonlySet<string>): ReturnType<typeof rolloutsOf> {
	/* one table per derivation scope: `rowsOf` asks for it once per (change x place) */
	return starred ? rolloutsOf(state, starred) : scoped(`rollouts|${state}`, () => rolloutsOf(state));
}
function rolloutsOf(state: HomeState, starred?: ReadonlySet<string>) {
	const R = RD.rollouts(state, starred);
	const rows = R.rows.map(enrich);
	/* the place verdict (view-models/place-verdict.ts, read by the env model) already decided awaiting-approval / held-by-rule / deploying for every place, even one whose own build is still baking (`stillChecking`) */
	for (const r of rows) r.word = rosterWait(r.word);
	rows.sort(urgency);
	for (const r of rows) r.regionsOf = r.tier === 'prod' && r.regions.length > 1 ? { n: r.regions.length, of: prodRegionCount(R.c.m as never, [r.app]) } : null;
	const order: RD.GroupKey[] = ['failed', 'approval', 'held', 'moving'];
	const groups = order.map((k) => ({ key: k, rows: rows.filter((r) => r.group === k) as TRow[], places: rows.filter((r) => r.group === k).reduce((n, r) => n + r.regions.length, 0) })).filter((g) => g.rows.length);
	/* ONE unit (AD v2 e): every count below is in PLACES (a folded prod row of 3 regions is 3 places); `rowCount` is rows */
	const places = (k: RD.GroupKey) => groups.find((g) => g.key === k)?.places ?? 0;
	const placeFigures = { unit: 'places' as const, failing: places('failed'), approval: places('approval'), held: places('held'), waiting: places('approval') + places('held'), moving: places('moving'), rowCount: rows.length };
	const figures = { ...R.figures, yourApprovals: rows.filter((r) => r.group === 'approval' && r.needsYou).length, moving: places('moving') };
	return { ...R, rows: rows as TRow[], groups, figures, placeFigures };
}
export type Rollouts = ReturnType<typeof rollouts>;

/* ═══ changes (defects 1, 2, 3, 4) ═══ */
/** AD e/f: `failure` = the failing check of the change's worst rollout row (null unless failing); `regions` = "2 of 5" for a folded production place: n = regions the fact covers, of = the app's production regions (null when the place is not folded prod). */
export type TChange = ChangeItem & { /** the person to print: the author, but never the viewer on their own change (AD v2 y) */ person: string | null; /** the approval-scope sentence when the viewer can act: "Waits for your approval · prod-ap-south · 1 of 5 regions waiting" */ scope: string | null; refLabel: string; prHref: string | null; tabHref: string | null; /** the mocked `/changes/github.com/…` page for this change */ changeHref: string | null; failure: FailureReason | null; regions: { n: number; of: number } | null; /** the author's login as the tabs print it (`who` is the same login) */ author: string | null; commitHref: string | null; prNumber: number | null;
	/** AD v2 (c): for a change waiting on an approval, the HELD build's title and author as the Overview's Newer builds lists them */
	heldBuild: { build: string; title: string | null; author: string | null; person: string | null } | null;
	/** the viewer can give the approval this change waits for (then it also shows in Mine) */
	youApprove: boolean };
const RANK_T: Record<TierKey, number> = TIER_RANKS;
const TWORD: Record<TierKey, string> = { dev: 'dev', test: 'test', staging: 'staging', prod: 'production' };
type FxChange = { repo: string; title: string; mergedAt: string; mergeCommitSha: string; kind?: string; number?: number; author?: string; htmlUrl?: string };
const chgList = (): FxChange[] => source().changes as unknown as FxChange[];
const tierOfEnv = (e: { isProdRegion: boolean; tier: string }): TierKey => (e.isProdRegion || e.tier === 'prod' ? 'prod' : e.tier === 'dev' ? 'dev' : e.tier === 'test' ? 'test' : 'staging');

/** Does a build (short revision) CARRY the change: reach.ts, the one containment rule (the change's own build or a newer build of its line, by the PR's `containedIn`). The Changes list and the change page ask this and nothing else. */
export const carriesRev = (c: Pick<ChangeItem, 'repo' | 'mergedAt' | 'title'>, rev: string, onLine = true): boolean => containsBuild(changeBuilds(c).contained, rev, { onLine });
/** the place's deploy-history entry (newest first, `i` = its position) as a build the line knows: only the place's CURRENT build can be a Custom build it still runs (historyBases) */
const entryOnLine = (onLine: (b: string | null | undefined) => boolean, h: { version: { version?: string; tag?: string; revision?: string } }, i: number): boolean => i > 0 || onLine(h.version.version ?? h.version.tag ?? h.version.revision);

/** Defect 4: the furthest tier whose deploy history contains a build that CARRIES this change (reach.ts: its own build or a later one; a skipped build rides along with the next one). */
function reachByAncestry(state: HomeState, apps: string[], c: Pick<ChangeItem, 'repo' | 'mergedAt' | 'title'>): TierKey | null {
	const m = homeModel(state);
	let best: TierKey | null = null;
	for (const a of m.apps) {
		if (!apps.some((n) => a.app.startsWith(n) || n.startsWith(a.app))) continue;
		for (const e of a.envs) {
			if (e.state === 'not-deployed') continue;
			const raw = raws().find((r) => r.metadata.name === a.app && (r.metadata.namespace === e.env || r.metadata.namespace.endsWith(`-${e.env}`)));
			/* a place the scenario shows healthy (calm masks the model's state, not the raw bake) runs its CURRENT build, whatever that entry's raw bake says */
			const onLine = releaseLineOf(state, a.app);
			const ok = (raw?.status.history ?? []).some((h, i) => {
				if ((h.bakeStatus ?? 'Succeeded') === 'Failed' && !(i === 0 && e.state !== 'failed')) return false;
				return carriesRev(c, shortRevision(h.version.revision ?? h.version.tag ?? ''), entryOnLine(onLine, h, i));
			});
			if (ok) { const t = tierOfEnv(e); if (!best || RANK_T[t] > RANK_T[best]) best = t; }
		}
	}
	return best;
}

/** `heldCarries` for a change as the Changes pages hold it (repo + mergedAt), its sha read from the fixture's own change record. */
export function heldCarriesChange(href: string, app: string, c: { repo: string; mergedAt: string; title?: string }): boolean {
	return heldCarries(href, app, { repo: c.repo, mergedAt: c.mergedAt, title: c.title ?? '' });
}
/** Does the build an approval at `href` holds (its live release candidates) BE this change's build, or carry it (a later build on the same line)? Matched by build, never by app: shipping-api 3.28.0 is not held by an approval on 3.26.0. */
export function heldCarries(href: string, _app: string, c: Pick<ChangeItem, 'repo' | 'mergedAt' | 'title'>): boolean {
	const cands = liveCands(rawOf(href)?.status) ?? [];
	return cands.some((x) => carriesRev(c, shortRevision(x.revision ?? x.tag ?? '')));
}
/** AD d: the places (at `reach` tier) that run a build carrying this change and are not failing/held; the latest arrival is when the change is fully there. */
function livePlaces(state: HomeState, apps: string[], c: Pick<ChangeItem, 'repo' | 'mergedAt' | 'title'>, reach: TierKey | null, includeHeld = false): { href: string; at: string; n: number; label: string } | null {
	if (!reach) return null;
	const m = homeModel(state);
	const found: { href: string; at: string; label: string }[] = [];
	for (const a of m.apps) {
		if (!apps.some((n) => a.app.startsWith(n) || n.startsWith(a.app))) continue;
		for (const e of a.envs) {
			if (tierOfEnv(e) !== reach || ['not-deployed', 'failed', ...(includeHeld ? [] : ['awaiting-approval', 'held-by-rule'])].includes(e.state)) continue;
			const raw = rawOf(e.href);
			const hist = [...(raw?.status.history ?? [])].reverse(); /* oldest first */
			const onLine = releaseLineOf(state, a.app);
			const first = hist.find((h, i) => {
				if ((h.bakeStatus ?? 'Succeeded') === 'Failed' && !(i === hist.length - 1 && e.state !== 'failed')) return false; /* the current entry of a place the scenario shows healthy runs */
				return carriesRev(c, shortRevision(h.version.revision ?? h.version.tag ?? ''), entryOnLine(onLine, h, hist.length - 1 - i));
			});
			if (first) found.push({ href: e.href, at: first.timestamp, label: e.label });
		}
	}
	if (!found.length) return null;
	found.sort((p, q) => newestFirst(p.at, q.at));
	return { href: found[0].href, at: found[0].at, n: new Set(found.map((f) => f.label)).size, label: found[0].label };
}

/** The production regions an app (or a set of apps) runs in: the denominator of "2 of 5 regions". */
function prodRegionCount(m: { apps: { app: string; envs: { isProdRegion: boolean; tier: string; state: string; label: string }[] }[] }, apps: string[]): number {
	/* distinct region NAMES across the apps; a regionless prod place ("prod") is not a region, so an app with one prod rollout has no "n of m" */
	const labels = new Set<string>();
	for (const a of m.apps) if (apps.includes(a.app)) for (const e of a.envs) if (tierOfEnv(e) === 'prod' && e.state !== 'not-deployed' && siteKey(e.label) !== 'default') labels.add(e.label);
	return labels.size;
}

export function changes(state: HomeState, opts: { rolledBackLands?: boolean } = {}) {
	const C = RD.changes(state, opts);
	const m = homeModel(state);
	const R = rollouts(state);
	const items = C.items as TChange[];
	for (const i of items) i.fact = rosterWait(i.fact);
	/* a change failing in a place whose checks have all recovered reads `Failed in …` (state-words.ts failedWord) */
	for (const i of items) if (i.group === 'failed' && i.href && failureRecovered(i.href)) i.fact = i.fact.replace(/^Failing\b/, failedWord(true));
	/* held places by label/app for linking a downstream-held change to the held tab */
	const heldTab = (apps: string[], where: string): string | null => {
		const tier: TierKey | null = where.endsWith('prod regions') || where === 'production' ? 'prod' : null;
		for (const a of m.apps) {
			if (!apps.includes(a.app)) continue;
			for (const e of a.envs)
				if ((e.state === 'awaiting-approval' || e.state === 'held-by-rule') && (tier ? tierOfEnv(e) === 'prod' : e.label === where)) return e.href;
		}
		return null;
	};
	/* AD (5): the same #N in two repos anywhere in the fixture is qualified, whether or not both are on screen */
	const refRepos = new Map<string, Set<string>>();
	for (const c of chgList()) if (c.kind === 'pr' && c.number != null) { const k = `#${c.number}`; refRepos.set(k, (refRepos.get(k) ?? new Set()).add(c.repo)); }
	const refCount = new Map<string, number>();
	for (const i of items) refCount.set(i.ref, (refCount.get(i.ref) ?? 0) + 1);
	for (const i of items) {
		i.prHref = null;
		i.tabHref = null;
		/* defect 1: a rolled-back place whose current build carries the change again is live, not failed */
		if (i.rolledBack) {
			const env = m.apps.filter((a) => i.apps.includes(a.app)).flatMap((a) => a.envs).find((e) => e.myChanges.some((c) => c.ref === i.ref && c.state === 'rolled-back' && c.liveAgain));
			if (env) {
				i.group = 'landed'; i.glyph = 'arrived'; i.rolledBack = false;
				i.where = placeLabel({ tier: tierOfEnv(env), regions: [env.label] });
				i.fact = `Deployed again in ${i.where} after a rollback`;
				i.since = env.arrivedAt ?? i.since; i.reach = tierOfEnv(env); i.at = i.reach; i.href = env.href;
			}
		}
		/* defect 2: a change waiting downstream links to the place that holds it */
		if (i.group === 'waiting' && /^(Waiting for approval|Held|Waits on)/.test(i.fact)) {
			const h = heldTab(i.apps, i.where);
			if (h) { i.tabHref = h; i.prHref = i.href.startsWith('http') ? i.href : null; i.href = h; }
		}
		/* defect 4 (+AD a,b,d): landed means arrived at the app's last environment; reach is by ancestry, not by exact sha. Applies to mine and
		   team alike. The change links to a place that is LIVE with it, and its age counts from that place's arrival (one `since` per change). */
		if (i.group === 'landed' && !i.rolledBack) {
			const ch = chgList().find((c) => i.repo === c.repo && c.mergedAt === i.mergedAt);
			const sha = shortRevisionOrNull(ch?.mergeCommitSha) ?? null;
			const reach = reachByAncestry(state, i.apps, i) ?? i.reach;
			const last = i.tiers[i.tiers.length - 1];
			const live = livePlaces(state, i.apps, i, reach);
			i.reach = reach; i.at = reach;
			if (live) { i.tabHref = live.href; i.prHref = i.href.startsWith('http') ? i.href : null; i.href = live.href; i.since = live.at; }
			if (reach && last && RANK_T[reach] < RANK_T[last]) {
				const next = i.tiers.find((t) => RANK_T[t] > RANK_T[reach]);
				i.group = 'moving'; i.glyph = 'rest';
				i.fact = `In ${TWORD[reach]} · not in ${next ? TWORD[next] : 'the next environment'} yet`;
				i.where = TWORD[reach];
				/* AD v2 (a): the next tier's place is gated by an approval (even while it checks its own deploy): the change waits for approval there */
				/* a pure promotion hold (held-by-rule) is the same wait: the change page says "Held in staging", so the list does too (2026-11-13: checkout-edge #89) */
				const gated = next ? R.rows.find((r) => i.apps.includes(r.app) && r.tier === next && ((r.state === 'awaiting-approval' && heldCarries(r.href, r.app, i)) || r.state === 'held-by-rule')) : null; /* truth (r2e B): an approval gates THIS change only when the build it holds is the change's build or carries it (an older held build gates nothing of a newer change) */
				if (gated) { const appr = gated.state === 'awaiting-approval'; i.group = 'waiting'; i.glyph = appr ? 'approval' : 'held'; i.where = gated.regionsOf || gated.regions.length > 1 ? `${gated.regions.length} prod regions` : gated.place; i.fact = appr ? `${sharedWord('approval')} in ${i.where}` : `Held in ${i.where}`; i.tabHref = gated.href; i.href = gated.href; i.since = gated.since ?? i.since; }
			} else if (reach) {
				/* one rule for every landed change: regions that RUN a build carrying it (a held place still runs its deployed build), named when one, counted when several */
				const runs = reach === 'prod' ? livePlaces(state, i.apps, i, 'prod', true) : null;
				i.where = reach === 'prod' ? (runs ? (runs.n > 1 ? `${runs.n} prod regions` : placeLabel({ tier: 'prod', regions: [runs.label] })) : live ? placeLabel({ tier: 'prod', regions: [live.label] }) : i.where) : reach;
				i.fact = reach === last || reach === 'prod' ? `In ${i.where}${reach !== 'prod' ? ' · its last environment' : ''}` : `In ${i.where}`;
			}
		}
		/* the rows' own age wins when the change links to a rollout row: one fact, one age */
		if (i.group !== 'landed') { const lr = R.rows.find((r) => r.href === i.href); if (lr?.since && i.group !== 'moving') i.since = lr.since; }
		/* defect 3: a ref that exists in another repo too is qualified with its repo */
		i.refLabel = i.ref.startsWith('#') && (((refRepos.get(i.ref)?.size ?? 0) > 1) || (refCount.get(i.ref) ?? 0) > 1) ? `${i.repo}${i.ref}` : i.ref;
	}
	for (const i of items) {
		i.fact = i.fact.replace(/ on check ([a-z0-9-]+)/, (_m, n: string) => ` on ${gateDisplayName(n, i.href ? prettyOfGate(i.href, n) : null)}`); /* AD v2 (q): gate names as the Gates tab prints them */
		i.heldBuild = null; i.youApprove = false; i.scope = null;
		if (i.group === 'waiting' && /^Waiting for approval/.test(i.fact)) {
			const hr = R.rows.find((r) => r.href === i.href && r.state === 'awaiting-approval');
			if (hr) {
				const hb = candidateBuilds(hr)[0];
				i.heldBuild = hb ? { ...hb, person: personOf(hb.author) } : null;
				i.youApprove = hr.needsYou;
				if (hr.needsYou) { const sc = approvalScope(hr, state); i.scope = sc.sentence; i.mine = true; i.fact = sc.sentence; }
			}
		}
		i.failure = i.group === 'failed' ? (R.rows.find((r) => r.href === i.href)?.failure ?? failureReason({ group: 'failed', href: i.href })) : null;
		/* AD (2): "n of m" is the tab's prod n/of: production regions that RUN a build carrying the change, over the app's production regions */
		const ofProd = prodRegionCount(m, i.apps);
		const chg = chgList().find((c) => c.repo === i.repo && c.mergedAt === i.mergedAt) ?? chgList().find((c) => c.title === i.title);
		const nProd = ofProd > 1 ? (livePlaces(state, i.apps, i, 'prod', true)?.n ?? 0) : 0;
		i.regions = ofProd > 1 ? { n: nProd, of: ofProd } : null;
		/* AD (3)(4): links to the change itself and its author's login, from the fixture's own change record */
		i.author = chg?.author ?? null;
		if (chg?.author) i.who = chg.author;
		i.person = personOf(chg?.author ?? i.who);
		i.prNumber = chg?.kind === 'pr' ? chg.number ?? null : null;
		i.prHref = chg?.kind === 'pr' ? chg.htmlUrl ?? null : null;
		i.commitHref = chg?.kind !== 'pr' ? chg?.htmlUrl ?? null : null;
		i.changeHref = chg?.htmlUrl ? '/changes/github.com' + new URL(chg.htmlUrl).pathname.replace(/\/commit\//, '/') : null;
	}
	const order: ChangeGroupKey[] = ['failed', 'waiting', 'moving', 'landed'];
	const sortIt = (a: ChangeItem, b: ChangeItem) => newestFirst(a.since, b.since);
	/* AD c: ONE derivation of every figure; header, chips and groups all read `totals`. rolled-back changes are their own count, never in a group total. */
	const tally = (xs: ChangeItem[]) => {
		const t = { failed: 0, waiting: 0, moving: 0, landed: 0, rolledBack: 0, total: xs.length };
		for (const x of xs) { if (x.rolledBack) t.rolledBack++; else t[x.group]++; }
		return t;
	};
	const totals = { mine: tally(items.filter((i) => i.mine)), team: tally(items.filter((i) => !i.mine)), all: tally(items) };
	/* AD: the lead change = the one `lead(state)` carries when it is yours, else the most urgent of yours by the same order */
	const L = lead(state);
	const cls = (i: ChangeItem) => (i.rolledBack ? 9 : i.group === 'failed' ? (/production|prod regions/.test(i.where) ? 0 : 1) : i.group === 'waiting' ? (i.fact.startsWith(sharedWord('approval')!) ? 2 : 3) : 5);
	const mineAll = items.filter((i) => i.mine);
	const leadChange: TChange | null =
		(L && (mineAll.find((i) => i.href === L.href) ?? mineAll.find((i) => L.change?.ref === i.ref && i.apps.includes(L.app)))) ||
		[...mineAll].filter((i) => cls(i) <= 3).sort((a, b) => cls(a) - cls(b) || sortIt(a, b))[0] || null;
	const group = (mine: boolean) => order.map((k) => ({ key: k, rows: items.filter((i) => i.mine === mine && i.group === k).sort((a, b) => Number(b === leadChange) - Number(a === leadChange) || sortIt(a, b)) })).filter((g) => g.rows.length);
	return {
		...C, items, mine: group(true), team: group(false), totals, lead: leadChange,
		/* kept for older callers; same numbers as `totals` */
		figures: { failing: totals.mine.failed, waiting: totals.mine.waiting, moving: totals.mine.moving, teamFailing: totals.team.failed }
	};
}
export type Changes = ReturnType<typeof changes>;
/** The avatar for a GitHub login (a change's or commit's author): the signed-in account's picture, else GitHub's public picture for that login (github-avatar.ts says when). */
export function avatarSrc(login: string | null | undefined): string | undefined {
	return avatarForLogin(login, source().github);
}
/** The avatar for a Kubernetes identity (a deploy's `triggeredBy`, an approver): the signed-in account's picture when it is them, else none (initials). */
export function actorSrc(name: string | null | undefined): string | undefined {
	return avatarForActor(name, source().github);
}
/** Why the changes lists are empty when GitHub is the reason (null when the list is the answer): the sentence the product uses everywhere GitHub is absent (githubAbsenceSentence). 'loading' while the first answer is on its way, so a page never says "nothing" before it knows. */
export type GithubAbsence = { kind: 'loading' | 'absent' | 'error'; title: string; sentence: string; /** true when the reader can fix it themselves: GitHub is set up here but they have not connected (QA #20) */ connect: boolean };
/** The pure part of `githubAbsence`: the sentence and the remedy for one `changesState`. */
export function absenceFor(state: string): GithubAbsence | null {
	if (state === 'ok') return null;
	if (state === 'loading') return { kind: 'loading', title: '', sentence: '', connect: false };
	if (state === 'error') return { kind: 'error', title: 'Changes could not be read', sentence: 'GitHub did not answer.', connect: false };
	return { kind: 'absent', title: 'Changes need GitHub', sentence: githubAbsenceSentence({ configured: state === 'not_connected' ? true : false, connected: false }), connect: state === 'not_connected' };
}
export function githubAbsence(): GithubAbsence | null {
	return absenceFor(source().changesState);
}
/** THE one answer to "which change does this approval release, and who wrote it": the identity of the build the gate holds (buildInQuestionFacts), the person by display name; `you` when the viewer wrote it.
 *  Home, Rollouts and Changes all print this, so one approval is one change everywhere. */
export function approvalIdentity(row: Pick<RolloutRow, 'app' | 'href'>): { ref?: string; title?: string; person?: string; login?: string; you: boolean } {
	const wb = buildInQuestionFacts(row);
	const idn = wb ? buildIdentity(wb.build, row.href) : null;
	const author = idn?.author ?? wb?.author ?? null;
	const you = isViewer(author);
	return { ref: idn?.pr ? `#${idn.pr}` : undefined, title: idn?.title ?? wb?.title ?? undefined, person: you ? undefined : personName(author) ?? undefined, login: you ? undefined : author ?? undefined, you };
}
/** a login as a person's name (the display-name helper every page uses) */
export const personName = (login: string | null | undefined): string | null => { const p = personOf(login); return p ? RD.pretty(p) ?? p : null; };
export type Changes24h = { landed: number; failed: number; rolledBack: number; medianToProdMs: number | null };
/** Over the last 24 h of the fixture clock: changes that landed, are failing, were rolled back, and the median merge → production time of those that reached production. */
export function changes24h(state: HomeState, view: 'mine' | 'team'): Changes24h {
	const since = NOW.getTime() - 24 * 3600e3;
	const xs = changes(state).items.filter((i) => (view === 'mine') === i.mine && Date.parse(i.since ?? i.mergedAt) >= since);
	const ms = xs.filter((i) => i.group === 'landed' && !i.rolledBack && i.reach === 'prod').map((i) => Date.parse(i.since ?? i.mergedAt) - Date.parse(i.mergedAt)).filter((x) => x >= 0).sort((a, b) => a - b);
	return { landed: xs.filter((i) => i.group === 'landed' && !i.rolledBack).length, failed: xs.filter((i) => i.group === 'failed' && !i.rolledBack).length, rolledBack: xs.filter((i) => i.rolledBack).length, medianToProdMs: ms.length ? ms[Math.floor(ms.length / 2)] : null };
}
/** data-truth-* for a change row: the linked place's own facts when a rollout row carries it, else the change's. */
export function changeTruth(c: TChange, state: HomeState = 'incident'): Record<string, string> {
	const row = rollouts(state).rows.find((r) => r.href === c.href);
	return row
		? { ...truthAttrs(row), 'data-truth-age': c.since ?? '', 'data-truth-place': c.where }
		: { 'data-truth-state': '', 'data-truth-steps': '', 'data-truth-age': c.since ?? '', 'data-truth-cause': '', 'data-truth-build': '', 'data-truth-place': c.where };
}

/* ═══ environments (defects 5, 6) ═══ */
export type Region = RDRegion & { regionless: false; places: { app: string; href: string; state: EnvState }[] };
export type RegionlessProd = { label: 'production'; regionless: true; apps: number; worst: RDRegion['worst']; failing: number; waiting: number; moving: number; rest: number; href: string; places: { app: string; href: string; state: EnvState }[] };
export function environments(state: HomeState) {
	const E = RD.environments(state);
	const R = rollouts(state);
	const prod = R.c.tiers.find((t) => t.key === 'prod');
	const by = new Map<string, { app: string; href: string; state: EnvState }[]>();
	/* AD v2 (a): places the tab shows as approval-gated count as approvals everywhere */
	/* a place still baking its own build reads the place verdict (its approval / rule hold), the same state the row reads: nothing here decides awaiting-approval on its own */
	const stateOf = (p: { href: string; state: EnvState }): EnvState => { const v = p.state === 'checking' || p.state === 'deploying' ? verdictAt(p.href, state) : null; return v && v.state !== 'running' ? v.state : p.state; };
	for (const p of prod?.places ?? []) by.set(p.label, [...(by.get(p.label) ?? []), { app: p.app, href: p.href, state: stateOf(p) }]);
	const build = (label: string, ps: { app: string; href: string; state: EnvState }[]) => {
		const worst = [...ps].sort((a, b) => severity(a.state) - severity(b.state))[0];
		const n = { failing: 0, waiting: 0, moving: 0, rest: 0 };
		for (const p of ps) { if (p.state === 'failed') n.failing++; else if (p.state === 'awaiting-approval' || p.state === 'held-by-rule') n.waiting++; else if (p.state === 'deploying' || p.state === 'checking') n.moving++; else n.rest++; }
		return { label, apps: ps.length, ...n, worst: (n.failing ? 'failed' : n.waiting ? 'waiting' : n.moving ? 'deploying' : 'rest') as RDRegion['worst'], href: worst.href, places: ps };
	};
	const regions: Region[] = [...by.entries()].filter(([l]) => siteKey(l) !== 'default').map(([l, ps]) => ({ ...build(l, ps), regionless: false as const }))
		.sort((a, b) => b.failing - a.failing || b.waiting - a.waiting || b.apps - a.apps || a.label.localeCompare(b.label));
	const rlAll = [...by.entries()].filter(([l]) => siteKey(l) === 'default').flatMap(([, ps]) => ps);
	const rl = rlAll.length ? rlAll : undefined;
	const regionless: RegionlessProd | null = rl ? { ...build('production', rl), label: 'production', regionless: true } : null;
	/* AD k: one unit per tier. apps = distinct apps; places = environments across apps (a place is one app in one environment/region);
	   failing/moving/waiting/rest are counted in PLACES and sum to `places`. `regions` = distinct production regions (prod only). */
	const tiers = E.tiers.map((t) => {
		const flip = R.rows.filter((r) => r.stillChecking && r.tier === t.key).reduce((n, r) => n + r.regions.length, 0);
		const moving = t.moving - flip, waiting = t.waiting + flip;
		return {
		...t, moving, waiting, rows: R.rows.filter((r) => r.tier === t.key), unit: 'places' as const,
		counts: { apps: t.apps, places: t.places, regions: t.key === 'prod' ? regions.length + (regionless ? 1 : 0) : null, failing: t.failing, moving, waiting, rest: t.places - t.failing - moving - waiting },
		regions: t.key === 'prod' ? regions.length + (regionless ? 1 : 0) : null
		};
	});
	return { R, tiers, regions, regionless };
}
export type Environments = ReturnType<typeof environments>;

/* ═══ apps ═══ */
/** AD h: a build id is cut to 7 only when it is a git SHA (8-40 hex); tags like "4.42.0-42" are never truncated. */
export const shortBuild = shortRevisionOrNull; /* the one 7-character rule (version-utils) */
const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-(\d+))?$/;
const semverCmp = (a: string, b: string): number => { const x = SEMVER.exec(a)!, y = SEMVER.exec(b)!; for (let k = 1; k <= 4; k++) { const d = +(x[k] ?? 0) - +(y[k] ?? 0); if (d) return d; } return 0; };
/** the failing build is reported separately from the newest build (AD j) */
/** The app's builds in the release catalogue's ONE order (oldest first, releases/order.ts), read off the places that have releases (no release = not affected: such a place is not counted). */
const orderOfEnvs = (envs: readonly { href: string }[]): string[] => catalogueOrder(envs.filter((e) => !noReleasesAt(e.href)).map((e) => streamBuilds(e.href)));
/** The app's catalogue order for surfaces that hold only an app name (Slipway, Facia, the Gates tab). */
export const appOrder = (app: string, state: HomeState = 'incident'): string[] => orderOfEnvs(placesOf(state, app));
/** The newest build of the app: the catalogue's newest by slice order, even when it failed. Only an app with no catalogue at all falls back to the highest build any place runs (`fallback`). */
const newestOfApp = (order: readonly string[], fallback: string | null): string | null => newestOf(order) ?? fallback;
/** the app's deployed places with the app-wide newest build marked (newest = highest semver tag, else latest merge, else latest arrival) */
/** additive (r4 /rollouts, At rest rows): an app's deployed places with the newest build; exported for the At rest fold's build and age columns */
export function placesOf(state: HomeState, app: string): (AppPlace & { newest: string | null })[] {
	return scoped(`placesOf|${state}|${app}`, () => placesOfRaw(state, app));
}
function placesOfRaw(state: HomeState, app: string): (AppPlace & { newest: string | null })[] {
	const envs = (homeModel(state).apps.find((x) => x.app === app)?.envs ?? []).filter((e) => e.state !== 'not-deployed' && e.version);
	const newestEnv = [...envs].sort((p, q) => {
		const pv = shortBuild(p.version)!, qv = shortBuild(q.version)!;
		if (SEMVER.test(pv) && SEMVER.test(qv)) return semverCmp(qv, pv);
		const pc = changeBySha(app, pv)?.mergedAt, qc = changeBySha(app, qv)?.mergedAt;
		if (pc && qc && pc !== qc) return newestFirst(pc, qc);
		return newestFirst(p.arrivedAt, q.arrivedAt);
	})[0];
	const order = orderOfEnvs(envs);
	const newest = newestOfApp(order, newestEnv ? shortBuild(newestEnv.version) : null);
	return envs.map((e) => ({ env: e.env, label: e.label, tier: tierOfEnv(e), state: e.state, bakePaused: !!e.bakePaused && (e.state === 'checking' || e.state === 'deploying'), rolledBack: rolledBackAt(e.href), pinned: e.pinned, href: e.href, version: shortBuild(e.version), currency: currencyOfPlace(e.href, shortBuild(e.version), newest), onNewest: currencyOfPlace(e.href, shortBuild(e.version), newest) === 'newest' && e.state !== 'failed', onBuild: currencyOfPlace(e.href, shortBuild(e.version), newest) === 'newest', behind: behindIn(order, shortBuild(e.version)) ?? 0, pipeline: e.pipeline ?? null, newest }));
}
export type AppFailing = { build: string | null; place: string; href: string; line: string };
/**
 * A place's standing against the app's newest build, ONE state:
 *   'newest' = runs the newest build, 'behind' = runs an older one, 'none' = its Rollout has no releases (ReleaseSourceRequired), so it is EXCLUDED from currency.
 * Why it exists: with no releases there is no newest to be on and nothing to be behind, so such a place is neither counted "on the newest" nor "behind",
 * is never a promotion target, and carries no currency word; its health is all that is said of it ("No releases yet" where a surface has room for text).
 * Every reader that turns `!onNewest` into "behind" must check `currency !== 'none'` first (onNewest/onBuild are false for it).
 */
export type PlaceCurrency = 'newest' | 'behind' | 'none';
/** the place's Rollout was automatically rolled back less than a day ago: the rollback banner's own test (`rolledBackFresh`) */
export const rolledBackAt = (href: string): boolean => rolledBackFresh(rawOf(href) as never, NOW);
/** round 7 (/apps ?opt=f*): when the controller rolled this place back (its history head's timestamp), null when it did not (inside the fresh window) */
export const rolledBackSince = (href: string): string | null => {
	const r = rawOf(href) as unknown as Rollout | null;
	return r && rolledBackFresh(r as never, NOW) ? (r.status?.history?.[0]?.timestamp ?? null) : null;
};
/** a canary step of the place's deploy waits for a person (`stepPausedOf` over the fleet source's KruiseRollouts): every rollout tab's header reads it, so the pill says Paused as the Overview does */
export const stepPausedAt = (href: string): boolean => {
	const r = rawOf(href) as unknown as Rollout | null;
	if (!r) return false;
	const s = source();
	return stepPausedOf(r, kruiseRolloutsForRollout(r, (s.kustomizations ?? []) as never, (s.kruiseRollouts ?? []) as never), s.rolloutTests as never);
};
export type AppPlace = { env: string; label: string; tier: TierKey; state: EnvState; /** baking with the clock stopped by a not-Healthy check, or a canary step waiting for a person: reads Paused, still in flight (state stays checking / deploying) */ bakePaused: boolean; /** the controller rolled this place back inside the last 24h (`rolledBackFresh`): the app reads "Rolled back" while nothing worse is going on */ rolledBack?: boolean; /** a pin holds newer builds here: beside the state, never in it */ pinned: boolean; href: string; version: string | null; currency: PlaceCurrency; onNewest: boolean; /** runs the newest BUILD whatever its health (the Gates tab's count) */ onBuild: boolean; /** builds of the catalogue's order newer than the one it runs (releases/order.ts); 0 for a place without releases or on a build outside the order */ behind: number; /** the place's Deployment pipeline: the strand an At rest row draws */ pipeline?: EnvPipeline | null };
/** the place's currency against `newest` (see PlaceCurrency) */
const currencyOfPlace = (href: string, version: string | null, newest: string | null): PlaceCurrency => noReleasesAt(href) ? 'none' : version === newest ? 'newest' : 'behind';
export type TApp = Omit<AppItem, 'newest' | 'onNewest' | 'fact'> & {
	row: TRow | null;
	/** AD g/h: the newest build the app has ANYWHERE (not the most common one), never truncated unless a SHA */
	newest: string | null;
	/** places running `newest`, of `places` deployed places (same unit: places) */
	onNewest: number;
	/** the outcome line; a held app names its blocker ("Waits on payments-svc in staging") (AD i) */
	fact: string;
	blocker: string | null;
	/** the "no releases" state when every place of the app has no releases (no source, or an empty catalogue), else null */
	noReleases: NoReleases | null;
	/** places that deployed but failed: the app page's "2 of 3 on the newest · 1 failed" suffix. onNewest never includes them. */
	failedCount: number;
	/** the app's worst region: how many releases behind the newest, and where */
	behind: { n: number; place: string } | null;
	/** the rollout tab of the place the outcome line names */
	outcomeHref: string;
	failing: AppFailing | null;
	/** the picked place waits for an approval: structured, so pages never match the fact's text */
	approval: boolean;
	/** every hold the app has, each as a sentence ("Waits on payments-svc in 2 prod regions", "Pinned to 4.40.0-40 in af-south-1"); `outcome` = fact + holds */
	holds: string[];
	/** the same holds, typed (a promotion hold carries its label): `holds[i] === causeText(holdCauses[i])`; a surface that draws reads this, a sink reads `holds` */
	holdCauses: Cause[];
	/** `fact` typed: `fact === causeText(factCause)` */
	factCause: Cause;
	outcome: string;
	placeList: AppPlace[];
	/** production regions of the app and how many run the newest build (the tab's "prod 0/5") */
	prod: { regions: number; onNewest: number };
};
/** the place an app's outcome names: failing, then needs-you, then moving, then held; production first among equals, newest since first */
function pickPlace(rows: TRow[]): TRow | null {
	/* r39 coordinator (a): the headline is the MOST SEVERE state (state-words `severity`: failing, waiting for approval, held, checking, deploying); within one state the viewer's own action first */
	const c = (r: TRow) => severity(r.state) * 2 + (r.needsYou ? 0 : 1);
	return [...rows].sort((p, q) => c(p) - c(q) || Number(q.tier === 'prod') - Number(p.tier === 'prod') || newestFirst(p.since, q.since))[0] ?? null;
}
/** one outcome grammar for a change and an app (roster-data's, kept verbatim) */
/** a failure whose checks all recovered reads `Failed in …`; `Failing in …` is a check failing now (state-words.ts failedWord) */
export const outcomeOf = (w: TRow): string =>
	w.group === 'failed' ? `${failedWord(!!w.failure?.recovered)} in ${w.where}` : w.state === 'awaiting-approval' ? `${sharedWord('approval')} in ${w.where}`
	: w.group === 'moving' ? `${w.word} ${w.state === 'deploying' ? 'to' : 'in'} ${w.where}`
	: `${/^Held by (?!a rule)/.test(w.word) ? w.word : 'Held'} in ${w.where}`;
/** QA #23: the place's release stream, oldest first, as the builds are named everywhere (`status.availableReleases`). A build in it is a RELEASE of the app, whatever place runs it today. */
export function streamBuilds(href: string): string[] {
	const rel = relsOf(rawOf(href)) ?? [];
	return rel.map((r) => shortBuild(r.version ?? r.tag ?? r.revision) ?? '').filter(Boolean);
}
/** the published pretty name of a gate on the rollout at `href` (cluster + namespace scoped), or null until its detail was fetched */
const prettyOfGate = (href: string, gate: string): string | null => {
	const h = hrefParts(href);
	if (!h) return null;
	/* the loaded gate object's name wins; until then the API's summary `displayName` (same annotation, served on the list) */
	/* a gate its schedule owns reads as its window even when its own object carries no pretty name yet (the schedule's managedGates is the join) */
	return gatePrettyOf(h.cluster, h.ns, gate) ?? rawOf(href)?.status?.gates?.find((g) => g.name === gate)?.displayName ?? scheduleLabelOfGate(source().schedules?.get(h.cluster), h.ns, gate);
};
/** QA #12 — THE ONE "how many builds behind" of a place, for every surface (Apps tile, app strip + ledger, Environments, Runs-in, the tab's header):
 *  the length of the tab's "Newer builds" list (`status.releaseCandidates`); only a rollout that carries no such list falls back to its position in `availableReleases`. */
/**
 * THE ONE "N BEHIND" OF A PLACE (dedup pass 4, coordinator 2026-11-13): the catalogue distance (releases/order.ts catalogueBehind, through newestBuild); the place's
 * own list only counts a build the catalogue does not contain. 0 when the place runs the newest or has no releases. The strips, ledger, tiles, Builds card,
 * the Rollouts rest row and the rollout cards (view-models/behind.ts behindInCatalogue) all print this number.
 */
export function behindOfPlace(href: string, app = ''): number {
	if (noReleasesAt(href)) return 0;
	return newestBuild({ app, href, state: 'healthy', word: '' } as never)?.count ?? 0;
}
/** `behindOfPlace` for a surface that prints it beside "on the newest" (the Rollouts rest row): null until the fleet has answered, so no count is later corrected */
export const placeBehind = (href: string, app: string, settled: boolean): number | null => {
	if (!settled) return null;
	/* an UNKNOWN lag (the running build is in no catalogue and the place's own list cannot say either) is no count, never 0 / "On the newest" (batch4 #3d, QA17) */
	if (!noReleasesAt(href)) {
		const here = placesOf('incident', app).find((p) => p.href === href)?.version ?? null;
		if (behindIn(appOrder(app), here) === null && newerReleaseCountLive(rawOf(href) as never, envsOfSource()) === null) return null;
	}
	return behindOfPlace(href, app);
};
export type RunsIn = { /** the catalogue distance (behindIn): null when the build is not in the catalogue (unknown lag) or the place is not behind */ behind: number | null; label: string; tier: TierKey; build: string | null; word: string; href: string; state: EnvState };
/** The Gates tab's Runs-in rows for an app: one per deployed place in the tab's order, with the build as the tab prints it and its word ("on the newest" / "N behind" / "failing"). */
export function runsIn(app: string, state: HomeState = 'incident'): RunsIn[] {
	const order = appOrder(app, state);
	return placesOf(state, app).map((p) => {
		const behind = behindIn(order, p.version);
		return { behind: p.onNewest || p.currency === 'none' ? null : behind, label: placeLabel({ tier: p.tier, regions: [p.label] }), tier: p.tier, build: p.version, href: p.href, state: p.state, word: p.state === 'failed' ? 'failing' : p.currency === 'none' ? '' : p.onNewest ? 'on the newest' : behind != null ? `${behind} behind` : 'behind' };
	});
}

export function apps(state: HomeState) {
	const A = RD.apps(state);
	const R = rollouts(state);
	const m = homeModel(state);
	const causes = heldCauses(state);
	const inboundTiers = new Map<TierKey, Inbound[]>();
	const inboundOf = (t: TierKey): Inbound[] => { let x = inboundTiers.get(t); if (!x) inboundTiers.set(t, (x = inbound(state, t))); return x; };
	const items = A.items.map((a): TApp => {
		const rows = R.rows.filter((r) => r.app === a.app);
		const w = pickPlace(rows);
		const envs = (m.apps.find((x) => x.app === a.app)?.envs ?? []).filter((e) => e.state !== 'not-deployed' && e.version);
		/* newest = the highest build among all places: semver tags by number, else the build merged latest, else the latest arrival */
		const newestEnv = [...envs].sort((p, q) => {
			const pv = shortBuild(p.version)!, qv = shortBuild(q.version)!;
			if (SEMVER.test(pv) && SEMVER.test(qv)) return semverCmp(qv, pv);
			const pc = changeBySha(a.app, pv)?.mergedAt, qc = changeBySha(a.app, qv)?.mergedAt;
			if (pc && qc && pc !== qc) return newestFirst(pc, qc);
			return newestFirst(p.arrivedAt, q.arrivedAt);
		})[0];
		const order = orderOfEnvs(envs);
		const newest = newestOfApp(order, newestEnv ? shortBuild(newestEnv.version) : a.newest);
		const placeList: AppPlace[] = envs.map((e) => ({ env: e.env, label: e.label, tier: tierOfEnv(e), state: e.state, bakePaused: !!e.bakePaused && (e.state === 'checking' || e.state === 'deploying'), rolledBack: rolledBackAt(e.href), pinned: e.pinned, href: e.href, version: shortBuild(e.version), currency: currencyOfPlace(e.href, shortBuild(e.version), newest), onNewest: currencyOfPlace(e.href, shortBuild(e.version), newest) === 'newest' && e.state !== 'failed', onBuild: currencyOfPlace(e.href, shortBuild(e.version), newest) === 'newest', behind: behindIn(order, shortBuild(e.version)) ?? 0 }));
		const onNewest = placeList.filter((p) => p.onNewest).length;
		const prodPl = placeList.filter((p) => p.tier === 'prod');
		/* the outcome is recomputed from OUR pick (production first among equals) so the text and its link name the same place */
		let fact = w ? outcomeOf(w) : a.fact, blocker: string | null = null, factCause: Cause | null = null;
		let promoteHref: string | null = null;
		const noRel = (() => { const ns = placeList.map((p) => noReleasesAt(p.href)); return ns.length > 0 && ns.every(Boolean) ? ns[0]! : undefined; })();
		const behindOf = (p: AppPlace) => behindIn(order, p.version);
		if (!w) {
			/* a quiet app with a place behind the newest: the app page's "Ready to promote · prod 1 behind" */
			const order: TierKey[] = [...TIER_LIST];
			const lag = order.map((t) => ({ t, ps: placeList.filter((p) => p.tier === t && p.currency !== 'none' && !p.onNewest && p.state !== 'failed') })).find((x) => x.ps.length);
			if (lag) {
				const n = Math.max(...lag.ps.map((p) => behindOf(p) ?? 0));
				/* ONE predicate with /envs/<env>: "Ready to promote" exactly when a newer catalogue build can be promoted there (inbound names the app, nothing holds it); otherwise the app is Behind */
				const target = inboundOf(lag.t).some((x) => x.app === a.app && isArriving(x));
				/* a custom build is not in the catalogue: its lag is unknown, so no count is printed (never "0 behind") */
				const count = n > 0 ? ` · ${n} behind` : '';
				fact = target ? `Ready to promote to ${lag.t}${count}` : `Behind in ${lag.t}${count}`;
				promoteHref = lag.ps[0].href;
			}
			/* no ReleaseSource: there are no builds to promote; say why, in the controller's words */
			if (noRel) { fact = noRel.label; promoteHref = null; }
		}
		if (w && (w.state === 'held-by-rule' || w.state === 'awaiting-approval') && w.group !== 'failed') {
			const hc = causes.find((c) => c.rows.some((r) => r.href === w.href));
			blocker = hc ? (w.state === 'awaiting-approval' ? sharedWord('approval')! : causeText(waitsCause(hc.parts))) : w.state === 'awaiting-approval' ? sharedWord('approval')! : null;
			if (blocker) { factCause = joinCause(hc && w.state !== 'awaiting-approval' ? waitsCause(hc.parts) : blocker, ` in ${w.place}`); fact = causeText(factCause); }
		}
		const fr = rows.find((r) => r.group === 'failed');
		const failing: AppFailing | null = fr ? { build: shortBuild(fr.version) ?? buildOf(fr), place: fr.place, href: fr.href, line: fr.failure?.line ?? 'Failing' } : null;
		const holdCauses: Cause[] = [];
		for (const hc of causes) {
			const mine = hc.rows.filter((r) => r.app === a.app);
			if (!mine.length) continue;
			const where = mine.length > 1 ? `${mine.length} places` : mine[0].place;
			holdCauses.push(joinCause(hc.cause === sharedWord('approval') ? hc.cause : waitsCause(hc.parts), ` in ${where}`));
		}
		for (const e of m.apps.find((x) => x.app === a.app)?.envs ?? []) {
			const pin = rawOf(e.href)?.spec?.wantedVersion;
			if (pin && e.state !== 'not-deployed') holdCauses.push([`Pinned to ${shortBuild(e.version) ?? pin} in ${placeLabel({ tier: tierOfEnv(e), regions: [e.label] })}`]);
		}
		const holds = holdCauses.map(causeText);
		const outcome = [fact, ...holds.filter((h) => !fact.includes(h))].join(' · ');
		return Object.assign(a, { approval: !!w && w.state === 'awaiting-approval' && w.group !== 'failed', behind: (() => { let best: { n: number; place: string } | null = null; for (const p of placeList) { /* a no-release place has an empty catalogue, so behindCount is null (0) here */ const n = behindIn(order, p.version) ?? 0; if (n > (best?.n ?? 0)) best = { n, place: placeLabel({ tier: p.tier, regions: [p.label] }) }; } return best; })(), row: w, outcomeHref: w?.href ?? promoteHref ?? placeList[0]?.href ?? a.href, failedCount: placeList.filter((p) => p.state === 'failed').length, holds, holdCauses, factCause: factCause ?? [fact], outcome, noReleases: noRel ?? null, newest, onNewest, fact, blocker, failing, placeList, prod: { regions: prodPl.length, onNewest: prodPl.filter((p) => p.onNewest).length } }) as unknown as TApp;
	});
	const L = lead(state);
	for (const it of items) it.lead = !!L && it.row?.href === L.href;
	const groups = A.groups as unknown as { key: AppItem['group']; rows: TApp[] }[];
	for (const g of groups) if (g.key === 'needs') g.rows.sort((p, q) => urgency(p.row, q.row) || p.app.localeCompare(q.app));
	return { R, items, groups, lead: items.find((i) => i.lead) ?? null };
}

/* ═══ fleet24h: the History tab's Summary trio, fleet-wide ═══ */
export type Fleet24h = { deploys: number; failed: number; rolledBack: number; medianToHealthyMs: number | null };
export type Fleet24hEvent = { kind: 'deploy' | 'failed' | 'rolledBack'; app: string; place: string; tier: TierKey; build: string; at: string; href: string; who: string; /** who triggered it: the user's name, or "Automatic" for the system */ trigger: string; viewerTriggered: boolean; /** the person-typed reason recorded with the deploy, or null (QA #14) */ reason: string | null; /** 'manual' | null: see deployMark (QA2 #14: a force deploy is a manual deploy) */ mark: 'manual' | null };
const fleetEvents = (state: HomeState, tier?: TierKey): { ev: Fleet24hEvent; ms: number | null }[] => {
	const since = NOW.getTime() - 24 * 3600e3;
	const out: { ev: Fleet24hEvent; ms: number | null }[] = [];
	for (const a of homeModel(state).apps) for (const e of a.envs) {
		if (e.state === 'not-deployed' || (tier && tierOfEnv(e) !== tier)) continue;
		const raw = rawOf(e.href);
		if (!raw) continue;
		const acts = deployActs(raw as never);
		(raw.status.history ?? []).forEach((h, i) => {
			const t = Date.parse(h.timestamp);
			if (t < since || t > NOW.getTime()) return;
			/* r4 AD envs-2 (calm truth): a place the scenario shows healthy runs its CURRENT build whatever that entry's raw bake says (the reachByAncestry rule), so its newest entry is a deploy here too — one state everywhere */
			const masked = i === 0 && h.bakeStatus === 'Failed' && e.state !== 'failed';
			const kind: Fleet24hEvent['kind'] = acts[i]?.kind === 'rollback' ? 'rolledBack' : h.bakeStatus === 'Failed' && !masked ? 'failed' : 'deploy';
			out.push({ ev: { kind, app: a.app, place: placeLabel({ tier: tierOfEnv(e), regions: [e.label] }), tier: tierOfEnv(e), build: shortBuild(h.version.version ?? h.version.tag ?? h.version.revision) ?? '', at: h.timestamp, href: e.href, who: h.triggeredBy?.kind === 'User' && h.triggeredBy.name ? RD.pretty(h.triggeredBy.name) ?? 'Automatic' : 'Automatic', trigger: h.triggeredBy?.kind === 'User' && h.triggeredBy.name ? h.triggeredBy.name : 'Automatic', viewerTriggered: h.triggeredBy?.kind === 'User' && isViewer(h.triggeredBy.name), reason: deployReason(h.message), mark: deployMark({ actorKind: h.triggeredBy?.kind === 'User' && h.triggeredBy.name ? 'person' : 'controller' }) }, ms: kind === 'deploy' && h.bakeEndTime ? Date.parse(h.bakeEndTime) - t : null });
		});
	}
	return out.sort((x, y) => newestFirst(x.ev.at, y.ev.at));
};
/** Every deploy of the last 24 h, classed once: a rollback, a failure, or a plain deploy. `fleet24h` counts exactly these, so a page that lists them accounts for its figures. */
export const fleet24hEvents = (state: HomeState, tier?: TierKey): Fleet24hEvent[] => fleetEvents(state, tier).map((x) => x.ev);
/** Deploys, failed deploys and rollbacks in the last 24 h of the fixture clock across every place (or one tier's); a deploy that is a rollback is counted as a rollback only, and `deploys` is the sum of all three. */
export function fleet24h(state: HomeState, tier?: TierKey): Fleet24h {
	const xs = fleetEvents(state, tier);
	const ms = xs.map((x) => x.ms).filter((x): x is number => x != null).sort((p, q) => p - q);
	return { deploys: xs.length, failed: xs.filter((x) => x.ev.kind === 'failed').length, rolledBack: xs.filter((x) => x.ev.kind === 'rolledBack').length, medianToHealthyMs: ms.length ? ms[Math.floor(ms.length / 2)] : null };
}

/* ═══ per-place build facts (AD v2 f, g, h, i) ═══ */
/** The facts (id, title, author, age) of THE build in question at a place (`buildInQuestion`: the one pick the verdict, the dialog, the toast and the approval write all use), never the deployed build's. Where no verdict applies the newest build the place's own rules hold. null when nothing waits. */
export function buildInQuestionFacts(row: Pick<RolloutRow, 'app' | 'href'>): { build: string; title: string | null; author: string | null; since: string | null; count: number } | null {
	const all = candidateBuilds(row);
	const here = all.some((x) => x.here) ? all.filter((x) => x.here) : all;
	const tag = verdictAt(row.href) ? buildInQuestion({ href: row.href, app: row.app }) : '';
	const i = tag ? (liveCands(rawOf(row.href)?.status) ?? []).findIndex((c) => (c.tag ?? c.version ?? '') === tag) : -1;
	const b = i >= 0 ? all[i] : here[0];
	return b ? { build: b.build, title: b.title, author: b.author, since: b.created, count: here.length } : null;
}
/** r6 T6: when the build that waits at a gated place ARRIVED AT ITS GATE: the later of the build's creation and the moment the app's lower tiers deployed it (a promotion gate lets a build
 *  through only once the tier below runs it). null when no age can be told: the build waits for a promotion step that has not happened, or nothing waits.
 *  The build's own age (`buildInQuestionFacts().since`, the tab's Newer-builds age) is NOT the hold's age: 4.43.0-43 was created 10h ago and reached staging 1h ago. */
/** THE ARRIVAL of a build at a gated place: the later of its creation and the first time any LOWER tier of the app ran it (a promotion gate lets a build
 *  through only once the tier below runs it). The place's own tier has nothing below it: the creation. null when no lower tier ran it yet. */
export function buildArrival(row: Pick<RolloutRow, 'app' | 'tier'>, b: { build: string; created: string | null }, state: HomeState = 'incident'): string | null {
	const lower = placesOf(state, row.app).filter((p) => RANK_T[p.tier] < RANK_T[row.tier as TierKey]);
	if (!lower.length) return b.created;
	const ts: string[] = [];
	for (const p of lower) for (const h of rawOf(p.href)?.status.history ?? []) if (shortBuild(h.version.version ?? h.version.tag ?? h.version.revision) === b.build) ts.push(h.timestamp);
	if (!ts.length) return null;
	const arrived = oldestClock(ts)!;
	return b.created && Date.parse(b.created) > Date.parse(arrived) ? b.created : arrived;
}
export function holdSince(row: Pick<RolloutRow, 'app' | 'href' | 'tier'>, state: HomeState = 'incident'): string | null {
	const wb = buildInQuestionFacts(row);
	if (!wb) return null;
	/* QA round 2 A6: the hold began when the OLDEST still-held build reached its gate, never when the newest arrived: a new build landing under an
	   unanswered approval must not reset "waiting for 2h" to "3m". */
	const all = candidateBuilds(row);
	const here = all.some((x) => x.here) ? all.filter((x) => x.here) : all;
	return oldestClock(here.map((b) => buildArrival(row, b, state)).filter((x): x is string => !!x));
}
/** QA2 #8: THE ONE CLOCK OF A WAIT. A row that waits (approval / rule) has one time for the fact "how long": when the hold began (`holdSince`), else the waiting
 *  build's own age, else the row's. The sentence ("Waiting for approval for 5h"), the row's age slot and the /apps card's age all read THIS, so one row never shows
 *  two disagreeing unlabelled clocks (the build's own age stays on the Newer-builds list, where it is labelled). */
/*  change-stages r2 (coordinator ruling: ONE wait clock): `build` asks for the wait of ONE build at the place (the Change page's change): the same row clock,
 *  clamped so it never starts before that build reached the place's gate (`buildArrival`); a hold on a change cannot predate the change arriving upstream.
 *  Without `build` it is the row's clock (the oldest held build's). Every surface that prints a change's wait passes the change's build here. */
export function waitClock(row: Pick<RolloutRow, 'app' | 'href' | 'tier'> & { since?: string | null; hrefs?: string[] }, state: HomeState = 'incident', build?: string | null): string | null {
	if (build) {
		const base = waitClock(row, state);
		const cand = candidateBuilds(row).find((b) => b.build === build);
		const arr = buildArrival(row, { build, created: cand?.created ?? null }, state);
		return arr && (!base || Date.parse(arr) > Date.parse(base)) ? arr : base;
	}
	const own = (href: string): string | null => holdSince({ app: row.app, tier: row.tier, href }, state) ?? buildInQuestionFacts({ app: row.app, href })?.since ?? (href === row.href ? row.since ?? null : null);
	/* A row that covers SEVERAL places (a folded prod row, "5 of 6 prod regions") shows the LONGEST wait among them: the clock of its oldest held place. */
	const clocks = (row.hrefs?.length ? row.hrefs : [row.href]).map(own).filter((x): x is string => !!x);
	return oldestClock(clocks) ?? row.since ?? null;
}
/** The earliest of several ISO timestamps, compared as INSTANTS (lib/instant.ts is the one rule; kept under this name for the wait-clock callers). */
export const oldestClock = (clocks: string[]): string | null => earliest(clocks);
/** The DEPLOYED build of a place with its own commit: the change title the History headline prints (fixture change by sha, else the range head) and the range head's author. */
export function deployedBuild(row: Pick<RolloutRow, 'app' | 'href' | 'version'>): { build: string; meta: string | null; title: string | null; author: string | null; at: string | null } {
	const r = buildRange(row);
	const sha = shortRevisionOrNull(rawOf(row.href)?.status.history?.[0]?.version.revision) ?? '';
	return { build: buildTitle(row), meta: buildMeta(row), title: titleOfBuild(row.href, sha, null) ?? buildIdentity(sha, row.href)?.title ?? changeBySha(row.app, sha)?.title ?? (r?.title && !/^Release commit for build /.test(r.title) ? r.title : null), author: r?.author ?? null, at: rawOf(row.href)?.status.history?.[0]?.timestamp ?? null };
}
/** "7 newer builds · held: waiting for health checks": the newest-build line of the tab header. null when the place is on the newest. */
export function newestBuild(row: Pick<RolloutRow, 'app' | 'href' | 'state' | 'word'>): { count: number; sentence: string; newest: string | null; /** the tab's own "Newer builds" count (what the place is offered to deploy): the compact Slipway prints this, the catalogue distance `count` is the app page's */ toDeploy: number; /** the hold clause after the count ("held: waiting for approval"), '' when nothing holds */ hold: string; /** the hold clause typed, set only for a promotion hold: drawn `Held by » [SOURCE]` (no "held:" prefix) */ holdC: Cause | null } | null {
	const rel = relsOf(rawOf(row.href)) ?? [];
	/* the distance in the app's catalogue order (releases/order.ts); a place whose build is not in the order, or an app with no catalogue, keeps the place's own tab count */
	const order = appOrder(row.app);
	const here = placesOf('incident', row.app).find((p) => p.href === row.href)?.version ?? null;
	const count = catalogueBehind(order, here, () => behindOfStatus(rawOf(row.href) as never, envsOfSource()));
	if (!count) return null;
	const why = row.state === 'awaiting-approval' ? 'waiting for approval' : row.state === 'held-by-rule' ? row.word.replace(/^Held by /, 'waiting on ') : row.state === 'failed' ? 'waiting for health checks' : null;
	const nw = rel[rel.length - 1];
	const newestName = newestOf(order) ?? (nw ? shortBuild(nw.version ?? nw.tag) : null);
	/* round 3: the held phrase counts what the hold refuses HERE (held.ts), and names the rest ("2 waiting for staging"), so "Newer builds" and the banner never disagree */
	const hh = why ? heldHere(row.href) : null;
	const split = hh && hh.waiting > 0 ? `${hh.count} held: ${why}, ${hh.waiting} waiting for ${hh.stage ?? 'an earlier stage'}` : why ? `held: ${why}` : '';
	/* batch4 #76 E: a place a PROMOTION gate holds says so typed ("Held by » [DEV]", drawn by kind); the `hold` string stays for plain sinks ("held: Held by a rule" there is the generic word, never a gate name) */
	const promo = row.state === 'held-by-rule' ? heldCauses('incident').find((x) => x.rows.some((r) => r.href === row.href || r.hrefs?.includes(row.href)))?.parts : null;
	const holdC: Cause | null = promo?.some((x) => typeof x !== 'string' && x.kind === 'promotion') ? promo : null;
	return { count, sentence: `${count} newer build${count === 1 ? '' : 's'}${split ? ` · ${split}` : ''}`, newest: newestName, toDeploy: candidateBuilds(row).length, hold: split, holdC };
}
/** The pill word for a place in the ROW's vocabulary (never "DEPLOYED" on a build held in prod). `tabPill` keeps the rollout tab's own pill. */
export const stateWord = (row: Pick<RolloutRow, 'state'>): string =>
	({ failed: 'FAILED', deploying: 'DEPLOYING', checking: 'CHECKING', 'awaiting-approval': 'WAITING', 'held-by-rule': 'HELD', healthy: 'DEPLOYED' } as Record<string, string>)[row.state] ?? 'DEPLOYED';
export type RegionState = { label: string; state: EnvState; /** a pin holds newer builds here (separate from `ink`, which the approval counts read) */ pinned: boolean; ink: 'failed' | 'waiting' | 'moving' | 'healthy'; href: string; build: string | null; onNewest: boolean; /** 'none' = no releases: health only, never behind (PlaceCurrency) */ currency: PlaceCurrency };
/** Every production region of an app in the tab's order with its own state ink, as the Overview's "prod 0/3" strip encodes it (invoice-api: eu-west red, us-east and us-west orange).
 *  ink: failed = red, waiting = orange (approval or rule hold, including a checking place the tab shows as gated), moving = deploying/checking, healthy otherwise. */
export function regionStates(app: string, state: HomeState = 'incident'): RegionState[] {
	return placesOf(state, app).filter((p) => p.tier === 'prod').map((p) => {
		const st: EnvState = p.state;
		return { label: p.label, state: st, pinned: p.pinned, ink: st === 'failed' ? 'failed' : st === 'awaiting-approval' || st === 'held-by-rule' ? 'waiting' : st === 'deploying' || st === 'checking' ? 'moving' : 'healthy', href: p.href, build: p.version, onNewest: p.onBuild, currency: p.currency };
	});
}
/** An app's production regions split by cause (invoice-api: eu-west failed, us-east/us-west waiting for approval): [{state, cause, labels}] in severity order. */
export function placeCauses(app: string, state: HomeState = 'incident'): { state: EnvState; cause: string; labels: string[] }[] {
	const R = rollouts(state);
	const hc = heldCauses(state);
	const out = new Map<string, { state: EnvState; cause: string; labels: string[] }>();
	for (const r of R.rows.filter((x) => x.app === app && x.tier === 'prod')) {
		const cause = r.state === 'failed' ? (r.failure?.line ?? 'Failing') : hc.find((c) => c.rows.some((x) => x.href === r.href))?.cause ?? r.word;
		const k = `${r.state}|${cause}`;
		const e = out.get(k) ?? { state: r.state, cause, labels: [] };
		e.labels.push(...r.regions);
		out.set(k, e);
	}
	return [...out.values()];
}
/**
 * THE PLACES ONLY A PIN HOLDS: a pinned place with newer builds whose own state is quiet (rolled back, or healthy and behind), so no rollout row
 * carries it. Every count of held places adds exactly these to the rows' places: a place a rule AND the pin hold has a row and is counted once,
 * by it; a place only the pin holds is counted once, here. `skip` = row keys already shown elsewhere (an ask, "yours").
 */
/** when the pin at this place started holding (`pinSince` of its rollout): the app page's pin-only place row reads it, as /rollouts and the rollout page do */
export const pinSinceOfHref = (href: string): string | null => pinSince(rawOf(href) as never);
export type PinOnlyPlace = { app: string; tier: TierKey; label: string; href: string; key: string; since: string };
export function pinOnlyPlaces(
	apps: { app: string; envs: { env: string; label: string; tier: TierKey; state: EnvState; pinned?: boolean; href: string; arrivedAt?: string | null }[] }[],
	rows: { app: string; tier: string; href: string; regions: string[] }[],
	skip?: ReadonlySet<string>
): PinOnlyPlace[] {
	const out: PinOnlyPlace[] = [];
	const seen = new Set<string>();
	for (const a of apps) {
		for (const e of a.envs) {
			if (!e.pinned || placeStateWithPin(e.state, e.pinned) === e.state) continue; /* only a quiet state the pin turns into held */
			const key = `${a.app}@${e.env}`;
			const id = `${a.app}|${e.tier}|${e.label}`;
			if (seen.has(id) || skip?.has(key)) continue;
			if (rows.some((r) => r.href === e.href || (r.app === a.app && r.tier === e.tier && r.regions.includes(e.label)))) continue;
			seen.add(id);
			out.push({ app: a.app, tier: e.tier, label: e.label, href: e.href, key, since: pinSince(rawOf(e.href) as never) ?? '' });
		}
	}
	return out;
}
/** A place only the pin holds, drawn as the held ROW the other held places have (state held-by-rule, group held, cause "Held by the pin"), so every list that counts held places can list it. Its link is the place's own rollout page (Clear pin lives there). */
export function pinRow(p: PinOnlyPlace, state: HomeState = 'incident'): TRow {
	const pl = placesOf(state, p.app).find((x) => x.href === p.href);
	return enrich({
		key: p.href, app: p.app, tier: p.tier, where: p.label, regions: [p.label], state: 'held-by-rule', group: 'held', glyph: 'held', word: HELD_BY_PIN, change: null,
		version: pl?.version ?? null, since: p.since || null, href: p.href, needsYou: false, lead: false, action: null, cause: HELD_BY_PIN, alsoApproval: null
	} as unknown as RolloutRow);
}
/** ONE counting vocabulary. Everything is available in both units; recommended wording is PLACES for every count of holds/approvals ("6 places held", "8 places waiting for approval"),
 *  and "N rollouts" only for rows that fold several regions of one app ("5 rollouts held"). */
export function fleetCounts(state: HomeState) {
	const R = rollouts(state);
	const causes = heldCauses(state);
	const places = (rows: TRow[]) => rows.reduce((n, r) => n + r.regions.length, 0);
	const appr = R.rows.filter((r) => r.group === 'approval'), held = R.rows.filter((r) => r.group === 'held'), fail = R.rows.filter((r) => r.group === 'failed');
	/* a pin is a hold (`pinHoldsBuilds`): the places only the pin holds join the held count by union (a place a rule also holds already has its row) */
	const pinOnly = pinOnlyPlaces(R.c.m.apps as never, R.rows);
	const pinRows = new Set(pinOnly.filter((p) => !held.some((r) => r.app === p.app && r.tier === p.tier)).map((p) => `${p.app}|${p.tier}`)).size;
	const heldPlaces = places(held) + pinOnly.length;
	return {
		places: { approval: places(appr), held: heldPlaces, waiting: places(appr) + heldPlaces, failing: places(fail), moving: places(R.rows.filter((r) => r.group === 'moving')) },
		rollouts: { approval: appr.length, held: held.length + pinRows, waiting: appr.length + held.length + pinRows, failing: fail.length },
		apps: { approval: new Set(appr.map((r) => r.app)).size, held: new Set([...held.map((r) => r.app), ...pinOnly.map((p) => p.app)]).size, waiting: new Set([...appr.map((r) => r.app), ...held.map((r) => r.app), ...pinOnly.map((p) => p.app)]).size },
		/* every approval wait in one place: the sum of its rows' regions is `places.approval` (checkout-edge 1 + telemetry-indexer 1 + payments-core 5 + invoice-api 2 = 9) */
		/* ONE hold unit: places held, and how many distinct causes they share */
		holds: { places: places(appr) + heldPlaces, causes: causes.length, sentence: `${places(appr) + heldPlaces} places held · ${causes.length} cause${causes.length === 1 ? '' : 's'}` },
		approvals: appr.map((r) => ({ app: r.app, places: r.regions.length, place: r.place, href: r.href, yours: r.needsYou })),
		causes: causes.length,
		wording: { places: 'places', rollouts: 'rollouts', recommended: 'places' as const }
	};
}

/* ═══ gates, held builds, cleared (Needs you) ═══ */
/** The gate that holds the row's candidate, named as the Gates tab prints it, with its release sentence. null for a row nothing holds. */
export function gateName(row: Pick<RolloutRow, 'state' | 'href' | 'word' | 'key'>, state: HomeState = 'incident'): { name: string; sentence: string; /** the gate as a label: a promotion (by the backend's kind) is drawn by kind, never by its display name; `name` is the plain-text form */ label: GateLabel } | null {
	if (row.state !== 'awaiting-approval' && row.state !== 'held-by-rule') return null;
	const st = rawOf(row.href)?.status;
	/* a place whose only candidates failed upstream still has the gate that refuses them: name it from the published list when no live candidate is left (batch4 #3c M2) */
	const cand = liveCands(st)?.[0]?.tag ?? liveCands(st)?.[0]?.version ?? candsOf(rawOf(row.href))?.[0]?.tag ?? candsOf(rawOf(row.href))?.[0]?.version;
	const gs = st?.gates ?? [];
	const holding = refusingGates(gs, buildInQuestion({ href: row.href, app: row.key.split('@')[0] }));
	const own = approvalGateOf(gs, (candsOf(rawOf(row.href)) ?? []).map((c) => c.tag ?? c.version ?? ''));
	const pv = verdictAt(row.href, state);
	const g = (pv?.state === 'held-by-rule' && row.state === 'held-by-rule' ? pv.first : null) ?? (row.state === 'awaiting-approval' ? holding.find((x) => x === own || gateKindOf(x) === 'approval') : null) ?? (row.state === 'held-by-rule' ? ((rules) => rules.find((x) => gateKindOf(x) !== 'schedule' && gateKindOf(x) !== 'promotion') ?? rules[0])(holding.filter((x) => x !== own && gateKindOf(x) !== 'approval')) : null) /* blame order: a held row names the rule, never the approval that cannot unblock it */ ?? holding[0];
	if (!g) return null;
	const label = holdLabelOf(row.href, g, state, row.key.split('@')[0], row.key);
	const title = gateLabelText(label);
	const kind = gateKindOf(g);
	if (kind === 'promotion') return { name: title, label, sentence: 'Releases when the rule allows this build' };
	/* a dependency gate is titled by its provider ("payments-svc"), not by the gate's slug */
	if (kind !== 'schedule' && title !== gateDisplayName(g.name, prettyOfGate(row.href, g.name))) return { name: title, sentence: `Releases when ${title} ships a newer version`, label };
	const sentence = row.state === 'awaiting-approval' ? 'Releases when someone approves'
		: kind === 'dependency' ? 'Releases when its dependency ships a newer version'
		: kind === 'schedule' ? 'Releases when the deploy window opens'
		: homeModel(state).fleet.needsYou.find((n) => `${n.app}@${n.env}` === row.key)?.facts?.reason === 'check' ? checkHoldSentence(failureRecoveredNow(row.href)) : 'Releases when the rule allows this build';
	return { name: title, sentence, label };
}
/* ═══ ONE commit identity per build (AD v2 m) ═══ */
/**
 * WHO / WHAT RULE (r34 truth, settled): two subjects, two sources, never mixed.
 *  - a BUILD is the subject (Apps lead header, Slipway, Environments' arriving build, Newer builds, held builds): r5 R4 (lead ruling) TITLE and PERSON come from the tabs but
 *    from their two named panes: the TITLE is the History tab's HEADLINE, the single-sha commit lookup (`commitHeadline`: a11c202 -> "Retry webhook delivery with exponential
 *    backoff", never the range's boilerplate "Release commit for build a11c202"; used by `deployedBuild.title`, `heldBuilds.title`, `buildInQuestionFacts.title`); the PERSON is the
 *    head commit's author in the range "previous release -> this build" the CHANGE pane prints (`buildRange`, `heldBuilds`, `buildInQuestionFacts`, `newestBuild`,
 *    `deployedBuild.author`: a11c202 -> mark-collins), because the headline's trigger is "Automatic" for every automatic deploy. When the person is the viewer the page
 *    prints "Your change" instead of a face. A build with no real title shows no title (the build id is already on the row).
 *  - a CHANGE is the subject (Changes rows/Folio, Needs you cards, "Yours"): the PR identity (`buildIdentity`, `changes()[].author/title`), e.g. a11c202 -> the viewer's #37.
 *  - a build is NAMED as the tab names it (`buildTitle`/`buildName`: "4.42.0-42"), SHAs only as meta.
 */
export type BuildIdentity = { pr: number | null; title: string; author: string | null; href: string | null; repo: string };
const identityIndex = new WeakMap<object, Map<string, BuildIdentity>>();
function identities(): Map<string, BuildIdentity> {
	const src = source();
	const hit = identityIndex.get(src);
	if (hit) return hit;
	const m = new Map<string, BuildIdentity>();
	/* the changes list the page reads is the one source: the PR pages and tabs print the same records */
	for (const c of chgList()) m.set(shortRevision(c.mergeCommitSha), { pr: c.kind === 'pr' ? c.number ?? null : null, title: c.title, author: c.author ?? null, href: c.htmlUrl ?? null, repo: c.repo });
	if (!isLive()) {
		/* unit tests: the demo GitHub universe also names builds the pinned fixture does not */
		try {
			const j = JSON.parse(respondGithub('GET', '/api/github/changes', new URLSearchParams({ days: '365' }))?.body ?? '{}');
			for (const c of (j.changes ?? []) as { repo: string; kind?: string; number?: number; title: string; author: string; htmlUrl: string; mergeCommitSha: string }[])
				m.set(shortRevision(c.mergeCommitSha), { pr: c.kind === 'pr' ? c.number ?? null : null, title: c.title, author: c.author, href: c.htmlUrl, repo: c.repo });
		} catch { /* fixture identities stand */ }
	}
	identityIndex.set(src, m);
	return m;
}
/** The one title/author/PR for a build, from the mock's /api/github/changes (what the PR pages print), the fixture where the mock has nothing. `build` is a SHA (any length) or, with `href`, a tag/version of that rollout. null when neither knows it. */
/** the short commit sha a build was cut from (its release's revision), or null (identity r1: a build with no PR is spelled by its sha) */
export function buildSha(build: string | null | undefined, href?: string): string | null {
	if (!build) return null;
	let sha = /^[0-9a-f]{7,40}$/.test(build) ? shortRevision(build) : null;
	if (!sha && href) { const r = (relsOf(rawOf(href)) ?? []).find((x) => x.tag === build || x.version === build); sha = shortRevisionOrNull(r?.revision) ?? null; }
	return sha;
}
export function buildIdentity(build: string | null | undefined, href?: string): BuildIdentity | null {
	const sha = buildSha(build, href);
	return sha ? identities().get(sha) ?? null : null;
}

/** The Overview/History range for a build: the tabs ask the mock for (the release listed just before it → the build), both as FULL revisions from the rollout's release list.
 *  Author, diffstat and commit list depend on exactly that pair, so every helper below goes through here. */
function tabRange(href: string, tag: string): { title: string; author: string | null; additions: number; deletions: number; files: number; commits: { sha: string; title: string; author: string | null }[] } | null {
	const h = hrefParts(href);
	const rel = relsOf(rawOf(href)) ?? [];
	const i = rel.findIndex((r) => r.tag === tag || r.version === tag);
	if (!h || i < 0) return null;
	const head = rel[i].revision ?? rel[i].tag ?? tag;
	const base = i > 0 ? rel[i - 1].revision ?? rel[i - 1].tag ?? '' : '';
	try {
		const j = githubJson<{ commits?: { sha: string; message: string; author?: string }[]; additions?: number; deletions?: number; changedFiles?: number }>(rangeUrl(h.ns, h.name, h.cluster), { base, head });
		if (!j) return null;
		const cs = (j.commits ?? []) as { sha: string; message: string; author?: string }[];
		const hc = cs[cs.length - 1];
		if (!hc) return null;
		/* r6 T5: github-data answers a range it cannot resolve with "Release commit for build X" and an invented author; the dev mock re-headlines it from the fixture's change (home-incident.ts), and so does this in-browser read (title AND author from the PR identity) */
		const idn = /^Release commit for build /.test(String(hc.message)) ? buildIdentity(hc.sha, href) : null;
		if (idn) { hc.message = idn.title; hc.author = idn.author ?? hc.author; }
		return { title: String(hc.message).split('\n')[0], author: hc.author ?? null, additions: j.additions ?? 0, deletions: j.deletions ?? 0, files: j.changedFiles ?? 0, commits: cs.map((c) => ({ sha: shortRevision(c.sha), title: String(c.message).split('\n')[0], author: c.author ?? null })) };
	} catch { return null; }
}
/** r5 R4: the History tab's HEADLINE for a build: the single-sha commit lookup the tab asks (`GET /api/github/repos/:owner/:repo/commits/:sha`, repo from the rollout's source), i.e. the commit
 *  subject and its author. `build` is the tag, version or short name the tab prints; null when the rollout has no linked GitHub source or the mock does not know the commit. */
export function commitHeadline(href: string, build: string | null | undefined): { title: string; author: string | null } | null {
	if (!build) return null;
	const st = rawOf(href)?.status;
	const src = /^github\.com\/([^/]+)\/(.+)$/.exec(st?.source ?? '');
	if (!src) return null;
	const rel = (relsOf(rawOf(href)) ?? []).find((x) => x.tag === build || x.version === build || (x.revision ?? '').startsWith(build));
	const sha = rel?.revision ?? (/^[0-9a-f]{7,40}$/.test(build) ? build : null);
	if (!sha) return null;
	try {
		const j = githubJson<{ subject?: string; author?: string }>(`/api/github/repos/${src[1]}/${src[2]}/commits/${sha}`);
		return j?.subject ? { title: j.subject, author: j.author ?? null } : null;
	} catch { return null; }
}
/** r5 R4: the title a build is printed with everywhere on the list pages: the History headline (`commitHeadline`), else the range head's message, never the generic "Release commit for build X"
 *  boilerplate (null then: the build id is already on the row). */
function titleOfBuild(href: string, build: string, rangeTitle: string | null | undefined): string | null {
	/* r6 T5: the PR identity (`buildIdentity`) is the last source, so a held/waiting build prints the title its change has everywhere else (a11c909 "Add idempotency key to invoice creation") */
	const t = commitHeadline(href, build)?.title ?? (rangeTitle && !/^Release commit for build /.test(rangeTitle) ? rangeTitle : null) ?? buildIdentity(build, href)?.title ?? rangeTitle ?? null;
	return t && !/^Release commit for build /.test(t) ? t : null;
}
/** Round 2 B5 — the candidates this place's hold refuses HERE (lane A's ONE `heldBuilds` rule: the Gates tab, the detail banner and these pages print the same count);
 *  those only queued behind an earlier stage are `waiting` and never counted as held. null when the place has no rollout to ask. */
export function heldHere(href: string): { has: (c: { tag?: string; version?: string }) => boolean; count: number; waiting: number; stage: string | null } | null {
	const r = rawOf(href) as never as Rollout | null;
	const key = heldKeyOfHref(href);
	const k = key ? heldHereOf(key) : null;
	if (!r || !k) return null;
	return { count: k.count, waiting: k.waiting, stage: k.stage, has: (c) => k.ids.has(displayVersionForTag(r, c.tag ?? c.version ?? '') || (c.tag ?? c.version ?? '')) };
}
/** The builds the place's gate holds, as the Overview's "Newer builds" lists them: title and author of the candidate's head commit in the range deployed → candidate (the same mock range endpoint the Overview reads).
 *  r5 R3: `here` is true when the build is held AT THIS PLACE by its own gate (every promotion gate of the place lets it through, so it is the gate that refuses it: the Gates tab's "Held builds ... HELD HERE"),
 *  false when it merely waits for a promotion step ("Waits for staging"). r5 R4: `title` is the History headline of the build (see `titleOfBuild`), `author` stays the range head's author (the CHANGE pane). */
/** EVERY release candidate of the place, with its commit title and author (the Overview's "Newer builds" list). `here` is the allow-list reading; the COUNT of builds a hold refuses HERE is `heldHere` (held.ts's `heldBuilds`, the one definition) and `here` follows it once the place's detail has answered. */
export function candidateBuilds(row: Pick<RolloutRow, 'app' | 'href'>): { build: string; title: string | null; author: string | null; created: string | null; here: boolean }[] {
	const st = rawOf(row.href)?.status;
	const promo = (st?.gates ?? []).filter((g) => gateKindOf(g) === 'promotion' && g.allowedVersions != null);
	const hh = heldHere(row.href);
	return (liveCands(st) ?? []).map((c) => {
		const b = c.tag ?? c.version ?? '';
		const r = tabRange(row.href, b);
		const title = titleOfBuild(row.href, b, r?.title), author: string | null = r?.author ?? null;
		const shown = c.version ?? c.tag ?? b; /* the build as the tab names it ("4.45.0-45"), not the registry tag ("b-45") */
		return { build: shortBuild(shown) ?? shown, title, author, created: c.created ?? null, here: hh ? hh.has({ tag: c.tag, version: c.version }) : promo.every((g) => g.allowedVersions!.includes(b)) };
	});
}
/** The hold, for pages to draw as a mark + text after the pipeline: the gate's own name and release sentence plus the builds it holds. null when nothing holds the row. */
export function gate(row: Pick<RolloutRow, 'state' | 'href' | 'word' | 'key' | 'app'>, state: HomeState = 'incident'): { name: string; sentence: string; held: ReturnType<typeof candidateBuilds>; heldCount: number; heldSentence: string } | null {
	const g = gateName(row, state);
	if (!g) return null;
	const held = candidateBuilds(row);
	return { ...g, held, heldCount: held.length, heldSentence: `${held.length} build${held.length === 1 ? '' : 's'} held` };
}
export type HealthCheckRow = { name: string; state: 'failing' | 'passing' | 'pending'; since: string | null; message: string | null };
type RawHC = { metadata: { name: string; namespace: string }; status?: { status?: string; message?: string; lastChangeTime?: string; lastErrorTime?: string } };
/** The raw HealthCheck resources the API lists for the place's rollout (what the Overview's Health checks card and a Retry's consequences read). */
export function liveHealthChecks(href: string): HealthCheck[] {
	const h = hrefParts(href);
	if (!h) return [];
	return ((source().healthChecks ?? []).find((i) => i.metadata.namespace === h.ns && i.metadata.name === h.name)?.healthChecks ?? []) as HealthCheck[];
}
/** The Overview's Health checks card for the place: failing checks of the deployed entry (named as the tab, aged from the bake end), the namespace's HealthCheck resources, then "Flux Deployment" (passing since the deploy). */
export function healthChecks(row: Pick<RolloutRow, 'href'>): HealthCheckRow[] {
	const h = hrefParts(row.href);
	const e = rawOf(row.href)?.status.history?.[0] as (RawEntry & { failedHealthChecks?: { name: string; message?: string }[] }) | undefined;
	if (!h || !e) return [];
	const out: HealthCheckRow[] = (e.failedHealthChecks ?? []).map((f) => ({ name: f.name, state: 'failing' as const, since: e.bakeEndTime ?? e.timestamp, message: f.message ?? null }));
	/* the HealthChecks the API lists for this rollout (the same answer the tab's card reads): named as the tab names them (display-name annotation),
	   Healthy passes, Pending waits, anything else fails */
	for (const c of (source().healthChecks ?? []).flatMap((i) => (i.metadata.namespace === h.ns && i.metadata.name === h.name ? i.healthChecks : [])) as unknown as (RawHC & { metadata: { annotations?: Record<string, string> } })[]) {
		const name = c.metadata.annotations?.['kuberik.com/display-name'] ?? c.metadata.name;
		if (out.some((o) => o.name === name)) continue;
		const st = c.status?.status;
		out.push({ name, state: st === 'Healthy' ? 'passing' : st === 'Pending' ? 'pending' : 'failing', since: c.status?.lastChangeTime ?? null, message: st === 'Healthy' ? null : c.status?.message ?? null });
	}
	if (!out.some((o) => o.name === 'Flux Deployment')) out.push({ name: 'Flux Deployment', state: 'passing', since: e.timestamp, message: null });
	return out;
}
/**
 * envs-r8 (coordinator round 2: "every row carries a cause"): the one-fact cause of a place that is ROLLED BACK or PAUSED, for the
 * Environments list. Rolled back: the check that triggered the controller's rollback (`autoRollbackView`'s first trigger), "<check> failed".
 * Paused: the HealthCheck whose not-Healthy status stopped the bake clock (the same list the tab's card reads), "<check> not healthy".
 * null when the data names none.
 */
export function settledCause(href: string): string | null {
	const r = rawOf(href);
	const v = autoRollbackView(r as never);
	if (v?.state === 'rolled-back' && v.triggers[0]) return `${shortRef(v.triggers[0].ref)} failed`;
	const h = hrefParts(href);
	if (!h) return null;
	const live = (source().healthChecks ?? []).flatMap((i) => (i.metadata.namespace === h.ns && i.metadata.name === h.name ? i.healthChecks : [])) as unknown as (RawHC & { metadata: { name: string; annotations?: Record<string, string> } })[];
	const bad = live.find((c) => c.status?.status && c.status.status !== 'Healthy');
	return bad ? `${bad.metadata.annotations?.['kuberik.com/display-name'] ?? bad.metadata.name} not healthy` : null;
}
/** The words of the Overview card's Tests sub-row (DeploymentPipelineCard `testsSubStatus`): Passed · Running · Pending · Failed. `past` = the canary step is behind us. */
export function testsWord(phases: readonly (string | undefined)[], past: boolean): 'Passed' | 'Running' | 'Pending' | 'Failed' {
	if (phases.some((p) => p === 'Failed')) return 'Failed';
	if (past || phases.every((p) => p === 'Succeeded' || p === 'Skipped')) return 'Passed';
	if (phases.some((p) => p === 'Running')) return 'Running';
	return 'Pending';
}
/** The Tests sub-row of a place's Deployment pipeline (the card's per-stage "Tests"): the RolloutTests of the place's KruiseRollout tracks, matched on spec.rolloutName and spec.stepIndex
 *  (the canary step = the stage number), read from the FleetSource's `rolloutTests`. The step in question is the one in flight (or the failed one); with none, the whole run. null when the place has no tests. */
export function testsSub(row: Pick<RolloutRow, 'href' | 'pipeline'>): { label: 'Passed' | 'Running' | 'Pending' | 'Failed'; count: number } | null {
	const h = hrefParts(row.href), all = source().rolloutTests;
	if (!h || !all?.length || !row.pipeline) return null;
	const mine = (t: (typeof all)[number], track: string | null) => !!track && t.spec?.rolloutName === track && (t.metadata?.namespace ?? h.ns) === h.ns;
	let picked: (typeof all)[number][] = [], past = false;
	for (const tr of row.pipeline.tracks) {
		const at = tr.stages.findIndex((s) => s.state === 'active' || s.state === 'fail');
		const tests = all.filter((t) => mine(t, tr.name) && (at < 0 || t.spec?.stepIndex === at + 1));
		if (!tests.length) continue;
		picked = picked.concat(tests);
		past = past || at < 0;
	}
	return picked.length ? { label: testsWord(picked.map((t) => t.status?.phase), past), count: picked.length } : null;
}
/** The tab's "1 commit deployed · +39 −24 · 3 files" for the build the place runs now (range previous build → this build, the mock endpoint the Overview and History read),
 *  with the commit list and the head commit's title and author. null when the app has no mocked range. */
export function buildRange(row: Pick<RolloutRow, 'href'>): { title: string; author: string | null; additions: number; deletions: number; files: number; commits: { sha: string; title: string; author: string | null }[] } | null {
	const v = rawOf(row.href)?.status.history?.[0]?.version;
	if (!v) return null;
	const r = tabRange(row.href, v.tag ?? v.version ?? v.revision ?? '');
	const idn = buildIdentity(v.revision ?? v.tag, row.href);
	/* AD v2 (n): a BUILD's person is its commit author (the History print); the PR identity supplies only the title. `buildIdentity` is the PR person. */
	void idn;
	return r; /* the TAB's commit message and author */
}
/** the head commit (title + author) of the build the place runs now; same source as `buildRange` */
export function deployedCommit(row: Pick<RolloutRow, 'href'>): { title: string; author: string | null } | null {
	const r = buildRange(row);
	return r ? { title: r.title, author: r.author } : null;
}
/** the commit range of one build of a place's rollout (the build vs the release listed just before it): title, author, diffstat, commits. The tabs' own range (app-pipeline: "In this release"). */
export const rangeOfBuild = (href: string, tag: string) => tabRange(href, tag);
/** r5 rollouts lane: the commits a /rollouts row is ABOUT, oldest first, read through the tabs' own release ranges (`tabRange`), so the row and the
 *  Overview's "N commits" agree. A place that moves or fails is about the build it runs now (`buildRange`); a held or waiting place is about every release
 *  after the one it runs, up to the build in question (what would roll out if the gate let it). null when nothing is known. */
export function rowCommits(row: Pick<RolloutRow, 'href' | 'app'> & { group?: string }): { sha: string; title: string; author: string | null }[] | null {
	if (row.group !== 'held' && row.group !== 'approval') return buildRange(row)?.commits ?? null;
	const rel = relsOf(rawOf(row.href)) ?? [];
	const q = buildInQuestion({ href: row.href, app: row.app });
	const qi = rel.findIndex((x) => x.tag === q || x.version === q);
	if (qi < 0) return null;
	const dep = rawOf(row.href)?.status.history?.[0]?.version;
	const di = dep ? rel.findIndex((x) => (dep.tag && x.tag === dep.tag) || (dep.version && x.version === dep.version) || (!!dep.revision && x.revision === dep.revision)) : -1;
	const from = di >= 0 && di < qi ? di + 1 : qi;
	const out: { sha: string; title: string; author: string | null }[] = [];
	for (let i = from; i <= qi; i++) out.push(...(tabRange(row.href, rel[i].tag ?? rel[i].version ?? '')?.commits ?? []));
	return out.length ? out : null;
}
/** r5 R1: the LIVE phase of the place's deployed entry as the tab reads it (its bakeStatus), falling back to the row's state: 'deploying' (Deploying) · 'checking' (InProgress bake)
 *  · 'failed' · 'done' (Succeeded). A held/approval row whose own deploy is still baking is 'checking' (checkout-edge production: the tab pill says CHECKING). */
function livePhase(row: Pick<RolloutRow, 'state' | 'href' | 'group'>): 'deploying' | 'checking' | 'failed' | 'done' {
	const bs = rawOf(row.href)?.status.history?.[0]?.bakeStatus;
	if (row.group === 'failed' || bs === 'Failed') return 'failed';
	if (bs === 'Deploying') return 'deploying';
	if (bs === 'InProgress') return 'checking';
	if (!bs) return row.state === 'deploying' ? 'deploying' : row.state === 'checking' ? 'checking' : 'done';
	return 'done';
}
/** r5 R16: the Check timer's clock as the tab prints it ("4m 57s remaining"), rounded UP to whole minutes on a list ("5 min left"; "under 1 min left"): bake start + the rollout's bakeTime
 *  minus the fixture clock. null unless the place's bake is running and has a bake time. */
export function checkClock(row: Pick<RolloutRow, 'state' | 'href' | 'group'>): string | null {
	if (livePhase(row) !== 'checking') return null;
	const raw = rawOf(row.href), e = raw?.status.history?.[0];
	const m = /^(\d+)(s|m|h)$/.exec(raw?.spec?.bakeTime ?? '');
	if (!e?.bakeStartTime || !m) return null;
	if (bakePaused(e)) return 'paused';
	const left = Date.parse(e.bakeStartTime) + bakeHeldMs(e, NOW) + +m[1] * ({ s: 1e3, m: 60e3, h: 3600e3 } as Record<string, number>)[m[2]] - NOW.getTime();
	if (!(left > 0)) return null;
	const min = Math.ceil(left / 60000);
	return min < 60 ? `${min} min left` : `${Math.floor(min / 60)} h ${min % 60} min left`;
}
/** r5 R1: the Overview's Health-checks header tally for the place ("1 pending · 0 passing", "1 failing · 1 passing"). While the deploy or its bake is live the tab's "Flux Deployment" row is
 *  PENDING ("reconciling"), so it counts as pending, not passing. */
export function healthTally(row: Pick<RolloutRow, 'state' | 'href' | 'group'>): string {
	const live = livePhase(row);
	const rows = healthChecks(row).map((c) => (c.name === 'Flux Deployment' && (live === 'deploying' || live === 'checking') ? 'pending' : c.state));
	const n = (k: string) => rows.filter((x) => x === k).length;
	return n('failing') ? `${n('failing')} failing · ${n('passing')} passing` : n('pending') ? `${n('pending')} pending · ${n('passing')} passing` : `${n('passing')} passing`;
}
/** What the tab prints under the Check node of a failed/active row: the step label, its age, the controller message and the two status words.
 *  r5 R1: the words are the tab's own (DeploymentPipelineCard finalHCStatus / finalBakeTimerStatus): Health checks = Failed (failed) · Waiting (deploying) · Pending (bake running, checks not all healthy)
 *  · Healthy; Check timer = Checking (bake running) · Done · Pending. They follow the entry's bakeStatus, not the row's group. */
export function stepDetail(row: Pick<RolloutRow, 'state' | 'href' | 'since' | 'group'>): { step: string; age: string; message: string | null; healthChecks: string; checkTimer: string } {
	const h = rawOf(row.href)?.status.history?.[0];
	const live = livePhase(row);
	return {
		step: 'Final check', age: ago(row.since ?? h?.timestamp ?? NOW.toISOString()),
		message: h?.bakeStatusMessage ?? null,
		healthChecks: live === 'failed' ? 'Failed' : live === 'deploying' ? 'Waiting' : live === 'checking' ? 'Pending' : 'Healthy',
		checkTimer: live === 'checking' ? 'Checking' : live === 'done' ? 'Done' : 'Pending'
	};
}
/** The tab's state pill (rolloutStateChip on the deployed entry, upper-cased as drawn; FAILING while a check fails now, FAILED once recovered or when no check was involved) and its gate-holding count ("1 gate holding", "1 of 5 gates holding"; null when no gate holds). */
export function tabPill(row: Pick<RolloutRow, 'href'> & { state?: string; pipeline?: EnvPipeline | null }): { word: string; role: string; holding: string | null } {
	const st = rawOf(row.href)?.status;
	const chip = rolloutStateChip(st?.history?.[0]?.bakeStatus ?? null, st?.history?.[0], failingNowAt(row.href), !!row.pipeline?.stepPaused, row.state, rolledBackAt(row.href));
	const cand = liveCands(st)?.[0]?.tag ?? liveCands(st)?.[0]?.version;
	const gs = st?.gates ?? [];
	const n = gs.filter((g) => g.allowedVersions != null && !!cand && !g.allowedVersions.includes(cand)).length;
	return { word: chip.label.toUpperCase(), role: chip.role, holding: n ? (n === gs.length ? `${n} gate${n === 1 ? '' : 's'} holding` : `${n} of ${gs.length} gates holding`) : null };
}
export type Cleared = { kind: 'rollback' | 'recovered' | 'approved'; app: string; place: string; what: string; who: string; at: string; href: string };
/** Things that recently LEFT the inbox, with evidence in the places' own histories: rollbacks performed (deployActs), a failed deploy followed by a
 *  healthy one (recovered), and a person's deploy into a place that has an approval gate (approved). Within the last 24 h of the fixture clock. */
export function cleared(state: HomeState): Cleared[] {
	const out: Cleared[] = [];
	const since = NOW.getTime() - 24 * 3600e3;
	for (const a of homeModel(state).apps) for (const e of a.envs) {
		const raw = rawOf(e.href);
		if (!raw || e.state === 'not-deployed') continue;
		const hist = raw.status.history ?? [];
		const acts = deployActs(raw as never);
		const place = placeLabel({ tier: tierOfEnv(e), regions: [e.label] });
		const who = (h: RawEntry) => (h.triggeredBy?.kind === 'User' && h.triggeredBy.name ? RD.pretty(h.triggeredBy.name) ?? 'Automatic' : 'Automatic');
		hist.forEach((h, i) => {
			const t = Date.parse(h.timestamp);
			if (t < since || t > NOW.getTime()) return;
			const act = acts[i];
			if (act && act.kind === 'rollback') out.push({ kind: 'rollback', app: a.app, place, what: `Rolled back from ${act.from} to ${act.to}`, who: who(h), at: h.timestamp, href: e.href });
			const prev = hist[i + 1];
			if (prev && (prev.bakeStatus ?? '') === 'Failed' && (h.bakeStatus ?? 'Succeeded') === 'Succeeded' && !(act && act.kind === 'rollback'))
				out.push({ kind: 'recovered', app: a.app, place, what: `Recovered after ${shortRevision(prev.version.revision ?? prev.version.tag ?? '')} failed`, who: who(h), at: h.timestamp, href: e.href });
			if (h.triggeredBy?.kind === 'User' && act && act.kind === 'forward' && (raw.status.gates ?? []).some((g) => gateKindOf(g) === 'approval'))
				out.push({ kind: 'approved', app: a.app, place, what: `Approved ${act.to}`, who: who(h), at: h.timestamp, href: e.href });
		});
	}
	return out.sort((x, y) => newestFirst(x.at, y.at));
}

/** A build as the tabs name it (the version the rollout lists: "4.42.0-42"), from a SHA or tag of the app. */
export function buildName(app: string, build: string | null | undefined): string | null {
	if (!build) return null;
	for (const r of raws()) if (r.metadata.name === app)
		for (const x of relsOf(r) ?? []) if ([x.tag, x.version, x.revision, shortRevisionOrNull(x.revision)].includes(build) || x.revision?.startsWith(build)) return shortBuild(x.version ?? x.tag) ?? build;
	return shortBuild(build);
}
/** The fleet's newest deploy (any kind): app, place, author, time and the History link of that rollout. */
export function lastDeploy(state: HomeState, tier?: TierKey): { app: string; place: string; who: string; trigger: string; viewerTriggered: boolean; author: string | null; at: string; build: string; kind: Fleet24hEvent['kind']; href: string; historyHref: string } | null {
	const e = fleetEvents(state, tier)[0]?.ev;
	if (!e) return null;
	/* `trigger`/`who` = who started the deploy ("Automatic" for the system; "you" only when viewerTriggered); `author` = the build's commit author, separately */
	return { app: e.app, place: e.place, who: e.who, trigger: e.trigger, viewerTriggered: e.viewerTriggered, author: buildRange({ href: e.href })?.author ?? null, at: e.at, build: e.build, kind: e.kind, href: e.href, historyHref: `${e.href}/history` };
}

/* ═══ per-place holds, gates, approval scope (AD v2 v, w, x, y, z) ═══ */
/** Where a place stands in its tier's rollout order (sites & waves): its wave, whether it leads the wave, and who it follows. `multi` is true only when the tier has more than one wave, i.e. when the wave tells the reader something. */
export type WaveInfo = { site: string; wave: number; leader: boolean; follows: string | null; multi: boolean };
/** The Environment bound to the Rollout a place's href names. Every cluster can run the same namespace/name (prod and prod-eu-1 both have
 *  flux-deployments/storage-gateway), so the href's cluster decides; an un-annotated Environment (single-cluster source) still matches. */
export function envOfHref(envs: Environment[], h: { cluster: string; ns: string; name: string }): Environment | undefined {
	const same = envs.filter((e) => e.metadata?.namespace === h.ns && e.spec?.rolloutRef?.name === h.name);
	return same.find((e) => sourceClusterName(e) === h.cluster) ?? same.find((e) => !sourceClusterName(e));
}
const TOPOLOGY = new WeakMap<object, Map<string, AppTopology>>();
/** The wave facts of the place a rollout href names, off the fixture's Environments (null for an unbound rollout or an unplaced tier). */
export function waveInfoOfHref(href: string): WaveInfo | null {
	const h = hrefParts(href);
	if (!h) return null;
	const src = source(), envs = src.environments as unknown as Environment[];
	const env = envOfHref(envs, h);
	if (!env) return null;
	const topo = (TOPOLOGY.get(src) ?? (TOPOLOGY.set(src, buildTopology(envs)), TOPOLOGY.get(src)!)).get(deployNameOf(env));
	const node = siteNodeOf(topo, env);
	const tier = topo?.tiers.find((t) => t.tier === node?.tier);
	if (!topo || !node || !tier) return null;
	const follows = node.isLeader ? null : (upstreamOf(topo, node)[0]?.site ?? null);
	return { site: node.site, wave: node.wave, leader: node.isLeader, follows, multi: tier.waves.length > 1 };
}
/** r5-home (2026-11-30): the wave of the place `href` names and how many waves its tier has, for Home's Fleet words "[PROD] wave N of M · <state>"; null when the tier has one wave (the wave tells nothing) or the place is unbound. */
export function waveOfHref(href: string): { n: number; m: number } | null {
	const h = hrefParts(href);
	if (!h) return null;
	const src = source(), envs = src.environments as unknown as Environment[];
	const env = envOfHref(envs, h);
	if (!env) return null;
	const topo = (TOPOLOGY.get(src) ?? (TOPOLOGY.set(src, buildTopology(envs)), TOPOLOGY.get(src)!)).get(deployNameOf(env));
	const node = siteNodeOf(topo, env);
	const tier = topo?.tiers.find((t) => t.tier === node?.tier);
	if (!node || !tier || tier.waves.length < 2) return null;
	return { n: node.wave, m: tier.waves.length };
}
/** The environment a place's promotion gate waits on, as a chip would name it: the tier of its upstream sites when that is another tier ("staging"), else the one site it follows ("eu-central"); null when there is none or several. The source of `gateLabel`'s chip. */
export function promotionSourceOfHref(href: string): string | null {
	const h = hrefParts(href);
	if (!h) return null;
	const src = source(), envs = src.environments as unknown as Environment[];
	const env = envOfHref(envs, h);
	if (!env) return null;
	const topo = (TOPOLOGY.get(src) ?? (TOPOLOGY.set(src, buildTopology(envs)), TOPOLOGY.get(src)!)).get(deployNameOf(env));
	const node = siteNodeOf(topo, env);
	if (!topo || !node) return null;
	const ups = upstreamOf(topo, node);
	const names = [...new Set(ups.map((u) => (u.tier !== node.tier ? u.tier : u.site)))];
	return names.length === 1 ? String(names[0]) : null;
}
/** true when `build` (as the tab names it) failed its bake in the place a rollout href names AND the place still RUNS it (failedHereVerdict, the ONE rule:
   latest attempt failed, nothing replaced it: rolledBackAt == null). A site that rolled back to an older healthy build holds nobody, whatever its retained
   Failed entry says. The guard is load-bearing: a same-wave leader that failed a build and rolled back would otherwise be blamed again by its followers
   (wave-failed-sameleader.test.ts, the controller's real Selection blocker shape). */
export function bakeFailedOn(q: { href: string }, build: string): boolean {
	const st = rawOf(q.href)?.status;
	const entry = (st?.history ?? []).find((h) => [h.version.version, h.version.tag, h.version.revision].some((x) => x && shortBuild(x) === build));
	const v = entry ? failedHereVerdict({ status: st } as never, entry.version) : null;
	return !!entry && v?.kind === 'failed' && v.rolledBackAt == null;
}
export type PlaceHold = { bakePaused: boolean; rolledBack?: boolean; wave: WaveInfo | null; env: string; label: string; place: string; tier: TierKey; state: EnvState; href: string; deployedBuild: string | null; holdReason: 'approval' | 'rule' | 'health' | 'failed' | null; gate: { name: string; sentence: string; label: GateLabel } | null; /** the build that failed upstream in this place's wave chain while the gates still refuse it here (not a candidate, not waiting) */ upstreamFailed?: string | null; /** the catalogue builds newer than this place's own that failed in this place (history, or the wave's own failure): what the row's note names when the tab offers fewer builds than the catalogue has */ failedHere?: string[]; heldBuilds: ReturnType<typeof candidateBuilds>; /** the builds a pin holds AT THIS PLACE: `newerBuildsShown`, the list the rollout's Overview and Gates tab count (a pin is per place, never the app baseline) */ newerShown: string[]; runs: string | null };
/** Every deployed place of an app (all tiers, test and staging included) with its own deployed build, WHY it holds newer builds, the gate that holds them and the builds held.
 *  invoice-api: eu-west failed (health), us-east and us-west held by the manual-approval gate (allowed a11c404 only). */
export function placeHolds(app: string, state: HomeState = 'incident'): PlaceHold[] {
	return placesOf(state, app).map((p) => {
		const pv = verdictAt(p.href, state);
		const approval = pv ? pv.state === 'awaiting-approval' : approvalHold(p.href) > 0;
		const held = candidateBuilds({ app, href: p.href });
		const gs = rawOf(p.href)?.status.gates ?? [];
		/* batch4 #3b/#3c: a build that failed upstream in the wave chain, while its failing site still RUNS it, is no candidate here but the gates still refuse it: the place is held BY THE WAVE (`upstreamFailed` names the build), with no build waiting. Once the failing site has rolled back from it nothing holds the wave (failed-builds.ts waveBlockingRevisions). */
		const failedC = failedWaveCand(p.href);
		const upstreamFailed = failedC ? (shortBuild(failedC.version ?? failedC.tag) ?? null) : null;
		const cands = candTags(p.href).length ? candTags(p.href) : failedC ? [failedC.tag ?? failedC.version ?? ''] : [];
		/* the one hold rule (gatesOf, the toast's waitsOn): held only when NO candidate is deployable, and some gate refuses the build in question */
		const rule = pv ? pv.state === 'held-by-rule' : p.state === 'held-by-rule' || (cands.length > 0 && refusingGates(gs, buildInQuestion({ href: p.href, app })).length > 0); /* no verdict: the place's own state (the model's, the one heldCauses and the banner read) still says it is held by a rule, never "health" */
		/* the row's own verdict: a place that runs its build (`running`) holds nothing here, whatever it still refuses for another build */
		const reason: PlaceHold['holdReason'] = p.state === 'failed' ? 'failed' : pv?.state === 'running' ? null : approval ? 'approval' : rule ? 'rule' : held.length && p.state !== 'healthy' ? 'health' : null;
		const g0 = approval || rule ? gateName({ state: approval ? 'awaiting-approval' : 'held-by-rule', href: p.href, word: '', key: `${app}@${p.env}` }, state) : null;
		/* a rule hold no gate object names (the dependency is a RolloutDependency join): the cause the banner and the Holding card both read is `heldCauses`' own; the sentence is the Gates tab's wording per kind */
		const g = g0 ?? (rule && !approval ? (() => { const h = heldCauses(state).find((x) => x.rows.some((r) => r.href === p.href || r.hrefs?.includes(p.href))); const c = h?.cause.replace(/^Waiting on /, ''); return c && !/^Held by /.test(c) ? { name: c, label: { kind: 'named', text: c } as GateLabel, sentence: h?.reason === 'check' ? checkHoldSentence(failureRecoveredNow(p.href)) : `Releases when ${c} ships a newer version` } : null; })() : null);
		const cat = appOrder(app, state);
		const failedBuilds = (p.version ? cat.slice(cat.lastIndexOf(buildName(app, p.version) ?? p.version) + 1) : []).filter((b) => failedHere(rawOf(p.href)?.status as never, { tag: b, version: b, revision: b }, waveFailedRevisions(rawOf(p.href) as never, envsOfSource())));
		return { bakePaused: p.bakePaused, rolledBack: p.rolledBack, wave: waveInfoOfHref(p.href), env: p.env, label: p.label, place: placeLabel({ tier: p.tier, regions: [p.label] }), tier: p.tier, state: p.state, href: p.href, deployedBuild: buildName(app, p.version), holdReason: reason, gate: g, upstreamFailed, failedHere: failedBuilds, heldBuilds: held, newerShown: newerBuildsShown(rawOf(p.href) as never, envsOfSource(), true).map((c) => { const b = (c as { version?: string; tag?: string }).version ?? (c as { tag?: string }).tag ?? ''; return shortBuild(b) ?? b; }), runs: p.version };
	});
}
/** Where a build already runs (the Builds list's "live in us-east, us-west"): the app's places whose deployed build is `build` (tab name, tag or SHA). */
export function buildPlaces(app: string, build: string, state: HomeState = 'incident'): { place: string; href: string; state: EnvState }[] {
	const want = buildName(app, build) ?? build;
	return placesOf(state, app).filter((p) => buildName(app, p.version) === want).map((p) => ({ place: placeLabel({ tier: p.tier, regions: [p.label] }), href: p.href, state: p.state }));
}
export type GateInfo = { /** identity, unique per gate: the gate's resource name (dependency gates folded). `name` is only a display name and repeats (every generated `ghd-xxxxx` reads "Gate"). */ id: string; name: string; kind: 'approval' | 'dependency' | 'schedule' | 'promotion' | 'other'; sentence: string; holding: boolean; places: string[]; /** the places this gate holds a build at RIGHT NOW (a subset of `places`, the ones it guards): the Holding card lists and counts only these */ holdsAt: string[]; held: string[]; releasedBy: string; /** the held-HERE count is not known yet (the place's detail has not answered): print a pending state, never `held.length` */ heldPending: boolean; /** a promotion gate's typed label (» + source chip): drawn by kind, never by `name` */ label?: GateLabel };
/** A detail page's OWN gates, approvals included (the list pages exclude approvals by rule): each gate once, the places it guards, the builds it holds, who/what releases it. */
export function gatesOf(app: string, state: HomeState = 'incident'): GateInfo[] {
	const out = new Map<string, GateInfo>();
	const phs = placeHolds(app, state);
	for (const p of placesOf(state, app)) {
		const ph = phs.find((x) => x.href === p.href); /* the place's own verdict names the promotion gate as the CAUSE: a place held by a dependency also carries passing promotion gates */
		const st = rawOf(p.href)?.status;
		const cands = (liveCands(st) ?? []).map((c) => c.tag ?? c.version ?? '');
		for (const g of st?.gates ?? []) {
			const gk = gateKindOf(g);
			const kind: GateInfo['kind'] = gk === 'approval' || gk === 'dependency' || gk === 'promotion' || gk === 'schedule' ? gk : 'other'; /* the backend's kind only: no name is read here */
			if (kind === 'promotion' && !(p.state === 'held-by-rule' && ph?.gate?.label.kind === 'promotion')) continue; /* a promotion gate that merely sequences (the place is healthy or rolled back) is no hold; only the place the model says a promotion gate HOLDS is a card (batch4 #76 D) */
			const promoLabel = kind === 'promotion' ? holdLabelOf(p.href, g, state, app, null) : null;
			const h0bake = st?.history?.[0]?.bakeStatus;
			const runs = h0bake === 'Deploying' || h0bake === 'InProgress'; /* a place that is deploying or checking its own build holds nothing: a rule that refuses a newer build is not this place's hold */
			const holding = cands.length > 0 && !runs && refusingGates([g], buildInQuestion({ href: p.href, app })).length > 0; /* the one rule, for the build in question: the approval target's where there is one (what the toast names), else the newest */
			const win = kind === 'schedule' ? windowNameOf(gateDisplayName(g.name, prettyOfGate(p.href, g.name))) : null;
			/* one card per provider (the RolloutDependency join: no name is parsed) and one per window by its published name: each place's schedule gate is its own object, but "Business Hours Only" is one card, not one per place */
			const k = kind === 'promotion' ? `promotion-${promoLabel?.kind === 'promotion' ? (promoLabel.source ?? '') : ''}` : kind === 'dependency' ? `dependency-${dependencyProviderOf(p.href, g.name) ?? g.name}` : kind === 'schedule' ? `schedule-${win ?? 'unnamed'}` : g.name;
			const e = out.get(k) ?? { id: k, name: kind === 'schedule' ? (win ?? 'Deploy window') : gateDisplayName(g.name, prettyOfGate(p.href, g.name)), kind, sentence: '', holding: false, heldPending: false, places: [], holdsAt: [], held: [], releasedBy: kind === 'approval' ? 'someone approves' : kind === 'dependency' ? 'its provider ships a newer version' : kind === 'schedule' ? 'the window opens' : kind === 'promotion' ? 'the previous environment is ready' : 'the rule allows it', ...(promoLabel ? { label: promoLabel } : {}) };
			e.places.push(placeLabel({ tier: p.tier, regions: [p.label] }));
			const hh = holding ? heldHere(p.href) : null;
			/* the place's own verdict decides whether it is held NOW: a healthy place whose gate would refuse a newer build, or one still checking its own build, is not held by this cause */
			if (holding && (p.state === 'held-by-rule' || p.state === 'awaiting-approval')) e.holdsAt.push(placeLabel({ tier: p.tier, regions: [p.label] }));
			if (holding && !hh) e.heldPending = true;
			if (holding) { e.holding = true; for (const c of cands) { if (hh && !hh.has({ tag: c })) continue; const n = buildName(app, c) ?? c; if (!e.held.includes(n)) e.held.push(n); } }
			e.sentence = `Releases when ${e.releasedBy}`;
			out.set(k, e);
		}
	}
	return [...out.values()];
}
/** ONE approval-scope rule: the viewer's Approve acts on the place the row links to (the first of a folded row's regions). `sentence` is what the row and the change print;
 *  `others` says what the remaining regions do: "N other regions wait on their own approvals" only when each one's own gate refuses the build, else "N other regions hold this build". */
export function approvalScope(row: Pick<RolloutRow, 'app' | 'tier' | 'regions' | 'href' | 'needsYou' | 'where'>, state: HomeState = 'incident'): { sentence: string; acts: string; n: number; of: number; others: string | null } {
	const of = Math.max(1, row.regions.length);
	const acts = row.regions[0] ?? row.where;
	const actsLabel = row.tier === 'prod' && acts !== 'prod' ? `prod-${acts}` : acts === 'prod' ? 'production' : acts;
	const rest = row.regions.slice(1);
	const own = rest.length > 0 && rest.every((l) => { const pl = placesOf(state, row.app).find((p) => p.label === l && p.tier === 'prod'); return !!pl && approvalHold(pl.href) > 0; });
	const others = rest.length ? (own ? `${rest.length} other regions wait on their own approvals` : `${rest.length} other region${rest.length === 1 ? '' : 's'} hold this build`) : null;
	/* ONE region count for an approval (Facia's waitScope): the prod regions that wait, of the app's prod regions ("5 of 6 regions", "6 regions" when all) */
	const sts = row.tier === 'prod' ? regionStates(row.app, state) : [];
	const k = sts.filter((r) => r.ink === 'waiting').length;
	const scope = sts.length > 1 && k ? (k === sts.length ? `${k} regions` : `${k} of ${sts.length} regions`) : null;
	return { sentence: `${sharedWord('approval', { yours: row.needsYou })} · ${scope ?? actsLabel}`, acts: actsLabel, n: 1, of, others };
}
/* ═══ approving in place (r34 r3-approve) ═══ */
/** What one Approve press releases: the build, the places (a folded prod row = every region whose own gate refuses it), and the tag each rollout is asked to allow.
 *  The wire contract (src/lib/api/approvals.ts): one `POST /api/rollouts/<ns>/<name>/approve {version}` per place. */
export type ApprovalTarget = { key: string; app: string; build: string; where: string; count: number; places: { href: string; label: string; tag: string }[]; href: string; /** what STILL holds the build once approved (a dependency's provider, another rule's name); null when nothing else does, i.e. the build really deploys */ waitsOn?: string | null; /** the same hold as `waitsOn`, as a typed label (a promotion is drawn by kind) */ waitsOnLabel?: GateLabel | null; /** the same hold as the row words it (`holdCause`), typed: draw it with CauseText, print `causeText(cause)` */ cause?: Cause | null; /** the build that will actually deploy when it is NOT the approved one (the newest build every gate allows after the approval); null when the approved build deploys */ deploys?: string | null };
type GateLite = { name: string; kind?: string | null; allowedVersions?: string[] | null; passing?: boolean | null };
/** The candidate a failed upstream build in the wave chain still names while its failing site RUNS it: no live candidate, but the gates still refuse it. */
function failedWaveCand(href: string) {
	const st = rawOf(href)?.status;
	const rawC = candsOf(rawOf(href)) ?? [], liveC = liveCands(st) ?? [];
	const blocking = waveBlockingRevisions(rawOf(href) as never, envsOfSource());
	return blocking.length ? rawC.find((c) => !liveC.includes(c) && blocking.some((r) => shaNamesBuild(r, c))) : undefined;
}
/** THE build a hold is judged against, for one place: the build a person is deciding on. At a place with an approval gate that is the approval target's build (`buildInQuestionFacts`: the one the toast names), otherwise the newest
 *  candidate (the one the rollout deploys next). Every caller of `refusingGates` (the approval target, the held row's title, the Holding card) asks THIS, so they cannot check different builds. '' when nothing is a candidate. */
export function buildInQuestion(place: { href: string; app: string }): string {
	const v = verdictAt(place.href);
	if (v) return v.target; /* the place verdict's own build in question: the model and every page judge ONE build */
	const st = rawOf(place.href)?.status;
	const cands = liveCands(st) ?? [];
	if (!cands.length) { const f = failedWaveCand(place.href); return f ? (f.tag ?? f.version ?? '') : ''; }
	return cands[0].tag ?? cands[0].version ?? '';
}
/** the place's verdict from the env model (`AppEnv.placeVerdict`), memoised per model and place: one lookup table per rebuilt model */
const VERDICTS = new WeakMap<object, Map<string, PlaceVerdict | null>>();
function verdictAt(href: string, state: HomeState = 'incident'): PlaceVerdict | null {
	const m = homeModel(state);
	let t = VERDICTS.get(m);
	if (!t) { t = new Map(); for (const a of m.apps) for (const e of a.envs) t.set(e.href, e.placeVerdict ?? null); VERDICTS.set(m, t); }
	return t.get(href) ?? null;
}
/** The provider a dependency gate waits on, from the RolloutDependency join (namespace + `status.gateName`; `spec.providerRef.name`): the SAME source the held row's "Waits on <provider>" is built from (blocking-story's `ctx.dependency`). */
const dependencyProviderOf = (href: string, gateName: string): string | null => {
	const ns = hrefParts(href)?.ns;
	const items = ((source() as unknown as { rolloutDependencies?: { items?: { metadata?: { namespace?: string }; spec?: { providerRef?: { name?: string } }; status?: { gateName?: string } }[] } }).rolloutDependencies?.items) ?? [];
	return items.find((d) => d.metadata?.namespace === ns && d.status?.gateName === gateName)?.spec?.providerRef?.name ?? null;
};
/** THE one title of the gate that holds a build: the held row's "Held by <title>" and the Approved toast's "waits on <title>" both print THIS, so they cannot differ (cold cache or warm).
 *  A dependency is titled by its provider (the RolloutDependency join, else the app's own dependency hold when the backend says `dependency`); every other gate (a window, a check, a kind this dashboard has no word for)
 *  by `gateDisplayName`, the one gate name: the published pretty name, else the readable resource name, else the plain word "Gate" until a name is published. Same source as `causeLabelForGates`' `dependency` subject and `clock` label. */
export function holdTitleOf(href: string, g: GateLite, state: HomeState, app: string, key: string | null): string {
	return gateLabelText(holdLabelOf(href, g, state, app, key));
}
/** The same name as a typed label: a promotion gate is `promotion` + its source environment, never the sentence the environment controller published (gate-label.ts); any other gate is `named` by `holdTitleOf`'s rule. Surfaces that draw use this; sinks use `holdTitleOf`. */
export function holdLabelOf(href: string, g: GateLite, state: HomeState, app: string, key: string | null): GateLabel {
	if (gateKindOf(g) === 'promotion') return gateLabel(g, null, promotionSourceOfHref(href));
	return { kind: 'named', text: holdNameOf(href, g, state, app, key) };
}
function holdNameOf(href: string, g: GateLite, state: HomeState, app: string, key: string | null): string {
	const joined = dependencyProviderOf(href, g.name);
	if (joined) return joined;
	if (gateKindOf(g) === 'dependency') {
		const ny = homeModel(state).fleet.needsYou;
		/* a place without its own entry is gated by the same provider as the app's other dependency holds */
		const provider = (key ? ny.find((n) => `${n.app}@${n.env}` === key)?.facts?.provider : null) ?? ny.find((n) => n.app === app && n.facts?.provider)?.facts?.provider;
		if (provider) return provider;
	}
	const name = gateDisplayName(g.name, prettyOfGate(href, g.name));
	/* a window nobody has named yet is "Deploy window", never the bare "Gate" */
	return gateKindOf(g) === 'schedule' ? (windowNameOf(name) ?? 'Deploy window') : name;
}
/** THE ONE CAUSE FORMATTER: what a place says it is held by, the same string on the row ("Held by Permits newest only") and the Approved toast. A window nobody has named yet (the display name is still the generic "Gate",
 *  until the gate's pretty name is published) reads as what it is, "Waits for the deploy window"; once named, "Held by Business Hours Only". */
export function holdCause(href: string, g: GateLite, state: HomeState, app: string, key: string | null): Cause {
	const label = holdLabelOf(href, g, state, app, key);
	const title = gateLabelText(label);
	const kind = gateKindOf(g);
	return kind === 'schedule' ? [windowHeld(title)] : title === 'Gate' ? [`Held by ${g.name}`] : kind === 'dependency' || !!dependencyProviderOf(href, g.name) ? [`Held by ${title}`] : ['Held by ', labelPart(label)];
}
/** the cause of a place the verdict holds by a rule (null: the place is not held by a rule, or its verdict is awaiting-approval) */
export function placeCause(href: string, app: string, key: string | null, state: HomeState = 'incident'): Cause | null {
	const v = verdictAt(href, state);
	return v?.state === 'held-by-rule' ? holdCause(href, v.first, state, app, key) : null;
}
const candidatesOf = (href: string) => candsOf(rawOf(href)) ?? [];
const candTags = (href: string): string[] => (liveCands(rawOf(href)?.status) ?? []).map((c) => c.tag ?? c.version ?? '');
/** The newest build that deploys after `tag` is approved at a place (null: nothing deploys). */
const deploysAfterApproval = (href: string, tag: string): string | null => deployableTags(rawOf(href)?.status.gates ?? [], candTags(href), tag)[0] ?? null;
export function approvalTarget(row: Pick<RolloutRow, 'app' | 'tier' | 'href' | 'regions'>, state: HomeState = 'incident'): ApprovalTarget | null {
	/* the row's own verdict decides: a place that runs its build (`running`) offers no approval */
	const asks = (href: string): boolean => { const v = verdictAt(href, state); return v ? v.state !== 'running' : approvalHold(href) > 0; };
	const own = placesOf(state, row.app).filter((p) => p.tier === row.tier && asks(p.href) && (p.href === row.href || !row.regions.length || row.regions.includes(p.label)));
	const ps = own.length ? own : asks(row.href) ? placesOf(state, row.app).filter((p) => p.href === row.href) : [];
	if (!ps.length) return null;
	const all = ps.map((p) => ({ href: p.href, label: p.label, tag: buildInQuestion({ href: p.href, app: row.app }) })).filter((p) => p.tag);
	/* ONE build per approval: the dialog, the toast and the write name the first place's build, and only the places whose own build in question is that one are approved with it (a region another rule steers to a different build asks on its own) */
	const places = all.filter((p) => p.tag === all[0]?.tag);
	if (!places.length) return null;
	const where = placeLabel({ tier: row.tier as TierKey, regions: places.map((p) => p.label) });
	/* what still refuses the build in question after the approval: the place verdict's own first refuser, titled and worded by the one formatter the row uses */
	const holds = places.map((p) => { const v = verdictAt(p.href, state); return v?.state === 'held-by-rule' ? { title: holdTitleOf(p.href, v.first, state, row.app, null), label: holdLabelOf(p.href, v.first, state, row.app, null), cause: holdCause(p.href, v.first, state, row.app, null) } : null; }).find((x) => !!x) ?? null;
	const waitsOn = holds?.title ?? null, waitsOnLabel = holds?.label ?? null;
	const dep = waitsOn ? null : deploysAfterApproval(places[0].href, places[0].tag);
	const deploys = dep && dep !== places[0].tag ? (shortBuild(candidatesOf(places[0].href).find((c) => (c.tag ?? c.version) === dep)?.version ?? dep) ?? dep) : null;
	return { key: `${row.app}|${row.tier}|${places.map((p) => p.href).sort().join(',')}`, app: row.app, build: buildInQuestionFacts({ app: row.app, href: places[0].href })?.build ?? places[0].tag, where, count: places.length, places, href: row.href, waitsOn, waitsOnLabel, cause: holds?.cause ?? null, deploys };
}
/** THE viewer's approval at ONE rollout page (the rollout detail and its Gates tab): the very target Home, /apps and /envs offer for the row that folds this place, or null when the viewer cannot give the approval (or nothing asks). Same predicate, `actionFor` + `approvalTarget`; never a second one. */
export function approvalAskAt(href: string, state: HomeState = 'incident'): ApprovalTarget | null {
	const norm = (h: string) => h.split(/[?#]/)[0].replace(/\/(gates)?\/?$/, '');
	const want = norm(href);
	for (const row of rollouts(state).rows) {
		if (actionFor(row)?.kind !== 'approve') continue;
		const t = approvalTarget(row, state);
		if (t?.places.some((p) => norm(p.href) === want)) return t;
	}
	return null;
}
/** the viewer can give the approval this place waits on (the ONE predicate, approvalAskAt): the strips draw the ring of `approval-yours` where it is true */
export const canApproveAt = (href: string, state: HomeState = 'incident'): boolean => approvalAskAt(href, state) !== null;
type Snap = { r: RawRollout; status: RawRollout['status']; href: string };
const SNAPS = new Map<string, Snap[]>();
/** Apply an approval to the fixture in place (the optimistic step): each place's approval gate allows its held builds and the named build starts deploying, unless another hold (`t.waitsOn`) still refuses it: then it stays a held candidate. */
export function grantApproval(t: ApprovalTarget): void {
	const snaps: Snap[] = [];
	for (const p of t.places) {
		const r = hrefParts(p.href) ? raws().find((x) => x.metadata.namespace === hrefParts(p.href)!.ns && x.metadata.name === hrefParts(p.href)!.name) : null;
		if (!r) continue;
		snaps.push({ r, status: structuredClone(r.status), href: p.href });
		const st = r.status;
		const held = (candsOf(r) ?? []).map((c) => c.tag ?? c.version ?? '');
		const own = approvalGateOf(st.gates ?? [], held);
		const deployTag = deploysAfterApproval(p.href, p.tag);
		for (const g of st.gates ?? []) if ((g === own || gateKindOf(g) === 'approval') && g.allowedVersions != null) g.allowedVersions = approvalWrite(g.allowedVersions, p.tag);
		/* something other than the approval (a dependency, another rule: `t.waitsOn`, the same predicate as the toast) still refuses the build:
		   it stays a held candidate, which the product already renders as that hold, and nothing is claimed to be deploying */
		if (t.waitsOn || !deployTag) continue;
		const sliceCands = (st as { candidates?: { tag: string }[] }).candidates;
		if (Array.isArray(sliceCands)) (st as { candidates?: { tag: string }[] }).candidates = sliceCands.filter((c) => c.tag !== deployTag);
		st.history = [{ version: { tag: deployTag, version: deployTag, revision: deployTag }, timestamp: RD.NOW.toISOString(), bakeStatus: 'Deploying', bakeStartTime: RD.NOW.toISOString(), triggeredBy: { kind: 'User', name: viewerLogin() } }, ...(st.history ?? [])];
	}
	SNAPS.set(t.key, snaps);
	resetHomeModel(); bumpApprovals();
}
/** Undo: restore each place exactly as it was before the approval. */
export function revokeApproval(t: ApprovalTarget): void {
	for (const s of SNAPS.get(t.key) ?? []) s.r.status = s.status;
	SNAPS.delete(t.key);
	resetHomeModel(); bumpApprovals();
}
/** the viewer must never appear as the person on their own change or build */
export const isViewer = (login: string | null | undefined): boolean => !!login && (login.toLowerCase() === viewerLogin().toLowerCase() || (!isLive() && login === 'danielreed'));
export const personOf = (login: string | null | undefined): string | null => (isViewer(login) ? null : login ?? null);

/* ═══ environment & change detail (AD v2 aa, bb, ff, gg, hh, ii, jj) ═══ */
export type Inbound = { app: string; build: string; from: TierKey | null; reason: string | null; href: string | null };
/** (aa) Builds NOT yet running in an environment: the app's newest build runs elsewhere (upstream) but no place of this tier runs it; `reason` is why the tier holds it. A build already checking in the tier belongs to its row. */
/** the place's release candidates minus the builds that failed here and were rolled back from (view-models/failed-builds.ts): THE "Newer builds" list every count and hold reads */
/** the fleet lists the wave chain of every place lives in (live source, else the pinned fixture) */
const envsOfSource = () => ({ environments: source().environments as unknown as Environment[], rollouts: source().rollouts as unknown[] });
/** the place's release candidates minus the builds that failed here or upstream in its wave chain (view-models/failed-builds.ts, ONE rule): THE "Newer builds" list every count reads. `st` is a place's status (found back in the rollouts by identity) */
function liveCands(st: RawRollout['status'] | null | undefined): RawRel[] | undefined {
	const ro = raws().find((r) => r.status === (st as unknown));
	const cands = candsOf(ro);
	if (!cands) return undefined;
	return liveForPlace(ro as never, cands, envsOfSource());
}
export function inbound(state: HomeState, tier: TierKey): Inbound[] {
	const causes = heldCauses(state);
	const out: Inbound[] = [];
	for (const a of homeModel(state).apps) {
		const ps = placesOf(state, a.app);
		const here = ps.filter((p) => p.tier === tier);
		if (!here.length) continue;
		/* no release = not affected: a tier whose places have no releases is not an arrival point for any build */
		if (here.every((p) => noReleasesAt(p.href))) continue;
		const newest = ps[0]?.newest;
		if (!newest || here.some((p) => p.version === newest)) continue;
		/* batch4 #1: a build that failed in a place of this tier (history, or the wave's own `bake failed on <rev>`) and was rolled back is not inbound while the tier runs its rollback target */
		if (here.some((p) => failedHere(rawOf(p.href)?.status as never, { tag: newest, version: newest, revision: newest }, waveFailedRevisions(rawOf(p.href) as never, envsOfSource())))) continue;
		let build = newest;
		let up = ps.filter((p) => p.version === newest && p.state !== 'failed').map((p) => p.tier).sort((x, y) => RANK_T[y] - RANK_T[x])[0] ?? null;
		/* the catalogue's newest runs nowhere: the newest build a healthy LOWER tier runs, newer than this tier's, is still the promote target (the tab's "Ready to promote") */
		if (!up) {
			const order = appOrder(a.app, state);
			const hereAt = Math.max(...here.map((p) => behindIn(order, p.version) ?? Infinity));
			for (let i = order.length - 1; i >= 0 && !up; i--) {
				const cand = order[i];
				if (behindIn(order, cand)! >= hereAt) break;
				const src = ps.filter((p) => p.version === cand && p.state !== 'failed' && RANK_T[p.tier] < RANK_T[tier]).map((p) => p.tier).sort((x, y) => RANK_T[y] - RANK_T[x])[0];
				if (src && !here.some((p) => failedHere(rawOf(p.href)?.status as never, { tag: cand, version: cand, revision: cand }, waveFailedRevisions(rawOf(p.href) as never, envsOfSource())))) { up = src; build = cand; }
			}
		}
		const causeOf = (p: AppPlace) => causes.find((c) => c.rows.some((r) => r.href === p.href));
		const holder = here.find((p) => causeOf(p));
		const hold = holder ? causeOf(holder) : undefined;
		/* a newer catalogue build that no other place runs (healthy) and nothing holds here is nothing to promote: the app is Behind (env-page), not inbound. Held, it is inbound: the hold is the story. */
		if (!up && !hold) continue;
		/* the tile names a cause and links to a place that cause holds, never to a sibling (a pinned region) it does not */
		out.push({ app: a.app, build: buildName(a.app, build) ?? build, from: up, reason: hold?.cause ?? null, href: (holder ?? here[0]).href });
	}
	return out;
}
/** QA2 #5: ARRIVING = an inbound build nothing holds back. A build held on an approval / rule / check is waiting, not moving, so tiles must not claim it is arriving (the gangway's `ready` column is this same set). */
export const isArriving = (x: Inbound): boolean => !x.reason;
/** (bb) The verb(s) of a place: every fact the tab states, e.g. checkout-edge prod = ["waits on approval", "d09e6f4 checking 25m"]; `text` joins them. */
export function stateVerb(row: TRow, state: HomeState = 'incident'): { facts: string[]; text: string } {
	const facts: string[] = [];
	const cause = (() => { const c = heldCauses(state).find((x) => x.rows.some((r) => r.href === row.href)); return c ? c.cause.replace(/^Waiting on /, 'held by ').replace(/^Held by /, 'held by ').replace(/^Waiting/, 'waits').replace(/^waits for approval$/, 'waits on approval') : null; })();
	if (row.group === 'failed') facts.push('failing');
	else if (row.state === 'awaiting-approval') facts.push('waits on approval');
	else if (row.state === 'held-by-rule') facts.push(cause ?? 'held by a rule');
	if (row.stillChecking) facts.push(`${buildTitle(row)} checking ${ago(row.since)}`);
	else if (row.state === 'checking' || row.state === 'deploying') facts.push(`${buildTitle(row)} ${row.state === 'checking' ? 'checking' : 'deploying'} ${ago(row.since)}`);
	if (row.regions.length > 1) facts.unshift(`${row.regions.length} prod regions`);
	return { facts, text: facts.join(' · ') };
}
/** (ff) The rows of ONE place (a region or a non-prod environment): folded rows are unfolded so a region page lists that region only. */
export function rowsOf(state: HomeState, tier: TierKey, label: string): TRow[] {
	/* perf: asked once per (change x place) by `classified`; the answer is the place's, so one per scope */
	return scoped(`rowsOf|${state}|${tier}|${label}`, () => rowsOfRaw(state, tier, label));
}
function rowsOfRaw(state: HomeState, tier: TierKey, label: string): TRow[] {
	const out: TRow[] = [];
	/* placeLabel prints a lone "prod" region as "production"; callers hold that DISPLAY label, so accept it for the raw region (else the row is lost and a failing place reads as a healthy rest place) */
	const raw = tier === 'prod' && label === 'production' ? 'prod' : label;
	for (const r of rollouts(state).rows) {
		if (r.tier !== tier || !(r.regions.includes(label) || r.regions.includes(raw))) continue;
		const pl = placesOf(state, r.app).find((p) => p.tier === tier && (p.label === label || p.label === raw));
		out.push(r.regions.length === 1 ? r : { ...r, key: `${r.app}@${label}`, regions: [label], where: label, place: label, href: pl?.href ?? r.href, regionsOf: null, hrefs: undefined });
	}
	return out;
}
type ChangeBuilds = { sha: string | null; contained: string[]; entry: FxChange | undefined };
const changeBuilds = (c: Pick<ChangeItem, 'repo' | 'mergedAt' | 'title'>): ChangeBuilds => scoped(`cb|${c.repo}|${c.mergedAt}|${c.title}`, () => changeBuildsRaw(c));
const changeBuildsRaw = (c: Pick<ChangeItem, 'repo' | 'mergedAt' | 'title'>): ChangeBuilds => {
	const entry = chgList().find((x) => x.repo === c.repo && x.mergedAt === c.mergedAt) ?? chgList().find((x) => x.title === c.title);
	let contained = (entry as unknown as { containedIn?: string[] } | undefined)?.containedIn ?? [];
	if (entry?.kind === 'pr' && entry.number != null) {
		const j = githubJson<{ containedIn?: string[] }>(`/api/github/pulls/${(entry as unknown as { owner?: string }).owner ?? 'exampleco'}/${entry.repo}/${entry.number}`);
		if (Array.isArray(j?.containedIn)) contained = j!.containedIn!;
	}
	const sha = shortRevisionOrNull(entry?.mergeCommitSha) ?? null;
	/* the change's own commit always carries it (a record without a containedIn list still names its own build) */
	return { sha, contained: [...new Set([...contained.map((x) => shortRevision(x)), ...(sha ? [sha] : [])])], entry };
};
/** (gg) Every place of the change's apps with its deployed build and whether that build CONTAINS the change (the PR's own containedIn: a "Custom build" does not count). */
type PlaceOfChange = { app: string; place: string; tier: TierKey; build: string | null; state: EnvState; href: string; containsChange: boolean }[];
export function placesOfChange(c: Pick<TChange, 'repo' | 'apps' | 'mergedAt' | 'title'>, state: HomeState = 'incident'): PlaceOfChange {
	return scoped(`poc|${state}|${c.repo}|${c.mergedAt}|${c.title}|${c.apps.join(',')}`, () => placesOfChangeRaw(c, state));
}
/**
 * A build counts as carrying a change only if it is ON THE RELEASE LINE (the app's catalogue order, releases/order.ts: the same order the app page's ledger
 * uses) AND contains the commit. A build outside the order is the ledger's "Custom build": labelled, never counted, here as there. (An app with no catalogue
 * at all, a mock or a list not loaded, has no line to be off: every build passes.) Bug found 2026-12-03: orders-api dev runs e936e6f, which the PR's
 * `containedIn` lists, but the app page calls it a Custom build; the change page counted it as running #105 and said "3 of 3".
 */
const CUSTOM_BUILDS = new WeakMap<object, Map<string, Set<string>>>();
export const releaseLineOf = (state: HomeState, app: string): ((build: string | null | undefined) => boolean) => {
	/* the app page's own decision: the ledger's Custom builds (a build off the catalogue's order, or, with no catalogue, any build but the newest deploy); computed ONCE per app */
	/* memoised per SOURCE SNAPSHOT, not per derivation scope: the ledger is the costliest read here and a build's place on the release line only changes
	   with the data (a new snapshot), so /changes and Home pay it once per snapshot (perf: 10 -> 26 ms per calm re-derivation with a per-scope cache) */
	const src = homeModelRaw('incident') as object; /* the snapshot's ONE built model (home-data's per-source cache, dropped by resetHomeModel), so an in-place fixture change re-derives */
	let bySrc = CUSTOM_BUILDS.get(src);
	if (!bySrc) CUSTOM_BUILDS.set(src, (bySrc = new Map()));
	const k = `${state}|${app}`;
	let custom = bySrc.get(k);
	if (!custom) bySrc.set(k, (custom = new Set(ledgerCustomOf(
		/* the ledger's own sequence, from the builds alone: placeHolds + ledgerOf also read a commit range and a headline per build (thousands of GitHub asks on a big fleet) for titles this never prints */
		placesOf(state, app).map((p) => ({ href: p.href, deployedBuild: buildName(app, p.version), heldBuilds: (liveCands(rawOf(p.href)?.status) ?? []).map((c) => { const shown = c.version ?? c.tag ?? ''; return { build: shortBuild(shown) ?? shown }; }) })),
		(href) => rawOf(href)?.status.history?.[0]?.timestamp ?? null))));
	const set = custom;
	return (build) => !set.has(shortBuild(build) ?? build ?? '');
};
/** perf: what a change does NOT decide about an app's places (the place, its build and whether the build is on the release line), built once per app per scope; a change only adds `containsChange` */
function placeBases(state: HomeState, app: string) {
	return scoped(`pbase|${state}|${app}`, () => {
		const onLine = releaseLineOf(state, app);
		return placesOf(state, app).map((p) => ({
			app, place: placeLabel({ tier: p.tier, regions: [p.label] }), tier: p.tier, build: buildName(app, p.version), state: p.state, href: p.href,
			sha: shortRevisionOrNull(rawOf(p.href)?.status.history?.[0]?.version.revision) ?? p.version ?? '', onLine: onLine(p.version)
		}));
	});
}
function placesOfChangeRaw(c: Pick<TChange, 'repo' | 'apps' | 'mergedAt' | 'title'>, state: HomeState): PlaceOfChange {
	const { contained } = changeBuilds(c);
	return c.apps.flatMap((app) => placeBases(state, app).map((b) => ({ app, place: b.place, tier: b.tier, build: b.build, state: b.state, href: b.href, containsChange: containsBuild(contained, b.sha, { onLine: b.onLine, failed: b.state === 'failed' }) })));
}
/** (hh) The PR's own commits (head commit with the PR's title and author) and, separately, the builds carrying the change. */
export function changeCommits(c: Pick<TChange, 'repo' | 'apps' | 'mergedAt' | 'title'>, state: HomeState = 'incident'): { commits: { sha: string; title: string; author: string | null }[]; builds: { app: string; build: string; places: string[] }[] } {
	const { entry } = changeBuilds(c);
	const id = buildIdentity(shortRevisionOrNull(entry?.mergeCommitSha));
	const commits = entry ? [{ sha: shortRevision(entry.mergeCommitSha), title: id?.title ?? entry.title, author: id?.author ?? entry.author ?? null }] : [];
	const by = new Map<string, { app: string; build: string; places: string[] }>();
	for (const p of placesOfChange(c, state)) if (p.containsChange && p.build) { const k = `${p.app}|${p.build}`; const e = by.get(k) ?? { app: p.app, build: p.build, places: [] }; e.places.push(p.place); by.set(k, e); }
	return { commits, builds: [...by.values()] };
}
/** (ii) Every deploy that carried the change, one row per place and deploy, rollbacks and redeploys included, with the tab's own timestamps, oldest first. */
type HistoryOfChange = { app: string; place: string; build: string; at: string; /** the entry's position in its rollout's `status.history` (newest first): the identity two entries of one second do not share */ idx: number; /** `status.history[].id`, unique per rollout, when the controller wrote one */ id?: number; kind: 'deploy' | 'rollback' | 'redeploy'; who: string; outcome: string; href: string; /** the entry's bakeStartTime (every health check healthy) and bakeEndTime (the bake finished), when the controller wrote them: Time to prod's stage ends */ bakeStart?: string | null; bakeEnd?: string | null }[];
export function historyOfChange(c: Pick<TChange, 'repo' | 'apps' | 'mergedAt' | 'title'>, state: HomeState = 'incident'): HistoryOfChange {
	return scoped(`hoc|${state}|${c.repo}|${c.mergedAt}|${c.title}|${c.apps.join(',')}`, () => historyOfChangeRaw(c, state));
}
/** perf: an app's deploy history entries with what a change does not decide (the revision, the release line, the printed row), built once per app per scope */
function historyBases(state: HomeState, app: string) {
	return scoped(`hbase|${state}|${app}`, () => {
		const onLine = releaseLineOf(state, app);
		const out: { rev: string; onLine: boolean; ms: number | null; row: HistoryOfChange[number] }[] = [];
		for (const e of homeModel(state).apps.find((x) => x.app === app)?.envs ?? []) {
			const raw = rawOf(e.href);
			if (!raw || e.state === 'not-deployed') continue;
			const acts = deployActs(raw as never);
			const place = placeLabel({ tier: tierOfEnv(e), regions: [e.label] });
			/* a build the place has since deployed PAST (every entry but its newest) was a build of this place's pipeline when it ran, whatever the line says now: an app with no catalogue calls
			   every build but the newest deploy "Custom", which would drop the exact build a place ran hours before a newer one (reach.ts: the first containing deploy is the time). Only the place's
			   CURRENT build can be a Custom build the place still runs (the ledger's word, R8-DES-3). */
			(raw.status.history ?? []).forEach((h, i) => {
				const k = acts[i]?.kind;
				out.push({ rev: shortRevision(h.version.revision ?? h.version.tag ?? ''), ms: instantMs(h.timestamp), onLine: i > 0 || onLine(h.version.version ?? h.version.tag ?? h.version.revision), row: { app, place, build: shortBuild(h.version.version ?? h.version.tag ?? h.version.revision) ?? '', at: h.timestamp, idx: i, ...(h.id != null ? { id: h.id } : {}), kind: k === 'rollback' ? 'rollback' : k === 'redeploy' ? 'redeploy' : 'deploy', who: h.triggeredBy?.kind === 'User' && h.triggeredBy.name ? RD.pretty(h.triggeredBy.name) ?? 'Automatic' : 'Automatic', outcome: h.bakeStatus ?? 'Succeeded', href: e.href, bakeStart: h.bakeStartTime ?? null, bakeEnd: h.bakeEndTime ?? null } });
			});
		}
		return out;
	});
}
function historyOfChangeRaw(c: Pick<TChange, 'repo' | 'apps' | 'mergedAt' | 'title'>, state: HomeState): HistoryOfChange {
	const { contained } = changeBuilds(c);
	const out: HistoryOfChange = [];
	/* a Custom build never carried the change (releaseLineOf) */
	const ms = new Map<HistoryOfChange[number], number | null>();
	for (const app of c.apps) for (const b of historyBases(state, app)) if (containsBuild(contained, b.rev, { onLine: b.onLine })) { const r = { ...b.row }; out.push(r); ms.set(r, b.ms); }
	/* the instants are parsed once per entry (in historyBases), not once per comparison: same order as `oldestFirst` (earliest first, no instant last, stable) */
	return out.sort((x, y) => { const a = ms.get(x)!, b = ms.get(y)!; return a === null || b === null ? (a === b ? 0 : a === null ? 1 : -1) : a - b; });
}
/** (jj) The cost of a failure: the newer builds a place holds behind it, with the PR each one carries and whether it is the viewer's. */
export function heldBehind(row: Pick<RolloutRow, 'app' | 'href'>): { count: number; builds: { build: string; pr: number | null; title: string | null; author: string | null; mine: boolean }[]; includesViewer: boolean } {
	const builds = candidateBuilds(row).map((h) => {
		const tag = (liveCands(rawOf(row.href)?.status) ?? []).find((c) => (c.version ?? c.tag) === h.build || c.tag === h.build)?.tag;
		const id = buildIdentity(tag, row.href);
		return { build: h.build, pr: id?.pr ?? null, title: id?.title ?? h.title, author: id?.author ?? h.author, mine: isViewer(id?.author) };
	});
	return { count: builds.length, builds, includesViewer: builds.some((b) => b.mine) };
}

/**
 * The places an app is held at, every cause counted once (rules, approvals and a pin alike; `placeStateWithPin`): the banner's headline
 * ("Held in staging and 3 prod regions"). The chip's prod figure is this same set restricted to prod. Null when nothing is held.
 */
export function heldUnion(item: Pick<TApp, 'placeList'>): { count: number; sentence: string } | null {
	const held = item.placeList.filter((p) => { const st = placeStateWithPin(p.state, p.pinned); return st === 'held-by-rule' || st === 'awaiting-approval'; });
	if (!held.length) return null;
	return { count: held.length, sentence: `Held in ${whereWords(held.map((p) => ({ tier: p.tier, label: p.label })))}` };
}
/** The app's production regions held right now, every cause and the pin counted once (`heldUnion`'s prod set): "3 of 5 regions" / "5 regions" when all, null when one region or none is held. Home's Fleet chip and the rollout page's region scope read this one phrase. */
export function heldRegionsPhrase(app: string, state: HomeState = 'incident'): string | null {
	const prod = placesOf(state, app).filter((p) => p.tier === 'prod');
	const k = prod.filter((p) => { const st = placeStateWithPin(p.state, p.pinned); return st === 'held-by-rule' || st === 'awaiting-approval'; }).length;
	return prod.length > 1 && k > 1 ? (k === prod.length ? `${k} regions` : `${k} of ${prod.length} regions`) : null;
}
/** The held banner of an app held by more than one cause: the headline counts every held place (`heldUnion`), the message lists each cause once. Null when one cause (or none) holds it: that cause's own sentence is the headline. */
export function heldBanner(item: Pick<TApp, 'placeList'>, holds: { text: string; parts: Cause }[]): { title: string; message: Cause } | null {
	const causes = [...new Map(holds.map((h) => [h.text, h.parts] as const)).values()]; /* one per cause, keyed on its plain text */
	const u = causes.length > 1 ? heldUnion(item) : null;
	return u ? { title: u.sentence, message: joinCause(...causes.flatMap((c, i) => (i ? [' · ', c] : [c]))) } : null;
}
/** One hold of an app, as a sentence plus what kind it is: pages branch on `approval`, never on the sentence's words. The approval hold says "your" when the viewer can give it. */
/** "Waiting on X" -> "Waits on X" in a cause's leading plain run (the app grammar), the label untouched */
export const waitsCause = (c: Cause): Cause => mapPlain(c, (t, i) => (i === 0 ? heldBy(t) : t));
export type Hold = { text: string; /** `text` typed: a promotion hold carries its label */ parts: Cause; approval: boolean };
export function appHolds(item: Pick<TApp, 'app' | 'holdCauses'>, state: HomeState): Hold[] {
	const out: Hold[] = [];
	for (const hc of heldCauses(state)) {
		const mine = hc.rows.filter((r) => r.app === item.app);
		if (!mine.length) continue;
		const approval = hc.cause === sharedWord('approval');
		const word: Cause = approval ? [sharedWord('approval', { yours: mine.some((r) => actionFor(r)?.kind === 'approve') })!] : waitsCause(hc.parts);
		const parts = joinCause(word, ` in ${mine.map((r) => r.place).join(' and ')}${hc.window?.opens ? ` · ${hc.window.opens}` : ''}`);
		out.push({ text: causeText(parts), parts, approval });
	}
	return [...out, ...item.holdCauses.filter((c) => /^Pinned/.test(causeText(c))).map((parts) => ({ text: causeText(parts), parts, approval: false }))];
}
/** The lead of a waiting app's state line (Apps list tile): the hold's own words without its place or clock. "Waits on payments-svc in prod" -> "Waiting on payments-svc"; a window or a rule keeps its own wording ("Held by Business Hours Only", "Waits for the deploy window"), it is never wrapped again in "Waiting on". */
export function holdLead(text: string): string { return causeText(holdLeadCause([text])); }
/** `holdLead` on a typed cause: the same edits on the plain runs (the suffix on the last, the verb on the first), a label untouched */
export function holdLeadCause(c: Cause): Cause {
	const t = mapPlain(c, (r, i, n) => { let x = r; if (i === n - 1) x = x.replace(/ · opens .*$/, '').replace(/ in [\w.-]+(?: and [\w.-]+)*$/, '').replace(/ in \d+ (?:prod regions|places)$/, ''); if (i === 0) x = x.replace(/^Waits on /, 'Waiting on '); return x; });
	const head = typeof t[0] === 'string' ? t[0] : '';
	return /^(Held by|Waits for|Pinned)\b/.test(head) || (head.startsWith('Waiting on ') && /^Waits on /.test(typeof c[0] === 'string' ? c[0] : '')) ? t : joinCause('Waiting on ', t);
}
/* ═══ inbox, arrivals, held causes ═══ */
export type InboxItem = { row: TRow; action: RolloutRow['action']; reason: string; steps: Step[] };
export function inbox(state: HomeState, starred?: ReadonlySet<string>) {
	const R = rollouts(state, starred);
	const items: InboxItem[] = R.rows.filter((r) => r.needsYou).sort(urgency).map((r) => ({
		row: r, action: r.action, steps: r.steps,
		reason: r.failure?.line ?? (r.state === 'awaiting-approval' ? sharedWord('approval', { yours: true })! : r.alsoApproval ? alsoApprovalAsk(r.alsoApproval, R.c.m.fleet.needsYou.find((n) => n.app === r.app && `${n.app}@${n.env}` === r.key)?.facts.window?.opensAt ?? null) : r.cause ?? r.word)
	}));
	return { items, count: items.length, R };
}
export type TArrival = ArrivalRow & { /** the build as the tab names it ("4.42.0-42") */ build: string | null; href: string | null };
export function arrivals(state: HomeState): TArrival[] {
	const R = RD.rollouts(state);
	return RD.arrivalRows(R.activity, R.c.m.apps).map((a) => {
		const envs = (R.c.m.apps.find((x) => x.app === a.app)?.envs ?? []).filter((e) => tierOfEnv(e) === 'prod' && e.state !== 'not-deployed' && e.version && Math.abs(Date.parse(e.arrivedAt ?? a.at) - Date.parse(a.at)) < 30 * 60000);
		const e = envs[0];
		return { ...a, build: e ? buildName(a.app, e.version) : null, href: e?.href ?? null };
	});
}
/** A closed deploy window is named one way everywhere (`window-words.ts`): "Held by Business Hours Only", or "Waits for the deploy window" until a name is published. Its clock is a separate clause (`windowOpens`). */
export function windowCause(w: { label: string; opensAt: string | null } | undefined): string {
	return windowHeld(w?.label);
}
/** "opens 14:00" (`formatWhen(...).clock`); null with no published transition */
export function windowOpens(w: { label: string; opensAt: string | null } | undefined, now: Date = new Date()): string | null {
	return windowOpensClause(w?.opensAt ? formatWhen(w.opensAt, now).clock || null : null);
}
export type HeldCause = { key: string; cause: string; /** the cause typed (a promotion hold carries its label, drawn by kind); `cause` is `causeText(parts)`, the key and every plain sink */ parts: Cause; /** the needs-you reason behind the cause (dependency, check, clock, pinned), when the model gave one */ reason?: string; places: string[]; rows: TRow[]; /** set when a deploy window holds these places: the clause that says when it opens ("opens Mon 09:00 UTC"), null with no published transition */ window?: { opens: string | null } };
/** One entry per hold cause, from the model's needsYou facts: "Waiting for approval", "Waiting on payments-svc", "Waiting on Integration tests" (a check is named as the Gates tab prints its gate). */
export function heldCauses(state: HomeState, tier?: TierKey): HeldCause[] {
	const R = rollouts(state);
	const ny = new Map(R.c.m.fleet.needsYou.map((n) => [`${n.app}@${n.env}`, n]));
	const out = new Map<string, HeldCause>();
	for (const r of R.rows) {
		if (r.group !== 'approval' && r.group !== 'held') continue;
		if (tier && r.tier !== tier) continue;
		/* a multi-region row is keyed by its first region, the needs-you entry by its lead one: look the row's other regions up too, or its window loses its clock */
		const n = ny.get(r.key) ?? r.regions.map((g) => ny.get(`${r.app}@${r.tier}-${g}`)).find((x) => !!x);
		const f = n?.facts;
		/* a window hold: the model's own clock fact, or the place verdict's first refuser being a schedule (the same predicate the row's cause reads) */
		const vf = verdictAt(r.href, state);
		const byVerdict = vf?.state === 'held-by-rule' && gateKindOf(vf.first) === 'schedule' ? { label: holdTitleOf(r.href, vf.first, state, r.app, r.key), opensAt: f?.window?.opensAt ?? null } : null;
		const win0 = f?.reason === 'clock' ? (f.window ?? byVerdict ?? { label: '', opensAt: null }) : byVerdict;
		/* the schedule join can miss for one place (its fallback label is the generic "a deploy window") while the place's own gate carries the rule's name ("Business hours"): the SAME rule is named one way, by the gate, and only a window with no name anywhere is "the deploy window" */
		const gateWin = win0 && !windowNameOf(win0.label) ? (rawOf(r.href)?.status?.gates ?? []).filter((g) => !g.passing && gateKindOf(g as never) === 'schedule').map((g) => windowNameOf(prettyOfGate(r.href, g.name) ?? g.displayName)).find((n) => !!n) : null;
		const win = gateWin ? { ...win0!, label: gateWin } : win0;
		/* a place whose first refuser is a PROMOTION gate: named by kind and its source environment, drawn (» [STAGING]), never by the controller's sentence */
		const pg = !win && r.state === 'held-by-rule' ? gateName(r, state) : null; /* gateName never blames a promotion gate while another rule refuses: a promotion label here means it is the ONLY refuser */
		const promo: Cause | null = pg?.label.kind === 'promotion' ? ['Held by ', pg.label] : null;
		const cause = promo ? causeText(promo)
			: r.state === 'awaiting-approval' ? 'Waiting for approval'
			: win ? windowCause(win)
			: f?.reason === 'dependency' ? (f.provider ? `Waiting on ${f.provider}` : 'Waiting on a dependency')
			: f?.reason === 'check' ? (f.checks?.length ? `Waiting on ${f.checks.map((c) => gateDisplayName(c, prettyOfGate(r.href, c))).join(', ')}` : 'Waiting on a check')
			: f?.reason === 'pinned' ? 'Pinned'
			: /^Held by (?!a rule)/.test(r.word) ? r.word.replace('Held by ', 'Waiting on ') : `Held by ${vf?.state === 'held-by-rule' ? (holdTitleOf(r.href, vf.first, state, r.app, r.key) === 'Gate' ? vf.first.name : holdTitleOf(r.href, vf.first, state, r.app, r.key)) : ((rawOf(r.href)?.status.gates ?? []).find((g) => g.passing === false) ? ((x) => { const t = gateDisplayName(x.name, prettyOfGate(r.href, x.name)); return t === 'Gate' ? x.name : t; })((rawOf(r.href)?.status.gates ?? []).find((g) => g.passing === false)!) : 'its gate')}`;
		const e = out.get(cause) ?? { key: cause, cause, parts: promo ?? [cause], ...(f?.reason ? { reason: f.reason as string } : {}), places: [], rows: [], ...(win ? { window: { opens: windowOpens(win) } } : {}) };
		e.places.push(`${r.app} · ${r.place}`);
		e.rows.push(r);
		out.set(cause, e);
	}
	return [...out.values()].sort((a, b) => b.rows.length - a.rows.length || a.cause.localeCompare(b.cause));
}

/* silence unused-import lint for re-exported helpers */
void NOW;
void ago;

/* ═══ r34 v2 CD r3 — block owned by the change-detail lane (appended; the truth lane may move it) ═══ */
/** The TAB's own commit range for ANY build of a rollout (not only the one it runs now): title, author and the commit list of the range "release listed before it → this build"
 *  (the same mock endpoint the Overview / History read; `buildRange` is this for the deployed build, `heldBuilds` for the candidates). `build` is the tag, the version or the
 *  short name the tab prints ("a11c202", "4.45.0-45"). null when the rollout has no such release or the mock has no range. A BUILD is the subject: the person is the commit's author. */
export function buildCommitOf(href: string, build: string | null | undefined): { title: string; author: string | null; sha: string; commits: { sha: string; title: string; author: string | null }[] } | null {
	if (!build) return null;
	const rel = relsOf(rawOf(href)) ?? [];
	const r = rel.find((x) => x.tag === build || x.version === build || (x.revision ?? '').startsWith(build));
	const tag = r?.tag ?? r?.version ?? build;
	const range = tabRange(href, tag);
	return range ? { title: range.title, author: range.author, sha: shortRevision(r?.revision ?? tag), commits: range.commits } : null;
}

/* ═══ r5 rollouts lane (appended) ═══ */
/** r5: true when `at` is the timestamp of the place's NEWEST history entry (the one the tab's header describes). A page that masks a place's current state (?calm / ?quiet) uses it to tell
 *  "this failure is the place's current state" from "this failure is behind us". */
export function isCurrentEntry(href: string, at: string): boolean {
	return rawOf(href)?.status.history?.[0]?.timestamp === at;
}
/** r6 T3: when a failed history entry (identified by its timestamp `at`) was followed by a healthy one: the timestamp of the NEXT newer Succeeded entry of the place, which is
 *  what the History tab prints as "Healthy at ... · 20m ago". null when nothing newer has succeeded (the place is still failing, or the next entry is still baking). */
export function recoveredAt(href: string, at: string): string | null {
	const h = rawOf(href)?.status.history ?? [];
	const i = h.findIndex((e) => e.timestamp === at);
	if (i <= 0) return null;
	const n = h.slice(0, i).reverse().find((e) => (e.bakeStatus ?? 'Succeeded') === 'Succeeded');
	return n?.timestamp ?? null;
}
/** r5 S8: the bake's length as the tab prints it on a finished check ("1m 0s"); null while it runs or when the entry has no bake window. */
export function bakeDuration(row: Pick<RolloutRow, 'href'>): string | null {
	const e = rawOf(row.href)?.status.history?.[0];
	if (!e?.bakeStartTime || !e.bakeEndTime) return null;
	const s = Math.max(0, Math.round((Date.parse(e.bakeEndTime) - Date.parse(e.bakeStartTime)) / 1000));
	return formatShortDuration(s * 1000);
}
// apps-12 (AT7): the builds a place has deployed, newest first, as the Builds card prints them when nothing newer exists (title and author as the tab's History headline)
export function deployedHistory(href: string, n = 8): { build: string; title: string | null; author: string | null; at: string | null }[] {
	return (rawOf(href)?.status.history ?? []).slice(0, n).map((h) => {
		const v = h.version as { tag?: string; version?: string; revision?: string };
		const tag = v.tag ?? v.version ?? v.revision ?? '';
		const sha = shortRevisionOrNull(v.revision) ?? '';
		const r = tabRange(href, tag);
		return { build: shortBuild(v.version ?? v.tag) ?? tag, title: titleOfBuild(href, sha || tag, r?.title ?? null), author: r?.author ?? null, at: h.timestamp ?? null };
	});
}
// inbox-15: the build a place runs by its href alone (a healthy place the roster leaves out of `rows`); the tab header's own build title
export const buildAtHref = (href: string): string | null => buildTitle({ href, version: '' }) || null;
