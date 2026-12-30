/**
 * THE PR-CENTRIC PIPELINE — "is my PR in yet, why not, when", per service.
 *
 * Reads the design doc's Frontend section
 * (`luka-polish-revisions-pass-6-design-20260910-092839.md`) for the exact
 * precedence this implements; this file is that precedence, and nothing
 * else decides it. `/pr/{owner}/{repo}/{number}` and `PipelineCard.svelte`
 * (both owned by a later lane) render what this computes; they invent none
 * of it.
 *
 * ── WHAT "CONTAINS THE PR" MEANS ──────────────────────────────────────────
 *
 * The backend's `containedIn` is `{mergeCommitSha} ∪ {commits on base since
 * mergedAt}`, capped at 300. A revision is a LITERAL member of that set or
 * it is not — that membership test alone answers rules 1 and 2 below
 * (`history[].version.revision`), because `versionHistoryLimit` (default
 * 10) keeps the deploy history close enough to HEAD that the 300-commit cap
 * essentially never bites there; the fixture proving the shape ("build sha
 * is a descendant of the merge commit", the rebase-merge case) is exactly
 * this — a revision that is not `mergeCommitSha` itself but is still, quite
 * literally, IN the set the backend already computed.
 *
 * `status.availableReleases`, by contrast, can span far more history than
 * ten deploys, so a release's revision genuinely can fall outside a
 * TRUNCATED (`containedInAll: true` — the backend's name for "the
 * since-list was cut at 300") set without being absent — that is what
 * `containment()` below's `release.created` vs `mergedAt` fallback is for,
 * and it applies ONLY there (rule 3/4's boundary), never to a history
 * entry. When `containedInAll` is `false` the list is COMPLETE, so absence
 * from it is authoritative: not built, no fallback, whatever `created`
 * says.
 *
 * ── KNOWN LIMITATION: A REVERT PR ─────────────────────────────────────────
 *
 * `containedIn` is built from commit ANCESTRY on `base`, which cannot tell
 * a commit that re-applies a change from one that reverts it — both are
 * "since mergedAt" the same way. So this module will keep reporting the
 * ORIGINAL pr's cells as `live` after a later PR reverts it, because the
 * revert commit is itself in the same `containedIn` set. The design doc
 * records this as an accepted v1 limitation ("a later slice can subtract
 * reverted ranges"); `pr-pipeline.test.ts`'s revert fixture asserts the
 * CURRENT behaviour so a future fix has something concrete to change.
 */
import { releaseBake, deployLeftMs, hasChecks } from './bake-checks';
import { availableReleases, noReleasesOf } from '$lib/releases/registry.svelte';
import type { Rollout, Environment, RolloutDependency, HealthCheck } from '$lib/../types';
import { releaseMetadataUnresolved } from '$lib/../types';
import { getDisplayVersion } from '$lib/utils';
import { parseGoDuration } from '$lib/utils';
import { getEnvironmentRank } from '$lib/env-order';
import { groupRolloutsByApp, repoKeyFromSource, repoLabel, envFamilyWord, type AppCell, shortRevision } from '$lib/version-utils';
import { deployActs, historyAtLimit, type DeployAct } from '$lib/history-marks';
import { rolloutPath } from '$lib/source-dashboard';
import type { EnvironmentTheme } from '$lib/environment-theme';
import { gateAllows } from './promotion';
import {
	blockingStory,
	buildGateContext,
	classifyGate,
	holdCausePhrase,
	type GateContext
} from './blocking-story';
import { heldVerdict } from './held';
import { median, leadTime, type LeadEnv, type LeadDeploy } from './lead-time';
import { detectRolloutStuck, worstChangeCell } from '../rollout-cards';
import { buildRolloutGraph, contractHoldsForRollout, type RolloutGraph } from './dependency-graph';
import { historyEntrySince } from './event-age';

export type PrState =
	| 'not-built'
	| 'gated'
	| 'pinned'
	| 'waiting-upstream'
	/**
	 * ⭐ FIX PASS ITEM 4 (2026-09-10) — "AMBER IS RESERVED FOR STUCK". Split
	 * off `waiting-upstream` for the case its own `gateSubjectKind ===
	 * 'environment'` names — a NORMAL promotion-order wait ("waiting for dev
	 * to deploy it first"), nobody blocking anything, just this env's own
	 * turn hasn't come up yet. `waiting-upstream` is now reserved for a
	 * `'service'`-subject dependency wait, which IS something a rule is
	 * actively refusing — the two used to share one state and one amber
	 * field/ring, which painted the ordinary, expected "not promoted here
	 * yet" case with the same "needs a look" colour reserved for a genuine
	 * stuck dependency. Colour and glyph both key off this new state, never
	 * off `gateSubjectKind` at render time (`LandingMark.svelte`,
	 * `landing-grid.ts`).
	 */
	| 'queued'
	| 'promoting'
	| 'deploying'
	| 'baking'
	| 'retrying'
	| 'failed'
	| 'cancelled'
	| 'rolled-back'
	| 'live';

/**
 * Where `PipelineCard.svelte` can fetch the FULL gate object, lazily, when a
 * reader expands this cell's reason. `rolloutGates` are not streamed with
 * the list (`blocking-story.ts:403`'s own doc comment) — this is a HANDLE,
 * never fetched by this module, never rendered raw in prose (the gate id is
 * deliberately absent from `reason`; see `blocking-story.ts`'s "FIVE handle
 * lines in one viewport" rule).
 */
export type PrGateHint = {
	cluster: string;
	namespace: string;
	rolloutName: string;
	gateName: string;
};

export type PrCell = {
	cluster: string;
	envName: string;
	/**
	 * ⭐ GAP FILLED BY F2 (`PipelineCard`/route lane): the row needs a
	 * destination (`namespace`/`rolloutName`, alongside `cluster` above) and
	 * an env-identity `Chip` (`theme`) — both were on F1's own `AppCell` all
	 * along (`version-utils.ts`) and simply were not carried through
	 * `buildCell`'s narrower return shape. Added here rather than threading
	 * `AppCell` itself through the card, so the card's one input stays the
	 * VM's own cell type.
	 */
	namespace: string;
	rolloutName: string;
	theme: EnvironmentTheme | null;
	/** Promotion-order rank, `getEnvironmentRank` — dev → staging → prod. */
	envRank: number;
	state: PrState;
	/** The "why", one sentence fragment, never the raw gate id. */
	reason: string;
	/** ISO instant this state began, or `null` when it cannot be known. */
	since: string | null;
	/** This rollout's own median bake span, `null` under a 2-sample guard. */
	usuallyMs: number | null;
	/** Time left on the bake (the engine's rows, else `spec.bakeTime`) or the deploy deadline, or `null`. */
	bakeLeftMs: number | null;
	/** The display name of the build this cell is about, `''` when none. */
	releaseLabel: string;
	/** The git revision this cell is about, `null` when none. */
	revision: string | null;
	/**
	 * `true` on a `live` cell whose actually-deployed revision is a LATER
	 * commit that also carries the PR — the PR's own merge commit has
	 * already been superseded by a later build, so the cell is live but not
	 * because of the exact commit that shipped it.
	 */
	superseded: boolean;
	/**
	 * On a `superseded` live cell, WHAT THE LATER BUILD IS DOING —
	 * the head's own `bakeStatus`, so the muted note can say what actually
	 * happened instead of assuming it went well.
	 *
	 * `null` when we know a later build shipped and nothing more (Rule 1's
	 * tail infers supersession from `mergeCommitSha` alone, where the head
	 * HAS succeeded), and on every non-superseded cell.
	 */
	supersededHeadStatus: string | null;
	/** See `PrGateHint`. `null` when this cell's state names no gate. */
	gateHint: PrGateHint | null;
	/**
	 * ⭐ GAP FILLED BY F2 — `ClassifiedGate.label` ("the gate in words an
	 * operator can act on", `blocking-story.ts`'s own phrase), set ONLY on a
	 * `gated` cell. This is the `<name>` in the card's fixed "gated by
	 * <name>" sentence; `reason` (`pick.short`) stays the fuller muted-text
	 * clause so the two never restate one fact twice.
	 */
	gateLabel: string | null;
	/**
	 * ⭐ GAP FILLED BY F2 — `ClassifiedGate.subject` (the upstream env or
	 * service NAME, never a sentence), set ONLY on a `waiting-upstream`
	 * cell. This is the `<service/env>` in "waiting on <service/env>".
	 */
	gateSubject: string | null;
	/**
	 * `ClassifiedGate.subjectKind`, carried through so `pr-cell-copy.ts` can
	 * pick the right verb: `'environment'` (a promotion order — "waiting for
	 * dev to deploy it first") reads differently from `'service'` (a
	 * dependency — "waiting on hello-api-app"). `null` off a `waiting-upstream`
	 * cell.
	 */
	gateSubjectKind: 'service' | 'environment' | 'schedule' | null;
	/**
	 * ⭐ ITEM 3 (2026-09-10 fix pass). `true` when this VM cannot yet back up
	 * a specific rule name or kind for a `gated` cell — either `classifyGate`
	 * itself said `pending` (the schedule join has not landed), or the gate
	 * classified as `approval`/`unknown` with NO owner evidence (this module
	 * never supplies `rolloutGates`, so that classification is a guess it
	 * cannot stand behind; it may really be a closed schedule). `gateLabel`
	 * is null exactly when this is `true`. The row renders a generic "held
	 * by a rule" sentence and a `SkeletonBar` for the reason — never the
	 * gate's raw Kubernetes id — until the "why" disclosure's lazy fetch
	 * (which DOES supply owner evidence and the schedule join) resolves it.
	 */
	gatePending: boolean;
	/**
	 * ⭐ ROUND 3, ITEM 1(e) (2026-09-10 fix pass) — "HELD FOR APPROVAL, BEFORE
	 * THE ROW'S OWN FETCH RESOLVES." `classifyGate`'s `approval` kind is
	 * this module's DEFAULT guess for any allow-list gate with no
	 * promotion/dependency/schedule join (`gatePending`'s own doc comment —
	 * this module supplies no `rolloutGates`, so the guess cannot be trusted
	 * enough to print a rule NAME). It is, however, still the single most
	 * likely kind for that shape (a schedule gate misclassifying this way is
	 * the known, narrower exception `gatePending` exists to protect
	 * against) — trustworthy enough for the ROW's OWN generic sentence
	 * ("held for approval" instead of the vaguer "held by a rule") while the
	 * row's lazy "why" fetch (which DOES carry `rolloutGates` and the
	 * schedule join) is still in flight or not yet opened. `false` unless
	 * `gatePending` is also `true` — never overrides a resolved `gateLabel`.
	 */
	gateApprovalGuess: boolean;
	/**
	 * ⭐ FIX PASS ITEM 5 (2026-09-10). The dependency's own contract name
	 * (`api`, say) and the range the gate actually evaluates (`^1.68.0`) —
	 * `classifyGate`'s own `contract`/`need` fields, carried through so the
	 * VERDICT can name "the honest when" (`buildChangeVerdict`'s own "will
	 * not move on its own — needs X" tail) without re-deriving them from
	 * `reason`'s free text. `null` off every cell except a `waiting-upstream`
	 * one whose gate resolved to a dependency (`gateSubjectKind: 'service'`).
	 */
	gateContract: string | null;
	gateRequiredVersion: string | null;
	/**
	 * ⭐ FIX PASS ITEM 7, 2026-09-11 — THE SERVED VERSION, NAMED APART FROM
	 * `reason`'s FREE TEXT. `blocking-story.ts`'s dependency branch builds
	 * its `short` sentence as `Waiting for <provider> to ship <contract>
	 * <need> — it is on <have>` — one string, on `pull/4` printed VERBATIM
	 * three times: the held banner (14px), this cell's own reason paragraph
	 * (11px), and again inside "Why is it held?". `have` (`pick.have`,
	 * `dep.providedVersion` in `blocking-story.ts`) is the ONE fragment of
	 * that sentence that genuinely differs row to row (DEV/STAGING/PROD can each
	 * be a version behind the provider's head by a different amount); the
	 * rest of the sentence is the SAME clause the banner already prints.
	 * Carried through so `PipelineRow` can state "on 1.67.0" beside its env
	 * chip and version instead of repeating the whole clause — see that
	 * component's own doc comment. `null` off every cell except a
	 * `waiting-upstream` one whose gate resolved to a service dependency
	 * that HAS a served version to report (the same guard `gateContract`/
	 * `gateRequiredVersion` already use).
	 */
	gateProvidedVersion: string | null;
	/**
	 * ⭐ FIX PASS ITEM 5. Set by `joinDependencyReasons`'s own cross-service
	 * pass (RULING 4) — `true` when the provider named by `gateSubject` has
	 * NOT built this change AT ALL yet, meaning this cell genuinely cannot
	 * resolve on its own no matter how long the reader waits: nothing here
	 * is moving until the provider ships. `false` (never `true`) off every
	 * other state.
	 */
	providerHasNoBuild: boolean;
	/**
	 * ⭐ RULING 1 (CHANGES-2026-09-10 fix pass, "SUPERSEDED IS LIVE"). `false`
	 * when this VM cannot yet trust a POSITIVE containment claim beyond an
	 * exact sha match — a bare-sha `PrPipelineMeta` with an empty
	 * `containedIn` and `containedInAll: false` (the stub shape
	 * `{mergeCommitSha, containedIn: [], containedInAll: false}` §3
	 * constructs before the `commits/:sha` endpoint's real ancestry list is
	 * wired in). Same value on every cell this call produces — see
	 * `buildPrPipeline`'s own `containmentKnown` local. When `false`,
	 * `buildCell` refuses to report `promoting`/`waiting-upstream` off a
	 * merely-exact-match candidate (that candidate may already be a
	 * superseded, historical release while the real head — unprovably —
	 * already carries the change) and reports `not-built`/"not built
	 * (unverified)" instead, so the page can fetch real ancestry rather than
	 * print a confident but possibly-wrong "promoting shortly"/"waiting for
	 * staging".
	 */
	containmentKnown: boolean;
	/**
	 * ⭐ ROUND 2, R2.3 — `ChangeHistoryCard`'s OWN DATA. Every entry in THIS
	 * rollout's `status.history` that carries the change (`set.has(revision)`
	 * — the SAME membership test rules 1/2 above already run; no second
	 * containment pass) — "ran here before" and "rolled back" survive as
	 * real facts even on a cell whose CURRENT state is `not-built` (the
	 * change shipped here once and was later superseded). Newest first,
	 * same order as `status.history` itself. `act` is `history-marks.ts`'s
	 * own `deployActs(rollout)[i]`, index-aligned — the identical
	 * rollback/forward/redeploy classification the rollout detail History
	 * tab already computes, not a second one.
	 *
	 * ⚠️ OPTIONAL, DELIBERATELY — three fixture files this lane does not own
	 * (`changes.test.ts`, `landing-grid.test.ts`, both LA's) construct
	 * `PrCell` literals directly; making these three fields REQUIRED would
	 * force an edit to files outside this lane's ownership for a field
	 * those tests never read. `buildCell` (the only real producer) always
	 * sets all three; a hand-built fixture that omits them simply has none
	 * to show, same as omitting any other optional field elsewhere in this
	 * type.
	 */
	historyMatches?: PrHistoryMatch[];
	/** `history-marks.ts`'s own `historyAtLimit` — this rollout's retained
	 *  history may have evicted an earlier deploy of this change. */
	historyAtLimit?: boolean;
	/** `rollout.spec.versionHistoryLimit`, or the controller's own default —
	 *  the number `ChangeHistoryCard`'s retention caveat names. */
	versionHistoryLimit?: number;
	/**
	 * ⭐ (2026-10-11, squad-changes "Median merge→prod" fix). `true` when
	 * this cell's OLDEST `historyMatches` entry (`historyMatches[length -
	 * 1]`, since both arrays share `status.history`'s own newest-first
	 * order) is PROVABLY this change's first arrival here: the retained
	 * history has an entry OLDER than it, and — because this is by
	 * construction the oldest entry that carries the change — that older
	 * entry cannot itself carry it. `false` when the oldest matching entry
	 * IS the oldest entry retained at all (a 1-entry history included): the
	 * window may simply have rolled past an even earlier arrival, so
	 * calling this one "first" would be a fact about the window, not about
	 * the change. `changes.ts`'s own `firstProdLeadMs` is the one reader —
	 * see its doc comment for why the distinction matters. Optional for the
	 * same reason `historyMatches` is: hand-built `PrCell` fixtures outside
	 * this lane never set it, and a missing value reads as `false` there.
	 */
	firstLandingProven?: boolean;
	/**
	 * ⭐ ROUND 2 (squad-changes, "worst-wins", 2026-10-09). `true` when the
	 * SAME shared predicate every other list surface reads
	 * (`detectRolloutStuck`, `rollout-cards.ts`) finds this exact rollout
	 * wedged — run here, once, on the real `Rollout` + its peer environments
	 * (`buildPrPipeline` has both; `rollout-cards.ts`'s own `worstChangeCell`
	 * does not, and must never re-derive it). Optional/`undefined` on a
	 * hand-built fixture that skips it (`changes.test.ts`,
	 * `change-lanes.test.ts`'s own literals) — `changeStateRankFor` reads a
	 * missing value as `false`, never as "unknown, treat as stuck".
	 */
	stuck?: boolean;
	/**
	 * ⭐ (held-predicate, 2026-10-11, coordinator ruling — "refused here vs
	 * not reached yet") `held.ts`'s ONE shared predicate, `heldVerdict(story,
	 * cell.envName).held` — the SAME call `rollout-cards.ts`'s
	 * `buildRolloutCards` makes for its own cards. `true` only when the
	 * build has passed every earlier stage of its own chain and THIS stage
	 * genuinely refuses it (an approval, a contract, a same-tier order gate,
	 * a schedule, or a check) — never merely "hasn't reached this stage yet"
	 * (that reads `waitsForEnv`, below, instead). Superseded the OLD
	 * `promotionHoldBreakdown(rollout, ctx).allHeld` read, which could not
	 * tell the two apart and read a build still working through dev as
	 * "held" at every later stage it had never been offered to.
	 * `rollout-cards.ts`'s `changeStateRankFor` reads this directly rather
	 * than re-deriving "held" from `state` — see that module's own doc
	 * comment. Optional/`undefined` on a hand-built fixture that skips it —
	 * and there it is NOT read as `false` (unlike `stuck`): `isEnvHeld` lets
	 * the cell's own held-like state (gated / pinned / waiting-upstream)
	 * stand, because `held` only ever NARROWS that state (a gated cell some
	 * other candidate can get past is not held). A non-held-like state is
	 * never held, whatever this says.
	 */
	held?: boolean;
	/**
	 * Why this cell is held, as the shared cause predicate without its subject
	 * ("waiting on an approval", "waiting for payments-svc ~2.9.0", "waiting
	 * on promotion order"): `holdCausePhrase`, the phrase Home and the Overview
	 * print. Null when the cell is not held (or on a hand-built fixture).
	 */
	holdCause?: string | null;
	/**
	 * ⭐ shared/approval-words (2026-10-12, coordinator ruling). `true` exactly
	 * when this cell is held on a PERSON, never a rule that clears on its
	 * own — the SAME shared predicate `held.ts`'s `heldVerdict`/
	 * `isHeldByApproval` reads elsewhere (`cause === 'person'`), read off the
	 * SAME `BlockingStory` this cell's own `holdCause` is built from, so the
	 * two can never disagree. Falls back to `gateApprovalGuess` (this VM's
	 * own pre-resolution guess, `gatePending`'s doc) only when `held` itself
	 * is `false` — a cell can be individually `gated` without EVERY
	 * deployable candidate being held (`PrCell.held`'s own doc) and still
	 * deserves the approval wording rather than a bare "held". `false`
	 * (never `undefined`-as-true) on a hand-built fixture that skips it.
	 */
	approvalWait?: boolean;
	/**
	 * ⭐ (held-predicate) Set exactly when NOT held because an earlier-tier
	 * promotion gate (this app's own chain) has not delivered the candidate
	 * here yet — the upstream environment's raw name, `held.ts`'s
	 * `heldVerdict(story, envName).waitsForEnv` verbatim. `null` when held
	 * (nothing to wait for) and `null` when not held for any other reason
	 * (nothing blocking at all). The "waits for staging" copy a caller draws
	 * for a not-yet-reached stage reads this field directly — never a second,
	 * locally re-derived "what's in front of me" guess.
	 */
	waitsForEnv?: string | null;
};

/** One matched `status.history` entry — see `PrCell.historyMatches`. */
export type PrHistoryMatch = {
	/** `status.history[].id`, unique per rollout; two entries can share a second, so this (not `timestamp`) is the entry's identity */
	id?: number;
	/** position in the rollout's `status.history` (newest first) */
	index: number;
	revision: string | null;
	displayVersion: string;
	timestamp: string;
	bakeStatus: string;
	triggeredBy: { kind: 'User' | 'System'; name: string } | null;
	act: DeployAct;
};

export type PrService = {
	appName: string;
	/** this app's rollouts have no releases (no source, or an empty catalogue): its builds are not promoted past the place they are in. The state word, or undefined. */
	noReleases?: string;
	/** `github.com/owner/repo`, this app's OWN `status.source`, normalised. */
	sourceRepo: string;
	cells: PrCell[];
	/** The rollup sentence, e.g. "live in dev · baking in staging". */
	furthest: string;
	/**
	 * ⭐ ITEM 11 (2026-09-10 fix pass). The SAME rollup, folded to a form
	 * that fits a narrow card — "1 of 3 live", "held in dev · stg" — for
	 * `Card`'s `verdictCompact`, shown instead of `furthest` below a 560px
	 * card width. See `compactFurthestSentence`'s own doc comment for the
	 * fold order. ⭐ RULING 7 (2026-09-10 fix pass): the held reading names
	 * the FAMILY WORDS of the held environments, never a bare count.
	 */
	furthestCompact: string;
	/** This app's own dev→prod lead time, `null` with fewer than 2 samples. */
	leadTimeMs: number | null;
	/**
	 * ⭐ RULING 2 (CHANGES-2026-09-10 fix pass, "NOT-BUILT HAS NO ETA"). `true`
	 * when some OTHER service of this same repository has at least one cell
	 * whose state is not `not-built` — i.e. the change HAS been built
	 * somewhere on this cluster, just not for THIS service.
	 *
	 * ⚠️ ROUND 3 (2026-09-10 ruling A, "NO RELEASE MEANS NOT AFFECTED") —
	 * LARGELY VESTIGIAL NOW. `buildPrPipeline` only ever keeps a service in
	 * `PrPipelineVM.services` when IT ITSELF has release evidence
	 * (`unaffectedServices` is where a service with none goes instead), so
	 * "a service with no build of its own, while a sibling has one" is a much
	 * rarer shape than it used to be — kept for compatibility (a hand-built
	 * fixture, or the narrow case every cell of an otherwise-included service
	 * reads `not built (unverified)`), but `pr-cell-copy.ts` no longer reads
	 * it (see `cellStateSentence`'s own doc).
	 */
	builtElsewhere: boolean;
};

/** THE SHORT VERDICT'S TONE — CHANGES-2026-09-10 §2b/§3. Canonical home is
 *  here (not `changes.ts`): `buildChangeVerdict` below is the ONE frontier
 *  verdict function the change page, the index row and the Home card all
 *  share (ruling 3); `changes.ts`'s own `changeVerdict` re-exports this type
 *  and thinly wraps the function so existing call sites keep working. */
export type ChangeVerdictTone = 'live' | 'held' | 'failed' | 'active' | 'not-built';

export type PrPipelineVM = {
	services: PrService[];
	/** The page's one verdict line, e.g. "live everywhere". Sentence-cased for
	 *  head-band prose; same words `verdictWord` carries, lower-cased. */
	verdict: string;
	/** The SAME verdict, lower-case, undecorated — §2b's row-word spelling
	 *  ("held in dev on hello-api-app"), for a caller that colours the word
	 *  by `verdictTone` rather than dropping it into a capitalised sentence. */
	verdictWord: string;
	verdictTone: ChangeVerdictTone;
	/** See `PrCell.containmentKnown` — one value for the whole PR/commit. */
	containmentKnown: boolean;
	/** ⭐ RULING 5 (COUNTS). Every rollout (cell) this change could possibly
	 *  land in, on this cluster — ⭐ ROUND 3: scoped to `services` (INCLUDED
	 *  services only; see `unaffectedServices`), never the wider set of every
	 *  app that merely sources this repository. */
	rolloutsTotal: number;
	/**
	 * Cells whose state is not `not-built` — "N of M rollouts have a build
	 * of this change".
	 *
	 * ⭐ ROUND 3 (2026-09-10 ruling A). NOW REDUNDANT, `=== rolloutsTotal` in
	 * every ordinary case: a service is only ever kept in `services` when it
	 * has release evidence, and every cell of a kept service that would
	 * otherwise read `not-built` is recast `queued` (see
	 * `remapForIncludedService`) — so there is nothing left for this filter
	 * to exclude. Kept as its own field for callers that already read it
	 * (rather than assuming it equals `rolloutsTotal`); the ONE case it can
	 * still differ is the rare all-cells-`not built (unverified)` shape
	 * (`buildCell`'s ruling-1 honesty guard), which is intentionally NOT
	 * recast — see `remapForIncludedService`'s own doc.
	 */
	rolloutsWithBuild: number;
	/** Cells whose state is `live`. */
	rolloutsLive: number;
	/**
	 * ⭐ ROUND 3 (2026-09-10 ruling A, "NO RELEASE MEANS NOT AFFECTED"). App
	 * names this PR's own repository matches on this cluster, but which carry
	 * NO release evidence for this exact change (no exact/descendant sha
	 * match anywhere in history or `availableReleases`) — dropped out of
	 * `services` entirely rather than rendered as an empty/"not built" card.
	 * Exposed for debugging ONLY; no product surface renders this list.
	 */
	unaffectedServices: string[];
	/**
	 * ⭐ ROUND 3 (2026-09-10 ruling A). `true` when this repository DOES have
	 * at least one app deploying it on this cluster, but NONE of them carry
	 * any release evidence for this exact change — "assume CI didn't release
	 * it for a reason" (the tech lead's own words). Distinct from the
	 * `services.length === 0` case where NO app on this cluster sources this
	 * repository at all (`verdictWord`/`verdict` stay "not built here" for
	 * that one, unchanged). A `noRelease` VM has `services: []` and a verdict
	 * of "no release for this commit yet" — no per-service card, one line.
	 */
	noRelease: boolean;
};

/**
 * The PR facts `fetchPull` (`api/pulls.ts`) resolves, plus the repo it is on.
 *
 * ⭐ `number` IS OPTIONAL (CHANGES-2026-09-10 §3): a bare commit reference —
 * `/changes/<repo>/<sha>`, no PR behind it at all — constructs this same
 * shape with no PR number, `containedIn: []`, `containedInAll: false` (exact
 * membership: only `mergeCommitSha` itself counts, never a truncation
 * fallback). Nothing in this module reads `number` — it exists for a
 * caller's own head band (a PR page prints `#N`; a bare-sha page does not) —
 * so leaving it unset changes no VM behaviour at all.
 */
export type PrPipelineMeta = {
	owner: string;
	repo: string;
	number?: number;
	mergedAt: string | null;
	mergeCommitSha: string | null;
	containedIn: readonly string[];
	containedInAll: boolean;
	/**
	 * ⭐ RULING 1 (CHANGES-2026-09-10 fix pass). Explicit override for
	 * `buildPrPipeline`'s own "do I actually have real ancestry data" check.
	 * Optional and additive: a caller that has verified real ancestry (a
	 * fully-resolved PR, or a bare sha whose `commits/:sha` fetch came back
	 * with an authoritative empty list — genuinely zero commits since) may
	 * pass `true` even with `containedIn: []`. Omitted, the default is
	 * `containedIn.length > 0 || containedInAll` — which reads a `{
	 * containedIn: [], containedInAll: false }` stub (§3's bare-sha
	 * construction, before `commits/:sha` is wired for a given caller) as
	 * UNKNOWN, never as "verified empty".
	 */
	containmentKnown?: boolean;
	/**
	 * ⛔ `containedIn` IS NOT EVIDENCE ABOUT THIS FLEET. See
	 * `PullRequestInfo.containedInUnknown`: the backend could not compute a
	 * meaningful containment list — the walk failed, or the PR is STACKED and
	 * its base is a branch nothing deploys from. Distinct from
	 * `containedInAll`, which means the walk ran and was truncated.
	 *
	 * When set, absence from the set proves nothing, so Rule 2 may not read a
	 * head that is missing from it as a ROLLBACK.
	 */
	containedInUnknown?: boolean;
};

type ReleaseLike = { tag: string; version?: string; revision?: string; created?: string };

/**
 * A set of git shas that matches by PREFIX as git does: a release's revision
 * may be the full 40-char sha while a change names its 7-char short sha (or
 * the reverse). Exact membership first; then either side being a prefix of
 * the other (7 chars minimum, so a stray short string never matches).
 */
export class ShaSet extends Set<string> {
	override has(value: string): boolean {
		if (super.has(value)) return true;
		if (!value || value.length < 7) return false;
		const v = value.toLowerCase();
		for (const s of this) {
			if (s.length < 7) continue;
			const t = s.toLowerCase();
			if (t.startsWith(v) || v.startsWith(t)) return true;
		}
		return false;
	}
}

function buildContainedSet(meta: PrPipelineMeta): Set<string> {
	const set = new ShaSet();
	if (meta.mergeCommitSha) set.add(meta.mergeCommitSha);
	for (const sha of meta.containedIn) set.add(sha);
	return set;
}

type Containment = 'contained' | 'not-contained' | 'unverified';

/**
 * ⭐ THE ONE PLACE THE `containedInAll` FALLBACK IS WRITTEN. Only ever asked
 * of `availableReleases` entries (rule 3/4's boundary) — see the module doc.
 *
 * `containedInAll` is the BACKEND'S own name for "the since-list was
 * TRUNCATED at 300" (`main_github_pulls.go`'s `cutAt300`) — a confusing
 * name for a true bit, but that is its meaning: `false` means the list is a
 * COMPLETE, AUTHORITATIVE account of every commit since the merge, so a
 * revision absent from it is simply not built, full stop, whatever its
 * `created` timestamp says. `true` means the list was cut short, so a
 * revision outside it is not PROVEN absent — only then do we fall back to
 * comparing `release.created` against `mergedAt` per release, and even that
 * fallback refuses to call a release with no `created` timestamp
 * "contained": nil `created` is `unverified`, never `contained`.
 */
function containment(release: ReleaseLike, set: Set<string>, meta: PrPipelineMeta): Containment {
	if (release.revision && set.has(release.revision)) return 'contained';
	if (!meta.containedInAll) return 'not-contained';
	if (!release.created) return 'unverified';
	if (!meta.mergedAt) return 'not-contained';
	const createdMs = new Date(release.created).getTime();
	const mergedMs = new Date(meta.mergedAt).getTime();
	if (!Number.isFinite(createdMs) || !Number.isFinite(mergedMs)) return 'unverified';
	return createdMs < mergedMs ? 'not-contained' : 'contained';
}

function findContainingRelease(
	releases: readonly ReleaseLike[],
	set: Set<string>,
	meta: PrPipelineMeta
): { release: ReleaseLike; state: Containment } | null {
	let unverifiedHit: ReleaseLike | null = null;
	for (const r of releases) {
		const c = containment(r, set, meta);
		if (c === 'contained') return { release: r, state: c };
		if (c === 'unverified' && !unverifiedHit) unverifiedHit = r;
	}
	return unverifiedHit ? { release: unverifiedHit, state: 'unverified' } : null;
}

/** Tag → revision, for resolving `spec.wantedVersion` (a TAG, never a revision). */
function revisionForTag(rollout: Rollout, tag: string): string | null {
	for (const rel of availableReleases(rollout) ?? []) {
		if (rel.tag === tag) return rel.revision ?? null;
	}
	for (const h of rollout.status?.history ?? []) {
		if (h.version?.tag === tag) return h.version.revision ?? null;
	}
	return null;
}

/** `displayVersionForTag`'s own lookup, inlined so this module has no other
 *  dependency on `version-utils.ts` beyond the grouping/repo helpers. */
function displayVersionForTag(rollout: Rollout, tag: string): string {
	for (const rel of availableReleases(rollout) ?? []) {
		if (rel.tag === tag) return getDisplayVersion(rel);
	}
	for (const h of rollout.status?.history ?? []) {
		if (h.version?.tag === tag) return getDisplayVersion(h.version);
	}
	return tag.length > 12 ? tag.slice(0, 7) : tag;
}

/** Time left against a Go-duration deadline that started at `startIso`. May
 *  be negative (the deadline has already passed but the controller has not
 *  reconciled the terminal state yet). `null` when the duration is unset. */
function deadlineLeftMs(
	startIso: string | undefined,
	duration: string | undefined,
	now: Date
): number | null {
	if (!startIso || !duration) return null;
	const totalMs = parseGoDuration(duration);
	if (!totalMs) return null;
	const start = new Date(startIso).getTime();
	if (!Number.isFinite(start)) return null;
	return totalMs - (now.getTime() - start);
}

/**
 * This ONE rollout's own median bake span, with its OWN ≥2-samples guard —
 * `medianBakeSpan` (`lead-time.ts`) folds several rollouts together and
 * `median()` alone happily returns a one-sample "median", which is not a
 * typical anything. Scoped to `≤ versionHistoryLimit` entries because that
 * is all `status.history` ever holds.
 */
function cellUsuallyMs(rollout: Rollout): number | null {
	const spans: number[] = [];
	for (const h of rollout.status?.history ?? []) {
		if (!h.bakeStartTime || !h.bakeEndTime) continue;
		const a = new Date(h.bakeStartTime).getTime();
		const b = new Date(h.bakeEndTime).getTime();
		if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) continue;
		spans.push(b - a);
	}
	if (spans.length < 2) return null;
	return median(spans);
}

const NOTHING: Pick<
	PrCell,
	| 'since'
	| 'bakeLeftMs'
	| 'superseded'
	| 'supersededHeadStatus'
	| 'gateHint'
	| 'gateLabel'
	| 'gateSubject'
	| 'gateSubjectKind'
	| 'gatePending'
	| 'gateApprovalGuess'
	| 'gateContract'
	| 'gateRequiredVersion'
	| 'gateProvidedVersion'
	| 'providerHasNoBuild'
> = {
	since: null,
	bakeLeftMs: null,
	superseded: false,
	supersededHeadStatus: null,
	gateHint: null,
	gateLabel: null,
	gateSubject: null,
	gateSubjectKind: null,
	gatePending: false,
	gateApprovalGuess: false,
	gateContract: null,
	gateRequiredVersion: null,
	gateProvidedVersion: null,
	providerHasNoBuild: false
};

/**
 * Whether a `status.history` entry's `bakeStatus` means the build it
 * recorded actually served, rather than only attempting to. THE ONE truth
 * table — `buildCell`'s own RULE 1 cascade below calls this directly (both
 * `earlierLanded`'s own search and the combined "an earlier build already
 * landed, the head's own status doesn't" guard), rather than keeping a
 * second, hand-listed copy of the same five statuses that could silently
 * drift from this one (2026-10-12, QA: `earlierLanded` used to check only
 * `=== 'Succeeded'`, so an earlier `None`-status match didn't count as
 * landed even though a live HEAD with that exact status does). An
 * in-flight `Deploying`/`InProgress`/`BakeTimeRetrying`, or a build that
 * never served at all, `Failed`/`Cancelled`, is not landed; everything
 * else — `Succeeded`, or no bake status at all, `'None'` — is. Exported so
 * a caller OUTSIDE this module (`changes.ts`'s own `firstProdLeadMs`,
 * reading a `historyMatches` entry rather than the current head) asks the
 * same question without re-deriving this cascade as a THIRD copy.
 */
export function bakeStatusLanded(bakeStatus: string): boolean {
	return (
		bakeStatus !== 'Deploying' &&
		bakeStatus !== 'InProgress' &&
		bakeStatus !== 'BakeTimeRetrying' &&
		bakeStatus !== 'Failed' &&
		bakeStatus !== 'Cancelled'
	);
}

/** `firstProdLanding`'s own return shape — `at` the ISO instant the change
 *  is PROVEN to have first reached a PROD-family environment, `ms` the
 *  merge→landing span (always positive — see the function's own doc). */
export type FirstProdLanding = { at: string; ms: number };

/**
 * ⭐ (2026-10-12, squad-changes QA pass — item 2, "ONE FIRST-LANDING
 * SOURCE"). THE ONE PLACE "did this change first reach prod, and when" is
 * computed — `changes.ts`'s own `firstProdLeadMs` (the `/changes` index
 * and rail) and the PR detail page's own "first deployed" line (still
 * reading `PrCell.since` as of this writing — a KNOWN, SEPARATE
 * disagreement QA's own probe caught, `qa7-first.test.ts`'s "KPI-vs-PAGE"
 * mismatches) are two different questions about the SAME fact, and a
 * fixture or a future edit that only fixes one of them re-opens the gap.
 * Both must call THIS function once the page lane points its own line at
 * it (tracked separately — this module does not own that route).
 *
 * Walks every PROD-family cell's `historyMatches`, exactly as
 * `changes.ts`'s own `firstProdLeadMs` used to inline: a cell contributes
 * only when `firstLandingProven` is `true` (`PrCell`'s own doc — an older,
 * non-carrying retained entry PROVES this is the change's first arrival,
 * never merely the window's own memory limit), and then only the EARLIEST
 * `historyMatches` entry whose `bakeStatus` is landed (`bakeStatusLanded`
 * — `Succeeded`, or no bake status at all). The EARLIEST such instant
 * across every PROD cell, service, and rollout `vm.services` carries wins.
 * `null` when no cell can prove a landing, when `mergedAtIso` does not
 * parse, or when the computed span would be non-positive (the same
 * "not a lead time for this hop" guard `lead-time.ts`'s own `leadTime`
 * applies to a build seen downstream before up) — `ms` is NEVER returned
 * zero or negative.
 */
export function firstProdLanding(vm: PrPipelineVM, mergedAtIso: string): FirstProdLanding | null {
	const mergedMs = new Date(mergedAtIso).getTime();
	if (!Number.isFinite(mergedMs)) return null;
	// The EARLIEST landed carrying entry across EVERY prod cell decides —
	// proven or not. An unproven cell's oldest carrying entry is only a
	// lower bound on when the change got there (the window may have rolled
	// past an earlier arrival), so if it is earlier than every proven
	// landing, nothing here is provably "first": return null rather than a
	// later proven landing dressed up as the first one.
	let earliestProdMs: number | null = null;
	let earliestProven = false;
	for (const service of vm.services) {
		for (const cell of service.cells) {
			if (envFamilyWord(cell.envName) !== 'PROD') continue;
			const matches = cell.historyMatches ?? [];
			let landedOldest: (typeof matches)[number] | undefined;
			for (let i = matches.length - 1; i >= 0; i--) {
				if (bakeStatusLanded(matches[i].bakeStatus)) {
					landedOldest = matches[i];
					break;
				}
			}
			if (!landedOldest) continue;
			const ms = new Date(landedOldest.timestamp).getTime();
			if (!Number.isFinite(ms)) continue;
			const proven = !!cell.firstLandingProven;
			if (earliestProdMs == null || ms < earliestProdMs || (ms === earliestProdMs && proven)) {
				earliestProdMs = ms;
				earliestProven = proven;
			}
		}
	}
	if (!earliestProven) return null;
	if (earliestProdMs == null) return null;
	const delta = earliestProdMs - mergedMs;
	if (delta <= 0) return null;
	return { at: new Date(earliestProdMs).toISOString(), ms: delta };
}

function buildCell(
	rollout: Rollout,
	envName: string,
	cluster: string,
	theme: EnvironmentTheme | null,
	set: Set<string>,
	meta: PrPipelineMeta,
	gateCtx: GateContext,
	now: Date,
	containmentKnown: boolean,
	/** the rollout's selected HealthChecks, when the caller has them (clocks are read off the checks); without them the legacy `spec.bakeTime` clock answers */
	checks?: readonly HealthCheck[] | null
): PrCell {
	const status = rollout.status ?? {};
	const history = status.history ?? [];
	const head = history[0];
	const headRevision = head?.version?.revision ?? null;
	const ns = rollout.metadata?.namespace ?? '';
	const name = rollout.metadata?.name ?? '';
	const envRank = getEnvironmentRank(envName);
	const usuallyMs = cellUsuallyMs(rollout);

	// ⭐ ROUND 2, R2.3 — `historyMatches`, computed ONCE per cell (not per
	// branch below): every `status.history` entry this SAME `set` (rules
	// 1/2's own containment membership) says carries the change, newest
	// first (the array's own order), paired with `history-marks.ts`'s own
	// index-aligned `deployActs` so a match already knows whether it was a
	// rollback/forward/redeploy without a second pass over the array.
	const acts = deployActs(rollout);
	const historyMatches: PrHistoryMatch[] = history.reduce<PrHistoryMatch[]>((out, h, i) => {
		const rev = h.version?.revision;
		if (rev && set.has(rev)) {
			out.push({
				...(h.id != null ? { id: h.id } : {}),
				index: i,
				revision: rev,
				displayVersion: getDisplayVersion(h.version),
				timestamp: h.timestamp,
				bakeStatus: h.bakeStatus ?? 'None',
				triggeredBy: h.triggeredBy ?? null,
				act: acts[i] ?? null
			});
		}
		return out;
	}, []);

	// ⭐ (2026-10-11, squad-changes "Median merge→prod" fix, requirement A)
	// `firstLandingProven` — see `PrCell`'s own doc comment for the field.
	// Walk `history` from oldest to newest to find the oldest entry that
	// carries the change; it is provably the change's first arrival here
	// exactly when an older entry also exists (which, by construction,
	// cannot itself carry the change — see the field's doc comment).
	let oldestMatchIdx: number | null = null;
	for (let i = history.length - 1; i >= 0; i--) {
		const rev = history[i]?.version?.revision;
		if (rev && set.has(rev)) {
			oldestMatchIdx = i;
			break;
		}
	}
	const firstLandingProven = oldestMatchIdx != null && oldestMatchIdx < history.length - 1;

	const cell = (
		partial: Omit<
			PrCell,
			| 'cluster'
			| 'envName'
			| 'envRank'
			| 'usuallyMs'
			| 'namespace'
			| 'rolloutName'
			| 'theme'
			| 'containmentKnown'
			| 'historyMatches'
			| 'historyAtLimit'
			| 'versionHistoryLimit'
			| 'firstLandingProven'
		>
	): PrCell => ({
		cluster,
		envName,
		envRank,
		usuallyMs,
		namespace: ns,
		rolloutName: name,
		theme,
		containmentKnown,
		historyMatches,
		historyAtLimit: historyAtLimit(rollout),
		versionHistoryLimit: rollout.spec?.versionHistoryLimit ?? 10,
		firstLandingProven,
		...partial
	});

	// ⭐ RULING 1. A cell this ambiguous still gets returned honestly — never
	// a confident-but-unverifiable "promoting"/"waiting" — see the two call
	// sites below.
	const notBuiltUnverified = (): PrCell =>
		cell({
			...NOTHING,
			state: 'not-built',
			reason: 'not built (unverified)',
			releaseLabel: '',
			revision: null
		});

	// ── RULE 1: the currently-running build IS the PR's ────────────────────
	if (headRevision && set.has(headRevision)) {
		const bakeStatus = head?.bakeStatus ?? 'None';
		const releaseLabel = getDisplayVersion(head!.version);

		/**
		 * ⛔ AN IN-FLIGHT HEAD DOES NOT UNDO A LANDING THAT ALREADY HAPPENED.
		 * (2026-09-17, reported: *"it shows that all my PRs reached prod, but
		 * not dev"*.)
		 *
		 * The three in-flight branches below used to return
		 * `deploying`/`baking`/`retrying` on the sole evidence of `history[0]`,
		 * and EVERY "did it land" count in the product reads `state === 'live'`
		 * (`rolloutsLive`, `landingGrid`'s `landedCount`, the head band's
		 * `deployed to N of M rollouts`). So a place where this change had
		 * ALREADY gone live, and which is now rolling a LATER build that also
		 * carries it, was counted as not having the change at all.
		 *
		 * That reads as an inversion of the pipeline, because it lands on
		 * whichever environment deploys most — dev. Measured on the live fleet
		 * (change #8761, `caffeinelabs/app`): `caffeine-ai` in dev had
		 * `0.0.1-7784.e6b4c09` SUCCEEDED 7m earlier carrying the change and was
		 * mid-deploy of `0.0.1-7786.7499a4b`, which carries it too — printed
		 * `deploying`, excluded from `1 of 2 live` — while prod, settled on an
		 * OLDER build, printed `live`. Same change, and the environment that
		 * got it FIRST was the one the page said had not got it.
		 *
		 * `historyMatches` (computed above, newest-first, every entry this
		 * change is in) already holds the answer: index 0 is this in-flight
		 * head, so anything after it is an EARLIER deploy of the same change.
		 * If one of those succeeded, the change is live here right now — what
		 * is in flight is a newer build that also carries it, which is exactly
		 * the `superseded` fact prod's own cell already states.
		 *
		 * ⚠️ NARROW ON PURPOSE. A head deploying the FIRST build to carry the
		 * change has no earlier succeeded match, so it stays `deploying` — the
		 * change really is arriving only now, and that is the state a reader
		 * wants. Only a RE-deploy over an existing landing is re-read as live.
		 */
		const earlierLanded = historyMatches
			.slice(1)
			.find((m) => bakeStatusLanded(m.bakeStatus));
		/**
		 * ⛔ AND A HEAD THAT *FAILED* UNDOES IT LEAST OF ALL. (2026-09-18,
		 * reported from `/changes`: *"these PRs did not fail — I think it's
		 * because a descendant version just failed on ux"*. Six merged PRs,
		 * long live in prod, every one of them reading `failed in prd`, all
		 * `in this state for 17s` — the tell that one head build's failure was
		 * being reported as six separate PRs failing.)
		 *
		 * The guard above shipped covering only the three IN-FLIGHT statuses,
		 * which left `Failed` and `Cancelled` falling through to branches that
		 * describe the HEAD BUILD as though it described the CHANGE. It does
		 * not. When an earlier build carrying this change succeeded here, the
		 * change is in this environment, and a later build failing its bake
		 * cannot take it back out:
		 *
		 *   - the failed build carries the change too, so if it is still up,
		 *     the change is up;
		 *   - and if the rollout fell back, it fell back to a build that also
		 *     carries the change — that is what `earlierLanded` IS.
		 *
		 * Either way the change is present. What failed is a LATER build's
		 * health, which is a fact about that build, and one every other
		 * surface in the product already shows loudly (`/`, `/rollouts`, the
		 * rollout detail page). `/changes` answers "did MY change reach prod",
		 * and for these six the answer was yes the whole time.
		 *
		 * ⚠️ STILL NARROW. With no earlier succeeded match the change's FIRST
		 * arrival is the one that failed, `earlierLanded` is undefined, and the
		 * cell stays `failed` — which is exactly right, and is the case the
		 * reader must not lose.
		 */
		if (earlierLanded && !bakeStatusLanded(bakeStatus)) {
			return cell({
				...NOTHING,
				state: 'live',
				// The landing is the fact; whatever the later build is doing is
				// the qualifier, in the same voice as the `superseded` clause.
				reason: 'live · a newer build carrying it is not the one serving',
				// WHEN IT WENT LIVE, not when the current roll started — the
				// same distinction Rule 1's own `since before recorded history`
				// branch draws below.
				since: earlierLanded.timestamp,
				superseded: true,
				// ⭐ So the muted note can name what the later build DID.
				// Without this the cell would print "has since shipped" over a
				// build that failed, trading one false statement for another.
				supersededHeadStatus: bakeStatus,
				releaseLabel,
				revision: headRevision
			});
		}

		// ⭐ (2026-10-12, QA) ONE GATE, `bakeStatusLanded` — the five branches
		// below only ever run when it says `bakeStatus` is NOT landed; they
		// dispatch on WHICH not-landed status it is (each needs its own
		// reason/state), never redefine the set itself. The exhaustive-looking
		// list this used to be (duplicated again in the combined guard above)
		// is gone — see `bakeStatusLanded`'s own doc for why that drifted.
		if (!bakeStatusLanded(bakeStatus)) {
			// the checks' own bake for this attempt (else the legacy spec.bakeTime clock)
			const bake = releaseBake(rollout, checks, now);
			if (bakeStatus === 'Deploying') {
				return cell({
					...NOTHING,
					state: 'deploying',
					reason: 'deploying now',
					since: head?.timestamp ?? null,
					bakeLeftMs: hasChecks(checks) ? deployLeftMs(rollout, checks, now) : deadlineLeftMs(head?.timestamp, rollout.spec?.deployTimeout, now),
					releaseLabel,
					revision: headRevision
				});
			}
			if (bakeStatus === 'InProgress') {
				return cell({
					...NOTHING,
					state: 'baking',
					reason: bake?.checks.some((c) => c.phase === 'Waiting' && c.started) ? 'baking, waiting on a check' : bake && bake.totalMs > 0 ? 'baking' : 'baking, no timer',
					since: head?.bakeStartTime ?? head?.timestamp ?? null,
					bakeLeftMs: bake?.leftMs ?? null,
					releaseLabel,
					revision: headRevision
				});
			}
			if (bakeStatus === 'BakeTimeRetrying') {
				return cell({
					...NOTHING,
					state: 'retrying',
					reason: head?.bakeStatusMessage || 'retrying the bake',
					since: head?.bakeStartTime ?? head?.timestamp ?? null,
					bakeLeftMs: bake?.leftMs ?? null,
					releaseLabel,
					revision: headRevision
				});
			}
			if (bakeStatus === 'Failed') {
				return cell({
					...NOTHING,
					state: 'failed',
					reason: head?.bakeStatusMessage || 'the bake failed',
					since: historyEntrySince(head),
					releaseLabel,
					revision: headRevision
				});
			}
			// bakeStatus === 'Cancelled' — the only remaining case
			// `bakeStatusLanded` excludes.
			// ⛔ NEITHER LIVE NOR ROLLED BACK. The head still contains the PR —
			// the deploy that would have superseded it never finished baking.
			return cell({
				...NOTHING,
				state: 'cancelled',
				reason: head?.bakeStatusMessage || 'the bake was cancelled',
				since: head?.bakeEndTime ?? head?.timestamp ?? null,
				releaseLabel,
				revision: headRevision
			});
		}

		// `bakeStatusLanded(bakeStatus)` is true here, by construction —
		// Succeeded, or no bake status at all (`None`) — live.
		const oldestTs = history.length ? history[history.length - 1]?.timestamp : null;
		let since: string | null = head?.bakeEndTime ?? head?.timestamp ?? null;
		let reason = 'live';
		if (meta.mergedAt && oldestTs) {
			const mergedMs = new Date(meta.mergedAt).getTime();
			const oldestMs = new Date(oldestTs).getTime();
			// ⭐ THE PR PREDATES WHAT THIS ROLLOUT EVEN REMEMBERS. `since` would
			// otherwise be THIS head entry's own timestamp — which is a claim
			// about when THIS deploy happened, not about when the PR first
			// went live, and those can be very different events once the
			// retained history window has rolled past the one that matters.
			if (Number.isFinite(mergedMs) && Number.isFinite(oldestMs) && mergedMs < oldestMs) {
				since = null;
				reason = 'live (since before recorded history)';
			}
		}
		const superseded = meta.mergeCommitSha != null && headRevision !== meta.mergeCommitSha;
		return cell({
			...NOTHING,
			state: 'live',
			reason,
			since,
			superseded,
			releaseLabel,
			revision: headRevision
		});
	}

	// ── RULE 2: rolled back — an OLDER history entry has it, HEAD does not ──
	const rolledBackEntry = history.find((h, i) => {
		if (i === 0) return false;
		const rev = h.version?.revision;
		return !!rev && set.has(rev);
	});
	if (rolledBackEntry) {
		const releaseLabel = head?.version ? getDisplayVersion(head.version) : '';
		/**
		 * ⛔ A ROLLBACK IS INFERRED FROM AN ABSENCE, SO THE SET HAS TO BE
		 * EVIDENCE. (2026-09-18, reported: "some of the environments say
		 * they're rolled back even though they're on latest".)
		 *
		 * This rule reads "head's revision is not in `set`" as "the head does
		 * not carry the change". That is only sound when `set` is an
		 * authoritative account of what carries it. For caffeinelabs/app#8864
		 * it was not: the PR is STACKED — it merged
		 * `giorgio/agent-feedback-model-ai` into `giorgio/agent-feedback-model`
		 * — and `containedIn` is the walk of THAT branch, while every rollout
		 * deploys from `main`. So every build the fleet ran was missing from
		 * the set, the merge-commit build sat one entry down in history, and
		 * this rule fired on all of them.
		 *
		 * What it printed is self-refuting, which is how it was caught: "rolled
		 * back to 0.0.1-7833.f1143fe" on an environment that had moved FORWARD
		 * to 7833 from 7825. You cannot roll back to a higher build.
		 *
		 * ⚠️ The change DID land here — that is exactly what `rolledBackEntry`
		 * proves, and it is the one thing the set can still be trusted for: a
		 * POSITIVE membership never needed the list to be complete. So when
		 * containment is unknown this reports the landing it can prove, marked
		 * superseded, rather than a rollback it cannot.
		 */
		/**
		 * ⛔ GUARDED ON `containmentKnown`, NOT ON `meta.containedInUnknown`.
		 * (2026-09-18, second pass — the first shipped INERT.)
		 *
		 * The first attempt read `meta.containedInUnknown` directly. That field
		 * is real and the backend sets it, but the page never copied it into
		 * the `PrPipelineMeta` it builds — so it was `undefined` here, the
		 * branch never ran, and app#8864 went on printing rollbacks on a
		 * release that was supposed to have fixed them. The unit tests passed
		 * because they construct `meta()` directly with the flag set, which is
		 * exactly the wiring this bug lived in.
		 *
		 * `containmentKnown` is the right guard anyway, and it was threaded
		 * into this function all along: `containmentKnownFor` already resolves
		 * to `!containedInUnknown`, so the stacked-PR case reaches here through
		 * a path the page actually populates. It is also BROADER in the correct
		 * direction — a bare-sha stub (`containedIn: []`, `containedInAll:
		 * false`) is equally unable to prove the head lost the change, and this
		 * rule would have called that a rollback too.
		 */
		if (!containmentKnown) {
			if (rolledBackEntry.bakeStatus === 'Succeeded') {
				return cell({
					...NOTHING,
					state: 'live',
					reason: 'live · a later build is serving, and whether it carries this change could not be verified',
					since: rolledBackEntry.timestamp ?? null,
					superseded: true,
					releaseLabel,
					revision: headRevision
				});
			}
			// It never landed cleanly here either, so there is no rollback AND
			// no landing to report — fall through to the release rules below,
			// which answer from `availableReleases` without claiming a state
			// this data cannot support.
		} else {
			return cell({
				...NOTHING,
				state: 'rolled-back',
				reason: head?.message?.trim() || `rolled back to ${releaseLabel}`,
				since: head?.timestamp ?? null,
				releaseLabel,
				revision: headRevision
			});
		}
	}

	// ── RULE 3/4: search `availableReleases` for a build carrying the PR ────
	const found = findContainingRelease(availableReleases(rollout) ?? [], set, meta);

	if (found && found.state === 'contained') {
		const candidate = found.release;
		const candidateKey = candidate.tag ?? candidate.version ?? candidate.revision ?? '';
		const releaseLabel = getDisplayVersion(candidate);

		// PINNED — outranks every gate, same as `blockingStory`'s own rule.
		const wanted = rollout.spec?.wantedVersion;
		if (wanted) {
			const wantedRevision = revisionForTag(rollout, wanted);
			if (!wantedRevision || !set.has(wantedRevision)) {
				return cell({
					...NOTHING,
					state: 'pinned',
					reason: `pinned to ${displayVersionForTag(rollout, wanted)}`,
					releaseLabel,
					revision: candidate.revision ?? null
				});
			}
		}

		// The requires-metadata this candidate would be gated on could not be
		// read at all — say so, rather than a false "nothing is blocking it".
		// ⭐ ITEM 9 (2026-09-10 fix pass): this is a failure to VERIFY this
		// release's own upstream contracts, not a rule actively refusing it
		// — `waiting-upstream`, never `gated`.
		if (releaseMetadataUnresolved(candidate)) {
			return cell({
				...NOTHING,
				state: 'waiting-upstream',
				reason: 'manifest unreadable',
				releaseLabel,
				revision: candidate.revision ?? null
			});
		}

		const gates = status.gates ?? [];
		const blocking = gates.filter((g) => !gateAllows(g, candidateKey));
		if (blocking.length > 0) {
			const classified = blocking.map((g) => classifyGate(g, ns, gateCtx));
			// ⭐ COORDINATOR FIX (fourth operator walk, item A, 2026-09-10). A
			// bare PROMOTION-ORDER gate (`clears === 'upstream'`, `subjectKind
			// === 'environment'` — "this environment's own turn hasn't come up
			// yet") is the WEAKEST reason a candidate can be blocked: it clears
			// on its own the moment the upstream environment deploys, and
			// nothing else is refusing the build. The OLD code picked ANY gate
			// with `clears === 'upstream'` first, so a promotion gate and, say,
			// a manual-approval gate with an empty allow-list sitting in the
			// SAME `blocking` list both matched `clears === 'upstream'`-or-not
			// inconsistently — actually only the promotion gate matched at all,
			// which meant the approval gate (the REAL, durable blocker) was
			// silently discarded the instant a promotion gate also happened to
			// be present. A live fleet's prod row had exactly this shape: a
			// promotion gate ("wait for staging") beside `hello-world-manual-
			// approval` (`allowedVersions: []`), and the row printed "queued …
			// usually 1 min once it starts" over a build that was never going
			// to move on a promotion tick.
			//
			// `dependencyGate` below folds in the owner-based `RolloutDependency`
			// fallback too (`clears === 'upstream'` with no `subjectKind` set,
			// see `blocking-story.ts`'s owner branch) — anything upstream that
			// is NOT a bare environment-subject promotion wait is still ranked
			// above every non-upstream gate, unchanged from before this fix.
			const promotionGate = classified.find(
				(c) => c.clears === 'upstream' && c.subjectKind === 'environment'
			);
			const dependencyGate = classified.find((c) => c.clears === 'upstream' && c !== promotionGate);
			const otherGate = classified.find((c) => c !== promotionGate && c !== dependencyGate);
			// `upstream` keeps its OLD meaning (a `waiting-upstream`-shaped
			// dependency) for the two fields ONLY a dependency gate populates
			// (`gateContract`/`gateRequiredVersion`, FIX PASS ITEM 5). `anyUpstream`
			// covers BOTH upstream shapes (dependency OR bare promotion order) for
			// `gateSubject`/`gateSubjectKind`/`gateLabel` — unchanged from before
			// this fix for a promotion-only cell (still `queued`, still names its
			// upstream environment as `gateSubject`).
			const upstream = dependencyGate;
			const anyUpstream = dependencyGate ?? promotionGate;
			// Precedence: a dependency wins outright (unchanged); anything ELSE
			// actively refusing the candidate (approval, a closed schedule, an
			// unresolved check) outranks a bare promotion-order wait; `queued`
			// is reported only when the promotion gate is the ONE gate in
			// `blocking` — "queued only when the only thing between the
			// candidate and the environment is the promotion order."
			const pick = dependencyGate ?? otherGate ?? promotionGate ?? classified[0];
			// ⭐ ITEM 3 (2026-09-10 fix pass) — THE `schedule-gate-fk44d` BUG.
			// This module never supplies `rolloutGates` to `buildGateContext`
			// (only the single-rollout endpoint serves them, fetched lazily
			// per row on "why"), so `classifyGate`'s `approval`/`unknown`
			// fallback here has NO owner evidence — it is a guess this VM
			// cannot back up. Live example: a closed schedule gate named
			// `schedule-gate-fk44d` has no promotion/dependency join, no
			// owner evidence, so it fell to `approval` and printed its own
			// raw Kubernetes id as the "rule name". `promotion`/`dependency`
			// ARE real evidence (matched directly off Environment/
			// RolloutDependency, which this module DOES supply) and stay
			// trustworthy; `pending` (the schedule/check branch's own
			// honesty flag, set because `/schedules` was never asked here)
			// is the other case `classifyGate` already tells us not to
			// trust. Both get identical treatment: no label, no printed id.
			const unresolvedKind = !upstream && (pick.kind === 'approval' || pick.kind === 'unknown');
			const pending = !!pick.pending || unresolvedKind;
			// ⭐ RULING 1 (2026-09-10 fix pass, "SUPERSEDED IS LIVE"). A
			// `waiting-upstream` claim names a SPECIFIC upstream blocking a
			// SPECIFIC candidate — this VM cannot stand behind that when it
			// does not actually know whether the head has already moved past
			// this exact-match candidate via ancestry it cannot see. `gated`
			// is untouched: it names no upstream, only "some rule currently
			// disallows this build", which stays true regardless.
			if (!otherGate && (dependencyGate || promotionGate) && !containmentKnown) {
				return notBuiltUnverified();
			}
			// ⭐ FIX PASS ITEM 4 / ITEM A (2026-09-10 coordinator fix). `queued`
			// is reported ONLY when a bare promotion-order wait is the one and
			// only thing in `blocking` (`otherGate` and `dependencyGate` both
			// absent) — the normal "waiting for dev to deploy it first" case,
			// nobody refusing anything. Any other gate present, of any kind,
			// reads `gated` first; a `'service'`-subject dependency still
			// outranks everything, amber `waiting-upstream`. See `PrState`'s own
			// doc comment for why `queued`/`waiting-upstream` were split.
			const upstreamState: PrState = dependencyGate
				? 'waiting-upstream'
				: otherGate
					? 'gated'
					: 'queued';
			return cell({
				...NOTHING,
				state: upstreamState,
				reason: pending ? '' : pick.short,
				releaseLabel,
				revision: candidate.revision ?? null,
				gateHint: { cluster, namespace: ns, rolloutName: name, gateName: pick.id },
				gateLabel: anyUpstream || pending ? null : pick.label,
				gateSubject: anyUpstream ? (pick.subject ?? null) : null,
				gateSubjectKind: anyUpstream ? (pick.subjectKind ?? null) : null,
				gatePending: pending,
				gateApprovalGuess: pending && pick.kind === 'approval',
				// ⭐ FIX PASS ITEM 5. Only a `'service'`-subject dependency gate
				// (`waiting-upstream`) ever carries these — `classifyGate`'s
				// promotion branch never sets `contract`/`need` (its own
				// `NOTHING_TO_DRAW` spread leaves them `null`), so this is a
				// no-op for `queued`/`gated` even without the extra check.
				gateContract: upstream ? (pick.contract ?? null) : null,
				gateRequiredVersion: upstream ? (pick.need ?? null) : null,
				// ⭐ FIX PASS ITEM 7 — see `gateProvidedVersion`'s own doc comment.
				gateProvidedVersion: upstream ? (pick.have ?? null) : null
			});
		}

		// ⭐ ITEM 6 (2026-09-10 fix pass). Nothing is blocking this candidate
		// — every current gate allows it — and the rollout controller
		// simply has not reconciled the promotion yet. This is NOT a held
		// state (no rule is refusing it), so it is its own state, never
		// `gated`: "ready, not promoted yet" printed beside the HELD chip
		// was a contradiction (`lib/CLAUDE.md`'s finding). No HELD chip on
		// `promoting` (`PipelineRow.svelte`'s `HELD_STATES` excludes it).
		// ⭐ RULING 1: "promoting shortly" is the loudest unverifiable claim of
		// all — it says nothing at all is in the way — so it is the first one
		// refused when containment is unknown.
		if (!containmentKnown) {
			return notBuiltUnverified();
		}
		return cell({
			...NOTHING,
			state: 'promoting',
			reason: 'waiting for the next reconcile',
			releaseLabel,
			revision: candidate.revision ?? null
		});
	}

	// ── RULE 4: not built here at all ───────────────────────────────────────
	return cell({
		...NOTHING,
		state: 'not-built',
		reason: found?.state === 'unverified' ? 'not built (unverified)' : 'not built here yet',
		releaseLabel: '',
		revision: null
	});
}

/**
 * ⭐ ROUND 3 (2026-09-10 ruling A, "NO RELEASE MEANS NOT AFFECTED"; REFINED
 * the same day after the third operator walk). A service is AFFECTED by a
 * change only when CI actually built THAT service from the change's OWN
 * commit — an EXACT match against `meta.mergeCommitSha`, anywhere in
 * `history` or `availableReleases`. This is the per-service ELIGIBILITY test
 * `buildPrPipeline` runs BEFORE building cells — a service with no such
 * release anywhere does not exist for this change at all (dropped into
 * `unaffectedServices`), even when a LATER release of it happens to be a
 * descendant that contains this commit.
 *
 * ⚠️ DELIBERATELY NOT `set`/`containedIn` (descendant containment) — that is
 * `buildCell`'s own job, for an ALREADY-AFFECTED service, to decide whether
 * an environment's head or a candidate carries the change (live via a
 * newer build, held by a newer build, …). Using descendant containment HERE
 * too was the bug the third walk found: `hello-frontend-app`'s one held
 * release is a descendant of nearly every older merged commit on its repo,
 * so every one of those OLDER changes read "held in dev on hello-api-app" —
 * a hold that has nothing to do with that specific change. "Assume CI
 * didn't release it for a reason" applies exactly as much to a coincidental
 * ancestor match as to no match at all: only the commit's OWN build counts.
 */
function hasBuildEvidence(rollout: Rollout, meta: PrPipelineMeta): boolean {
	if (!meta.mergeCommitSha) return false;
	const status = rollout.status ?? {};
	const history = status.history ?? [];
	const sha = new ShaSet([meta.mergeCommitSha]);
	if (history.some((h) => !!h.version?.revision && sha.has(h.version.revision))) return true;
	for (const r of availableReleases(rollout) ?? []) {
		if (r.revision && sha.has(r.revision)) return true;
	}
	return false;
}

/**
 * ⭐ ROUND 3 (2026-09-10 ruling A). For a service `buildPrPipeline` has
 * already decided IS included (`hasBuildEvidence` said yes, somewhere), rule
 * 4's genuine "nothing at all carries the change in THIS env" catch-all
 * (`reason === 'not built here yet'`) must not surface the retired
 * `not-built` reading — the SERVICE has a release, this one environment's
 * rollout just has not been offered a candidate yet. Recast `queued`, the
 * same neutral "not this cell's turn" state a normal promotion-order wait
 * already uses, with a reason naming the actual fact.
 *
 * ⚠️ Deliberately NARROW — matches the literal rule-4 string only. A cell
 * reading `'not built (unverified)'` is `notBuiltUnverified()` (ruling 1's
 * own honesty guard for a candidate this VM cannot yet PROVE carries the
 * change) and is left exactly as `not-built`: recasting an unverifiable
 * claim as `queued` would assert MORE than this VM actually knows, the
 * opposite of what ruling 1 exists to prevent. `pr-cell-copy.ts`'s
 * `cellStateSentence` speaks that one surviving case as "release status
 * unknown", never "not built".
 */
function remapForIncludedService(cell: PrCell): PrCell {
	if (cell.state !== 'not-built' || cell.reason !== 'not built here yet') return cell;
	return { ...cell, state: 'queued', reason: `not offered to ${cell.envName} yet` };
}

function isProdEnv(envName: string): boolean {
	return getEnvironmentRank(envName) >= 7;
}

function leadDeploysFor(rollout: Rollout): LeadDeploy[] {
	const out: LeadDeploy[] = [];
	for (const h of rollout.status?.history ?? []) {
		const v = h.version ? getDisplayVersion(h.version) : '';
		if (!v || !h.timestamp) continue;
		const ms = new Date(h.timestamp).getTime();
		if (Number.isFinite(ms)) {
			out.push({
				version: v,
				ms,
				inFlight: h.bakeStatus === 'InProgress' || h.bakeStatus === 'Deploying'
			});
		}
	}
	return out;
}

/** Same predicate `/apps` uses (`apps/+page.svelte:832`), applied per app. */
function buildLeadEnvs(cells: AppCell[]): LeadEnv[] {
	const byEnv = new Map<string, AppCell[]>();
	for (const c of cells) {
		const list = byEnv.get(c.envName) ?? [];
		list.push(c);
		byEnv.set(c.envName, list);
	}
	const envs: LeadEnv[] = [];
	for (const [envName, group] of byEnv) {
		envs.push({
			label: envName,
			order: getEnvironmentRank(envName),
			prod: isProdEnv(envName),
			deploys: group.flatMap((c) => leadDeploysFor(c.rollout))
		});
	}
	return envs;
}

const STATE_VERB: Record<PrState, string> = {
	'not-built': 'not built',
	gated: 'held',
	pinned: 'pinned',
	'waiting-upstream': 'waiting',
	queued: 'queued',
	promoting: 'promoting',
	deploying: 'deploying',
	baking: 'baking',
	retrying: 'retrying',
	failed: 'failed',
	cancelled: 'cancelled',
	'rolled-back': 'rolled back',
	live: 'live'
};

function furthestSentence(cells: PrCell[]): string {
	if (cells.length === 0) return 'no environments';
	return [...cells]
		.sort((a, b) => a.envRank - b.envRank || a.cluster.localeCompare(b.cluster))
		.map((c) => `${STATE_VERB[c.state]} in ${c.envName}`)
		.join(' · ');
}

/** Same set `PipelineRow.svelte`'s `HELD_STATES` draws the HELD chip for. */
const HELD_LIKE_STATES = new Set<PrState>(['gated', 'waiting-upstream', 'pinned']);
const ACTIVE_STATES = new Set<PrState>(['deploying', 'baking', 'retrying']);

/**
 * ⭐ ITEM 11 (2026-09-10 fix pass), ⭐ RULING 7 (CHANGES-2026-09-10 fix pass,
 * "Mobile header rollup"). `furthestSentence`'s own vocabulary as a clause
 * LIST has no upper bound on length — one clause per environment, and a
 * five-environment service (`hello-world-manifests`, three mismatched-tier
 * envs) measured 535px in a 341px card at 390, clipping mid-word under
 * `whitespace-nowrap`. This is the FOLDED form `Card`'s `verdictCompact`
 * shows instead below 560px, in the same precedence the page's own verdict
 * already uses (live > held > not-built > active), never a second clause
 * list. The held reading names the FAMILY WORDS of the held environments
 * (`held in dev · stg`), never a bare count — a count answers "how many"
 * when the reader's question is "where", the same defect §2a's marks exist
 * to fix.
 */
function compactFurthestSentence(cells: PrCell[]): string {
	const total = cells.length;
	if (total === 0) return 'no environments';
	const live = cells.filter((c) => c.state === 'live').length;
	if (live > 0) return `${live} of ${total} live`;
	const held = cells.filter((c) => HELD_LIKE_STATES.has(c.state));
	if (held.length > 0) {
		const families = [...new Set(held.map((c) => envFamilyWord(c.envName).toLowerCase()))];
		return `held in ${families.join(' · ')}`;
	}
	const notBuilt = cells.filter((c) => c.state === 'not-built').length;
	// ⭐ COORDINATOR FIX (fourth operator walk, item 4, 2026-09-10). "not
	// built yet" is retired copy (⭐ ROUND 3 ruling A, "no release means not
	// affected") — this exact shape (every cell for a service is
	// `not-built`) is unreachable through the real pipeline today (such a
	// service is dropped as unaffected before it ever reaches a `PrService`,
	// see `hasBuildEvidence`), but a hand-built fixture can still call this
	// function directly, and it must not regress to the banned word if one
	// does. "no release" matches `standingWordsCompact`'s own word for the
	// identical fact (`changes.ts`).
	if (notBuilt === total) return 'no release';
	const active = cells.filter((c) => ACTIVE_STATES.has(c.state)).length;
	if (active > 0) return `${active} of ${total} active`;
	return `${total} in progress`;
}

/** The word `buildChangeVerdict` prints for a frontier cell's state — NOT
 *  `STATE_VERB` (which spells `waiting-upstream` as "waiting"): ruling 3's
 *  own examples spell a dependency wait "held in dev on hello-api-app",
 *  same word as a gate hold, because both are "something else has to move
 *  first" from the reader's point of view. */
const FRONTIER_VERB: Record<PrState, string> = {
	'not-built': 'not built',
	gated: 'held',
	pinned: 'pinned',
	'waiting-upstream': 'held',
	// ⭐ FIX PASS ITEM 4/5. `queued` is the NORMAL promotion-order wait — it
	// gets its own neutral word, never `held` (amber's one reserved
	// meaning, per `PrState`'s own doc comment).
	queued: 'queued',
	promoting: 'promoting',
	deploying: 'deploying',
	baking: 'baking',
	retrying: 'retrying',
	failed: 'failed',
	cancelled: 'cancelled',
	'rolled-back': 'rolled back',
	live: 'live'
};

function frontierTone(state: PrState): ChangeVerdictTone {
	switch (state) {
		case 'failed':
			return 'failed';
		case 'gated':
		case 'pinned':
		case 'waiting-upstream':
			return 'held';
		default:
			return 'active';
	}
}

/** The subject clause, when the frontier state names one — a `gated` cell
 *  names the RULE (`by <gateLabel>`) only once this VM can back the label up
 *  (`gateLabel` non-null, i.e. not `gatePending`); a `waiting-upstream` cell
 *  names the upstream SERVICE (`on <gateSubject>`) — the only subject kind
 *  it can carry now that `queued` (item 4) owns the environment-subject
 *  case, naming the environment it is waiting on in its own words ("waiting
 *  for dev to deploy it first", not "on dev" — the ordering phrase reads
 *  right on a normal wait where "on" would suggest an active block). Every
 *  other state — `pinned`, `deploying`, `baking`, `failed`… — carries no
 *  subject in the verdict, even though some (`pinned`) have a target of
 *  their own; the design doc's own examples show none. */
function frontierSubject(cell: PrCell): string | null {
	if (cell.state === 'gated') return cell.gateLabel ? `by ${cell.gateLabel}` : null;
	if (cell.state === 'waiting-upstream') return `on ${cell.gateSubject ?? 'its upstream'}`;
	if (cell.state === 'queued')
		return `waiting for ${cell.gateSubject ?? 'an earlier environment'} first`;
	return null;
}

/**
 * ⭐ ROUND 3, ITEM 4 (2026-09-10 fix pass) — "NEVER CAPITALISE AN IDENTIFIER
 * AT A SENTENCE START." A frontier verdict headed by a service name
 * (`buildChangeVerdict`'s own `base`, "hello-api-app held in dev on
 * hello-frontend-app") used to run through this unconditionally, so the
 * page's own heading printed "Hello-api-app held in dev …" — an app name is
 * not an English word and capitalising its first letter reads as a typo,
 * not a sentence case. Every name on this cluster is hyphenated
 * (`hello-api-app`); the genuine English phrases this function also
 * capitalises ("live everywhere", "no release for this commit", "not built
 * here") never are. `restructure`, not `capitalize`: a hyphenated leading
 * token is left exactly as `buildChangeVerdict` built it.
 */
function capitalize(word: string): string {
	if (!word) return word;
	const firstToken = word.split(' ')[0];
	if (firstToken.includes('-')) return word;
	return `${word[0].toUpperCase()}${word.slice(1)}`;
}

/**
 * ⭐ RULING 3 (CHANGES-2026-09-10 fix pass, "ONE VERDICT, THE FRONTIER").
 * THE ONE VERDICT FUNCTION — the change page, the index row and the Home
 * card all read this (`changes.ts`'s own `changeVerdict` is a thin wrapper,
 * never its own computation). Supersedes the old "worst-progressed cell"
 * rule: the verdict now names the FRONTIER — the EARLIEST env-rank cell
 * (lowest rank, among cells whose service actually has a build) that is not
 * live — because a later-ranked cell is usually just waiting on the earlier
 * one anyway, and "held in dev" is more actionable than "held in prod" when
 * dev is where the actual block is.
 *
 * A service with NO build at all takes no part in this (`withBuild` filters
 * `not-built` out first, exactly as the superseded `buildVerdict` did) —
 * see `pr-pipeline.test.ts`'s "live everywhere among services WITH a build"
 * regression.
 *
 * ⭐ FIX PASS ITEM 5 (2026-09-10) — "SUBJECT FIRST". The word now names the
 * BLOCKED SERVICE ahead of the state — `<service> held in <env> on
 * <blocker>` / `<service> pinned in staging` — never a bare "held in dev on
 * hello-api-app" with no subject at all. Live bug this closes: Home's own
 * card read "held in dev on hello-api-app" for PR #4 with no indication
 * WHICH service was held (`hello-frontend-app`) — the one piece of
 * information a reader scanning several rows actually needs first. `live
 * everywhere` keeps no subject: it is a claim about the WHOLE fleet, and no
 * one service is "the" subject of it.
 */
export function buildChangeVerdict(services: PrService[]): {
	word: string;
	tone: ChangeVerdictTone;
} {
	const allCells = services.flatMap((s) => s.cells.map((cell) => ({ cell, appName: s.appName })));
	const withBuild = allCells.filter((x) => x.cell.state !== 'not-built');
	// ⭐ NO SUBJECT HERE, DELIBERATELY. Unlike a frontier CANDIDATE below
	// (one specific cell blocking one specific service), "nothing has built
	// this change anywhere yet" is a fact about the CHANGE, not about any
	// one of its services in particular — every service is equally
	// not-built, so naming one would imply it is somehow the one to watch.
	//
	// ⭐ ROUND 3 (2026-09-10 ruling A). "not built yet" is retired copy —
	// `buildPrPipeline`'s own eligibility filter means this branch is
	// unreachable through the real pipeline (an included service never has
	// an all-`not-built` cell set, bar the rare all-unverified shape); kept
	// here, worded the same as `noRelease`'s own verdict, for a caller that
	// hands this function a hand-built `PrService[]` directly.
	if (withBuild.length === 0) return { word: 'no release for this commit yet', tone: 'not-built' };
	if (withBuild.every((x) => x.cell.state === 'live'))
		return { word: 'live everywhere', tone: 'live' };

	// ⭐ ROUND 2 ("worst-wins", coordinator ruling) — severity first
	// (`worstChangeCell`/`changeStateRankFor`, `rollout-cards.ts`), env rank
	// only as the tiebreak within one severity tier. Supersedes the old
	// "earliest env-rank cell" rule, which let a failure in prod read
	// "Deploying" because a dev cell merely checking had the lower rank.
	const candidates = withBuild.filter((x) => x.cell.state !== 'live');
	const frontier = worstChangeCell(candidates)!;
	const subject = frontierSubject(frontier.cell);
	const base = subject
		? `${frontier.appName} ${FRONTIER_VERB[frontier.cell.state]} in ${frontier.cell.envName} ${subject}`
		: `${frontier.appName} ${FRONTIER_VERB[frontier.cell.state]} in ${frontier.cell.envName}`;
	// ⭐ FIX PASS ITEM 5 — "THE HONEST WHEN". A dependency that has not built
	// this change AT ALL cannot resolve on its own no matter how long the
	// reader waits — `providerHasNoBuild` (`joinDependencyReasons`, ruling
	// 4) is the one place that fact is known. Naming the exact contract and
	// range is what makes this actionable rather than another "waiting"
	// sentence the reader has already seen twice.
	const needsClause =
		frontier.cell.providerHasNoBuild &&
		frontier.cell.gateContract &&
		frontier.cell.gateRequiredVersion
			? ` · will not move on its own — needs ${frontier.cell.gateSubject} ${frontier.cell.gateContract} ${frontier.cell.gateRequiredVersion}`
			: '';
	return { word: `${base}${needsClause}`, tone: frontierTone(frontier.cell.state) };
}

/**
 * ⭐ RULING 4 (CHANGES-2026-09-10 fix pass, "JOIN THE REASON"). A second pass
 * over already-built services: a `waiting-upstream` cell whose dependency
 * `subjectKind === 'service'` may be waiting on a service that is ITSELF one
 * of this same change's own services — in which case this VM can see
 * something the generic gate clause alone cannot: does the provider have a
 * build of THIS change anywhere, and has it reached the SAME env/cluster the
 * waiting cell is in? Runs after every service is built because it is the
 * only point every service's cells are all in hand at once. Mutates no cell
 * in place — returns fresh cell/service objects so nothing else that
 * captured a reference is surprised.
 *
 * ⭐ ROUND 3B (2026-09-10, coordinator correction) — RETIRED: "its build of
 * this change does not exist yet". Under ruling A ("no release means not
 * affected"), a provider with no release evidence for this exact commit is
 * not "missing a build of this change" — it needs a NEW, ordinary release of
 * its own contract, exactly like any other unsatisfied dependency. The
 * generic gate clause `buildCell` already computed (`pick.short`,
 * `blocking-story.ts`'s own dependency branch — "Waiting for hello-api-app
 * to ship api ^1.68.0 — it is on 1.67.0", naming the provider, the contract,
 * the required range and what it currently serves) is the true, actionable
 * sentence and is left untouched in both branches below. Only
 * `providerHasNoBuild` is still set — `buildChangeVerdict`'s own "will not
 * move on its own" tail is the one place that fact belongs, not a second,
 * invented reason on the cell.
 */
function joinDependencyReasons(
	services: readonly PrService[],
	unaffected: ReadonlySet<string>
): PrService[] {
	const byName = new Map(services.map((s) => [s.appName, s]));
	return services.map((svc) => ({
		...svc,
		cells: svc.cells.map((cell) => {
			if (
				cell.state !== 'waiting-upstream' ||
				cell.gateSubjectKind !== 'service' ||
				!cell.gateSubject
			) {
				return cell;
			}
			// ⭐ ROUND 3 (2026-09-10 ruling A). A provider dropped entirely for
			// having no release evidence at all (`buildPrPipeline`'s own
			// `unaffectedServices`) still needs `providerHasNoBuild` set — the
			// cell's own `reason` (the generic dependency clause) stays as-is.
			if (unaffected.has(cell.gateSubject)) {
				return { ...cell, providerHasNoBuild: true };
			}
			const provider = byName.get(cell.gateSubject);
			if (!provider) return cell;
			const providerHasAnyBuild = provider.cells.some((c) => c.state !== 'not-built');
			if (!providerHasAnyBuild) {
				// ⭐ FIX PASS ITEM 5. `providerHasNoBuild` is the honest "will not
				// move on its own" signal `buildChangeVerdict` reads to add its
				// own tail — this cell cannot resolve no matter how long the
				// reader waits, because the release it needs does not exist yet.
				return { ...cell, providerHasNoBuild: true };
			}
			const atSameSpot = provider.cells.find(
				(c) => c.envName === cell.envName && c.cluster === cell.cluster
			);
			if (!atSameSpot || atSameSpot.state !== 'live') {
				return { ...cell, reason: `waiting on ${cell.gateSubject} to reach ${cell.envName}` };
			}
			return cell;
		})
	}));
}

/**
 * ⭐ ROUND 3, ITEM 4 (2026-09-10 fix pass) — "THE CONSTRAINT FORM, EVERYWHERE
 * THE RANGE IS KNOWN." `blocking-story.ts`'s dependency branch only states
 * the required range (`ship api ^1.68.0`, `wantClause`) when THAT gate's OWN
 * `RolloutDependency.status.blockedReleases` resolves to exactly one range —
 * a per-environment fact, populated by the controller only once it has
 * actually evaluated a held candidate there. Measured live on `pull/4`:
 * DEV's own gate had a candidate to evaluate and resolved `^1.68.0`; STAGING
 * and PROD's did not (nothing has reached them to hold), so their own join
 * came back empty and printed the vaguer "ship a newer api" fallback —
 * three rows of the SAME dependency, on the SAME contract, one spelling
 * that names the range and two that don't. This VM already knows, from
 * every OTHER cell of the SAME service waiting on the SAME provider, that
 * the range is `^1.68.0` — it is one contract regardless of which
 * environment's own gate object happened to have a candidate to check it
 * against. Backfills only the STRING FRAGMENT the vaguer form differs by
 * ("a newer api" → "api ^1.68.0"), leaving each row's own "— it is on X"
 * aside (a fact about THAT environment's currently-served version, which
 * genuinely can differ row to row) untouched.
 */
function backfillRequiredVersion(services: readonly PrService[]): PrService[] {
	const known = new Map<string, { contract: string; need: string }>();
	for (const svc of services) {
		for (const cell of svc.cells) {
			if (
				cell.state === 'waiting-upstream' &&
				cell.gateSubjectKind === 'service' &&
				cell.gateSubject &&
				cell.gateContract &&
				cell.gateRequiredVersion &&
				!known.has(cell.gateSubject)
			) {
				known.set(cell.gateSubject, {
					contract: cell.gateContract,
					need: cell.gateRequiredVersion
				});
			}
		}
	}
	if (known.size === 0) return [...services];
	return services.map((svc) => ({
		...svc,
		cells: svc.cells.map((cell) => {
			if (
				cell.state !== 'waiting-upstream' ||
				cell.gateSubjectKind !== 'service' ||
				!cell.gateSubject ||
				cell.gateRequiredVersion
			) {
				return cell;
			}
			const k = known.get(cell.gateSubject);
			if (!k) return cell;
			const vague = `a newer ${k.contract}`;
			const constrained = `${k.contract} ${k.need}`;
			return {
				...cell,
				reason: cell.reason.includes(vague) ? cell.reason.replace(vague, constrained) : cell.reason,
				gateContract: k.contract,
				gateRequiredVersion: k.need
			};
		})
	}));
}

/** RULING 2's `builtElsewhere` — a second cross-service pass for the same
 *  reason `joinDependencyReasons` is one: needs every service's cells in
 *  hand, which only exists once the whole array is built. */
function withBuiltElsewhere(services: readonly PrService[]): PrService[] {
	return services.map((svc, i) => ({
		...svc,
		builtElsewhere: services.some(
			(other, j) => j !== i && other.cells.some((c) => c.state !== 'not-built')
		)
	}));
}

/**
 * THE ONE ENTRY POINT. Everything above is private machinery this function
 * assembles per app whose `status.source` names the PR's own repository.
 */
/** `holdCausePhrase` without its subject: "prod is waiting on an approval" →
 *  "waiting on an approval". Exported for its test. */
export function holdCausePredicate(story: Parameters<typeof holdCausePhrase>[0], place: string): string | null {
	const phrase = holdCausePhrase(story, { place });
	if (!phrase) return null;
	const prefix = `${place} is `;
	return phrase.startsWith(prefix) ? phrase.slice(prefix.length) : phrase;
}

/**
 * The rollout graph `buildPrPipeline` reads contract holds from. It depends
 * only on the cluster inputs, never on the change, so a caller building many
 * changes over the same inputs (`buildChangeRows`, Home) builds it once and
 * hands it to each call as `opts.graph` instead of once per change.
 */
export function prPipelineGraph(
	rollouts: Rollout[],
	environments: Environment[],
	rolloutDependencies: { items?: RolloutDependency[] } | null | undefined,
	shared?: PrPipelineShared
): RolloutGraph {
	return buildRolloutGraph({
		rollouts,
		environments,
		dependencies: rolloutDependencies?.items ?? [],
		envOrder: [],
		gates: shared?.gateCtx ?? buildGateContext({ environments: { items: environments }, rolloutDependencies, rollouts })
	});
}
/** the per-snapshot inputs `buildPrPipeline` would otherwise rebuild for every change (read-only there) */
export type PrPipelineShared = { gateCtx: ReturnType<typeof buildGateContext>; groups: ReturnType<typeof groupRolloutsByApp> };
export function prPipelineShared(
	rollouts: Rollout[],
	environments: Environment[],
	rolloutDependencies: { items?: RolloutDependency[] } | null | undefined
): PrPipelineShared {
	return {
		gateCtx: buildGateContext({ environments: { items: environments }, rolloutDependencies, rollouts }),
		groups: groupRolloutsByApp(rollouts, environments)
	};
}

export function buildPrPipeline(
	meta: PrPipelineMeta,
	rollouts: Rollout[],
	environments: Environment[],
	rolloutDependencies: { items?: RolloutDependency[] } | null | undefined,
	now: Date = new Date(),
	/** `graph`: `prPipelineGraph()` over these same inputs, built once by a caller with many changes. */
	opts: { graph?: RolloutGraph; /** the selected HealthChecks of a rollout, for bake clocks and deadlines (absent: the legacy `spec.bakeTime` / `spec.deployTimeout`) */ checksFor?: (rollout: Rollout) => readonly HealthCheck[] | null | undefined; /** `prPipelineShared()` over the same inputs: the gate context and app groups, built once for many changes (changes-why perf) */ shared?: PrPipelineShared } = {}
): PrPipelineVM {
	const set = buildContainedSet(meta);
	const gateCtx =
		opts.shared?.gateCtx ??
		buildGateContext({
			environments: { items: environments },
			rolloutDependencies,
			rollouts
		});
	// ⭐ THE HOLD-ONE-RULE (design/rollout 69941ab, squad-rollout) — "held"
	// now means a GATE or a CONTRACT holds the build. `promotionHoldBreakdown`
	// only knows about a contract hold when it is handed one
	// (`options.contractHolds`), built from a `RolloutGraph` exactly the way
	// `ControlCenter.svelte`'s own `providerNetwork` builds it — ONE graph
	// per `buildPrPipeline` call, never per cell (the graph is the same for
	// every cell this call produces; `contractHoldsForRollout` is the only
	// per-rollout lookup).
	const graph =
		opts.graph ??
		buildRolloutGraph({
			rollouts,
			environments,
			dependencies: rolloutDependencies?.items ?? [],
			envOrder: [],
			gates: gateCtx
		});
	// ⭐ RULING 1. See `PrPipelineMeta.containmentKnown`'s own doc — the
	// default reads an unpopulated bare-sha stub as UNKNOWN, never as
	// "verified empty".
	const containmentKnown =
		!meta.containedInUnknown &&
		(meta.containmentKnown ?? (meta.containedIn.length > 0 || meta.containedInAll));

	// The PR's own repo, normalised the SAME way every rollout's own
	// `status.source` is — so `https://github.com/o/r.git` and `o/r` agree.
	const expectedRepoKey = repoKeyFromSource(`github.com/${meta.owner}/${meta.repo}`, '');

	const groups = opts.shared?.groups ?? groupRolloutsByApp(rollouts, environments);
	let services: PrService[] = [];
	// ⭐ ROUND 3 (2026-09-10 ruling A, "NO RELEASE MEANS NOT AFFECTED"). Every
	// app whose `status.source` matches this PR's own repository, but which
	// carries no release evidence for THIS exact change anywhere — dropped
	// out of `services` entirely rather than rendered with an all-`not-built`
	// card. See `hasBuildEvidence`'s own doc for the exact test.
	const unaffectedServices: string[] = [];

	for (const group of groups.values()) {
		const matching = group.cells.filter((c) => c.repoKey === expectedRepoKey);
		if (matching.length === 0) continue;

		if (!matching.some((c) => hasBuildEvidence(c.rollout, meta))) {
			unaffectedServices.push(group.appName);
			continue;
		}

		const cells = matching
			.map((c, i) => {
				const built = buildCell(
					c.rollout,
					c.envName,
					c.sourceCluster,
					c.theme,
					set,
					meta,
					gateCtx,
					now,
					containmentKnown,
					opts.checksFor?.(c.rollout)
				);
				// ⭐ ROUND 2 ("worst-wins", see `PrCell.stuck`'s own doc) — the
				// SAME shared predicate every list surface reads, run on THIS
				// cell's real rollout against its peers (every OTHER env this
				// same app deploys to, within this PR's matching set).
				const peers = matching
					.filter((_, j) => j !== i)
					.map((m) => ({ envName: m.envName, rollout: m.rollout }));
				const stuck = !!detectRolloutStuck(c.rollout, peers, { now, gateContext: gateCtx });
				// ⭐ ROUND 2 — squad-rollout's own `allHeld`: every deployable
				// candidate is held, not merely an older one while a newer
				// build could still move. THE HOLD-ONE-RULE: `allHeld` now
				// reads "held" as a GATE *or* a CONTRACT — `contractHolds`
				// (`contractHoldsForRollout`, off the ONE `graph` built above)
				// is what lets it see the contract half. See `PrCell.held`'s
				// own doc comment.
				const contractHolds = contractHoldsForRollout(
					graph,
					c.rollout,
					c.rollout.metadata?.namespace,
					c.sourceCluster
				);
				// ⭐ (held-predicate, 2026-10-11, coordinator ruling — "refused
				// here vs not reached yet") `held`/`waitsForEnv` now come from
				// `held.ts`'s ONE shared predicate, `heldVerdict`, run against
				// this cell's own `BlockingStory` and raw env name — the SAME
				// call `rollout-cards.ts`'s `buildRolloutCards` makes for its
				// own cards. `promotionHoldBreakdown(...).allHeld` (the OLD
				// read) could not tell a chain-refused candidate ("hasn't
				// reached this stage yet") from a genuinely refused one ("the
				// stage ahead of it is done, THIS one says no") — a build still
				// working its way through dev read "held · 1 rule" at every
				// later stage it had never even been offered to. Every reader
				// of `PrCell.held` (`isEnvHeld`, `nodeStateFromCell`,
				// `familyProgress`) inherits the fix automatically; none of
				// them re-derives "held" themselves.
				const story = blockingStory(c.rollout, gateCtx, { place: built.envName, now, contractHolds });
				const heldCardVerdict = heldVerdict(story, built.envName);
				const held = heldCardVerdict.held;
				// The ONE cause phrase Home and the Overview print (squad-rollout's
				// holdCausePhrase), only for a cell that is actually held. Reuses
				// the SAME `story` above, never a second `blockingStory` call for
				// the same rollout/place/instant.
				const holdCause = held ? holdCausePredicate(story, built.envName) : null;
				// Set only for the NOT-held, chain-refused case — the raw
				// upstream env name `waitsFor`-style copy names ("waits for
				// staging"). `null` when held (nothing to wait for) and `null`
				// when not held for any other reason (nothing blocked at all).
				const waitsForEnv = heldCardVerdict.waitsForEnv;
				// ⭐ shared/approval-words (2026-10-12). The SAME `heldCardVerdict`
				// above (`heldVerdict`'s own `cause === 'person'`) — never a
				// second guess at "is this an approval", never a second
				// `blockingStory` call. `cause` is only ever non-null when
				// `held` is true (`held.ts`'s own `NOT_HELD` constant), so this
				// naturally falls through to the `gateApprovalGuess` fallback
				// whenever this exact candidate isn't (yet) the one held — the
				// same pre-resolution guess `cellStateSentence`'s own `gated`
				// branch already trusts for the identical shape.
				const approvalWait =
					heldCardVerdict.cause === 'person'
						? true
						: built.state === 'gated' && built.gateApprovalGuess === true;
				return { ...built, stuck, held, holdCause, waitsForEnv, approvalWait };
			})
			.map(remapForIncludedService)
			.sort((a, b) => a.envRank - b.envRank || a.cluster.localeCompare(b.cluster));

		const leadVm = leadTime(buildLeadEnvs(matching));

		services.push({
			appName: group.appName,
			noReleases: matching.length > 0 && matching.every((m) => !!noReleasesOf(m.rollout)) ? noReleasesOf(matching[0].rollout)!.label : undefined,
			sourceRepo: repoLabel(matching[0].repoKey),
			cells,
			furthest: furthestSentence(cells),
			furthestCompact: compactFurthestSentence(cells),
			leadTimeMs: leadVm?.medianMs ?? null,
			builtElsewhere: false // placeholder — `withBuiltElsewhere` fills the real value below
		});
	}

	services = withBuiltElsewhere(
		backfillRequiredVersion(joinDependencyReasons(services, new Set(unaffectedServices)))
	);

	const allCells = services.flatMap((s) => s.cells);
	const rolloutsTotal = allCells.length;
	// ⭐ ROUND 3 — see `PrPipelineVM.rolloutsWithBuild`'s own doc: this is now
	// redundant with `rolloutsTotal` in every ordinary case, kept as its own
	// computation rather than aliased so the rare all-unverified shape still
	// reads honestly.
	const rolloutsWithBuild = allCells.filter((c) => c.state !== 'not-built').length;
	const rolloutsLive = allCells.filter((c) => c.state === 'live').length;

	// ⭐ ITEM 4 (2026-09-10 fix pass) / RULING 3 / ROUND 3 RULING A. Three
	// distinct facts, never conflated:
	//  - no app on this cluster sources this repository at all → "not built
	//    here" (unchanged from the original fix-pass wording — a DIFFERENT
	//    fact from "no release", and not banned copy).
	//  - the repository IS deployed here, but nothing anywhere carries this
	//    exact change → `noRelease`, "no release for this commit".
	//  - at least one included service exists → the ordinary frontier verdict.
	//
	// ⭐ ROUND 3B (2026-09-10) — "no release for this commit", not "…yet".
	// "Yet" promises a future build this dashboard has no way to back up
	// (`docs/changes.md`: "we cannot see a build that failed or was
	// skipped" — CI may simply never build this commit for any service, on
	// purpose). The change page pairs this with a muted line naming that
	// exact limitation instead.
	const matchedAnyRepo = services.length > 0 || unaffectedServices.length > 0;
	const noRelease = matchedAnyRepo && services.length === 0;
	let word: string;
	let tone: ChangeVerdictTone;
	let verdict: string;
	if (!matchedAnyRepo) {
		word = 'not built here';
		tone = 'not-built';
		verdict = 'No service on this cluster deploys this repository';
	} else if (noRelease) {
		word = 'no release for this commit';
		tone = 'not-built';
		verdict = capitalize(word);
	} else {
		({ word, tone } = buildChangeVerdict(services));
		verdict = capitalize(word);
	}

	return {
		services,
		verdict,
		verdictWord: word,
		verdictTone: tone,
		containmentKnown,
		rolloutsTotal,
		rolloutsWithBuild,
		rolloutsLive,
		unaffectedServices,
		noRelease
	};
}

// ── ROUND 2, R2.3 — `ChangeHistoryCard`'S OWN DATA ────────────────────────

/**
 * One `ChangeHistoryCard` row — a single `status.history` entry, ANY
 * service/environment, that carries this change (`PrCell.historyMatches`,
 * built off the SAME containment `set` rules 1/2 above already run).
 */
export type ChangeHistoryRow = {
	key: string;
	appName: string;
	envName: string;
	theme: EnvironmentTheme | null;
	/** The rollout page this deploy happened on. */
	href: string;
	displayVersion: string;
	shortRevision: string | null;
	bakeStatus: string;
	actorName: string | null;
	actorKind: 'User' | 'System' | null;
	timestamp: string;
	/** `history-marks.ts`'s own classification — carries the `rolled back`/
	 *  `forward`/`redeploy` word this card's rollback mark reads. */
	act: DeployAct;
};

/** A history row's key: the rollout plus the entry's `id` (else its position) — never its second-precision timestamp. */
export const historyRowKey = (c: { cluster?: string; namespace: string; rolloutName: string }, m: { id?: number; index: number }): string =>
	[c.cluster ?? '', c.namespace, c.rolloutName].join('/') + '#' + (m.id ?? 'i' + m.index);

/**
 * Flattens every service's every cell's `historyMatches` into one
 * newest-first feed — the change page's own "everywhere this build ever
 * ran" list, `ChangeHistoryCard`'s entire input. `localClusterName` is the
 * same hub-local fallback every other `rolloutPath()` call site in this
 * lane already applies to a cell's own empty `cluster`.
 */
export function buildChangeHistory(
	services: readonly PrService[],
	localClusterName: string
): ChangeHistoryRow[] {
	const rows: ChangeHistoryRow[] = [];
	for (const service of services) {
		for (const c of service.cells) {
			for (const match of c.historyMatches ?? []) {
				rows.push({
					key: historyRowKey(c, match),
					appName: service.appName,
					envName: c.envName,
					theme: c.theme,
					href: rolloutPath(c.cluster || localClusterName, c.namespace, c.rolloutName),
					displayVersion: match.displayVersion,
					shortRevision: match.revision ? shortRevision(match.revision) : null,
					bakeStatus: match.bakeStatus,
					actorName: match.triggeredBy?.name ?? null,
					actorKind: match.triggeredBy?.kind ?? null,
					timestamp: match.timestamp,
					act: match.act
				});
			}
		}
	}
	rows.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
	return rows;
}

/**
 * The History tab's own retention caveat (`historyLimitNote`, the change
 * page's now-dead `+page.svelte` helper of the identical name it
 * supersedes) — restated here, word for word, rather than cross-imported:
 * this lane owns `pr-pipeline.ts`, not the rollout detail route the
 * original sentence lives in, and a second wording of the same caveat is
 * exactly the sprawl the product's vocabulary passes exist to cut. `null`
 * unless AT LEAST ONE matched cell's own rollout is at its retention limit.
 */
export function changeHistoryRetentionNote(services: readonly PrService[]): string | null {
	for (const service of services) {
		for (const c of service.cells) {
			if (c.historyAtLimit) {
				const limit = c.versionHistoryLimit ?? 10;
				return `History keeps the last ${limit} deploys per service; a build deployed earlier is not recorded.`;
			}
		}
	}
	return null;
}
