/**
 * ⛔ THE FRICTION WAS ON THE WRONG DIRECTION, AND THAT IS A SAFETY DEFECT.
 * (2026-08-31)
 *
 * A live UX critique force-deployed an **unvetted build into production,
 * through three closed gates, in two clicks with no confirmation**, and the
 * modal never once used the word *production*. Going BACKWARDS, meanwhile,
 * demanded `Type 991829b to confirm` with the primary disabled until it
 * matched.
 *
 * The typed gate is the right mechanism; it was pointed at the wrong event.
 * **A rollback is the recovery you want fast at 3am.** A forward deploy of a
 * build that nothing on screen has vouched for, into production, is the one
 * that deserves the pause.
 *
 * ── THE RULE, AND WHY IT IS THREE INPUTS AND NOT ONE ─────────────────────
 *
 * | direction | target | do the gates allow this build? | level    |
 * |-----------|--------|--------------------------------|----------|
 * | forward   | prod   | **no**                         | `typed`  |
 * | forward   | prod   | yes                            | `notice` |
 * | forward   | other  | no                             | `notice` |
 * | forward   | other  | yes                            | `none`   |
 * | rollback  | any    | —                              | `notice` |
 * | retry     | any    | —                              | `none`   |
 * | custom tag (not in `availableReleases`) — any direction | `typed` |
 * | same version                                            | `none`  |
 *
 * ── ⛔ SUPERSEDED 2026-12-16: RETRY NEVER ASKS ──────────────────────────────
 *
 * A retry sets the `rollout.kuberik.com/retry` annotation: the controller re-runs
 * the checks of the build already at the head of history. It picks no version
 * and bypasses no gate, so typing that version back proved nothing, and the
 * dialog only appeared on some retries (prod, or a gate holding), which read as
 * random. `confirmLevel` now returns `none` for every retry. The note below is
 * the earlier ruling, kept for context.
 *
 * ── WHY `retry` IS A DIRECTION AND NOT A SPECIAL CASE (2026-08-31) ─────
 *
 * The `Retry` button in the red failure banner was **one click, unconfirmed,
 * straight into production**, at the same moment that deploying that identical
 * build by hand demanded a typed sha. Two routes to one act, and the dangerous
 * one was the cheap one.
 *
 * The fix is NOT a typed confirm bolted onto every retry — friction that fires
 * on every action stops being read, and re-running a transient failure in dev
 * should stay one click. It is to let THIS TABLE decide, which it could not do
 * before: a retry redeploys the version that is already running, so
 * `deployDirection` returns `same` and `confirmLevel` short-circuits to `none`.
 * That short-circuit is right for `Change Version` (re-picking the running
 * build is a no-op) and wrong for `Retry` (it is a fresh deployment attempt).
 *
 * So `retry` is its own direction, it skips the `same` short-circuit, and it
 * then falls through to the SAME two lines `forward` uses. No new rule, no
 * second opinion about what production means. The four rows above are not
 * written anywhere in `confirmLevel`; they are what `forward`'s rows already
 * say. `deployDirection` never returns `retry` — only `retryIntent` sets it.
 *
 * ⛔ **`notice` IS NOT A BARRIER.** It is one sentence naming the
 * consequence, in the footer where the decision is made. Nothing to type,
 * nothing to tick. The critic's other warning was explicit: *"friction that
 * fires on every action stops being read"* — so the only thing that ever
 * stops the primary button is `typed`, and `typed` fires on exactly two
 * shapes: a build no rule vouches for going into production, and a tag that
 * is not in the release list at all.
 *
 * ⛔ **A ROLLBACK NEVER REACHES `typed`.** Not even in production. It is a
 * return to a build this environment has already run, it is the fastest
 * route out of a bad deploy, and the transcription exercise was measurably
 * making the recovery the slowest action in the product. It gets a `notice`
 * because it does have a consequence a reader may not predict (it pins), and
 * a sentence is the right size for that.
 *
 * ── WHY "the gates allow it" IS THE VOUCHING TEST ────────────────────────
 *
 * `auto-deploy.ts` establishes that no gate holds back a deploy a PERSON
 * starts — that is true and it stays true. But it is exactly why the gate
 * state has to be re-read here: if the controller would have shipped this
 * build on its own, the operator pressing Deploy is doing the same move by
 * hand and has earned no extra ceremony. If every gate refuses it, the
 * operator is overriding every rule the cluster has, and in production that
 * is the moment worth spending a reader's attention on.
 *
 * Pure functions, no fetch, no component — so the modal, the button label
 * and the tests all read one answer.
 */

import { availableReleases } from '$lib/releases/registry.svelte';
import { gateAllows } from './promotion';
import type { Rollout } from '../../types';
import { getEnvironmentRank } from '$lib/env-order';
import { siteKey } from './regions';
import {
	ENVIRONMENT_THEME_ANNOTATION,
	ENVIRONMENT_THEME_LABEL_ANNOTATION
} from '$lib/environment-theme';

export type DeployDirection = 'forward' | 'rollback' | 'same' | 'retry';

/**
 * `none` — ship it. `notice` — one sentence, no input. `typed` — the sha, and
 * the primary stays disabled until it matches.
 */
export type ConfirmLevel = 'none' | 'notice' | 'typed';

export type DeployIntent = {
	direction: DeployDirection;
	/** The target environment is production tier (`env-order` rank ≥ 7). */
	production: boolean;
	/** Every gate is passing AND every gate's allow-list contains this build. */
	vouched: boolean;
	/** The tag is not in this rollout's own `availableReleases` at all. */
	custom: boolean;
	/** The environment's own name, as the cluster spells it (`prod`, `staging`). */
	environment: string;
	/**
	 * The place as a person reads it: the environment, then its site when it has one (`prod · eu-west`). Every confirm title and notice
	 * says THIS, so a rollout in one of several prod regions never reads as all of prod. Absent (hand-built intents): `environment`.
	 */
	target?: string;
	/**
	 * This exact tag's OWN last attempt, on THIS rollout, failed — see
	 * `failedHereVerdict`. Decided by the TL (U-4, ledger, 2026-10-08):
	 * deploying it again is `typed` regardless of the environment's own
	 * risk tier — the risk here is the BUILD's own track record, not the
	 * target.
	 */
	knownFailedHere: boolean;
};

/**
 * ⭐ A BUILD'S OWN TRACK RECORD ON THIS ROLLOUT, NOT A MOCK-ONLY FLAG. (U-4,
 * ledger, 2026-10-08 — TL ruling, coordinator decision.) A rollback (or a
 * fresh deploy) can leave an already-failed build sitting in
 * `releaseCandidates` again — still newer by release-list position, offered
 * as if nothing had happened. The question this answers is narrow and
 * entirely derived from `rollout.status.history`, this rollout's own
 * attempt log, NEWEST FIRST:
 *
 *   · never attempted here → `clean`;
 *   · the MOST RECENT attempt at this tag succeeded (even if an OLDER
 *     attempt at the same tag once failed — a retry that then passed is
 *     fine again) → `clean`;
 *   · the most recent attempt failed → `failed`, with the failure's own
 *     timestamp and — when something has already replaced it in history —
 *     the timestamp of the deploy that did, i.e. "when this got rolled
 *     back". `rolledBackAt` is `null` while the failed attempt is STILL the
 *     one running (nothing has replaced it yet; that state is
 *     `FailurePanel`'s to narrate, not this chip's).
 */
export type FailedHereVerdict =
	| { kind: 'clean' }
	| { kind: 'failed'; failedAt: string | null; rolledBackAt: string | null };

export type BuildRef = { tag?: string | null; version?: string | null; revision?: string | null };
const isHex7 = (v: string): boolean => /^[0-9a-f]{7,40}$/.test(v);
/**
 * THE ONE "is this the same build" match (batch4 #1 rework). Exact on tag, on version, or on the FULL revision; a short sha (a wave blocker's
 * `bake failed on <rev>`) matches only as a hex prefix of length >= 7 against a REVISION, never against a tag or version, so an all-digit tag
 * (20261110) can never hide its neighbour (20261111).
 */
export function sameBuild(a: BuildRef | null | undefined, b: BuildRef | null | undefined): boolean {
	if (!a || !b) return false;
	if ((a.tag && a.tag === b.tag) || (a.version && a.version === b.version) || (a.revision && a.revision === b.revision)) return true;
	return false;
}
/** a short sha (>= 7 hex) names this build when it prefixes the build's revision */
export const shaNamesBuild = (short: string, b: BuildRef | null | undefined): boolean => isHex7(short) && !!b?.revision && b.revision.startsWith(short);

export function failedHereVerdict(
	rollout: Rollout | null | undefined,
	tagOrRef: string | BuildRef | null
): FailedHereVerdict {
	if (!tagOrRef) return { kind: 'clean' };
	const ref: BuildRef = typeof tagOrRef === 'string' ? { tag: tagOrRef } : tagOrRef;
	const history = rollout?.status?.history ?? [];
	const idx = history.findIndex((h) => sameBuild(h?.version, ref));
	if (idx === -1) return { kind: 'clean' };
	const entry = history[idx];
	if (entry?.bakeStatus !== 'Failed') return { kind: 'clean' };
	// Newest-first: the entry one step CLOSER to history[0] is whatever
	// replaced this failed attempt, if anything has yet.
	const replacedBy = idx > 0 ? history[idx - 1] : null;
	return {
		kind: 'failed',
		failedAt: entry.timestamp ?? null,
		rolledBackAt: replacedBy?.timestamp ?? null
	};
}

/**
 * ⭐ U-9, 2026-10-08 (QA): FAILED TAKES THE ROW, EVEN WHEN A GATE OR
 * CONTRACT ALSO HOLDS THE SAME BUILD. Rollout detail's release-candidate row
 * used to compute `justFailed = !isBlocked && failedHere.kind === 'failed'`
 * — the comment beside it already claimed "the FAILED fact takes the row
 * (it is the more urgent one)", but the code said the opposite: a build that
 * is BOTH gate-held and the thing that just failed here rendered plain
 * `Held by a gate`, never `failed here`, because the gate hold silently
 * suppressed the failure before the render chain ever got to choose.
 *
 * `failedHere` and "is this held" (`blockingGateNames`/`promotion.ts`,
 * `contractHoldFor` on the page) are two INDEPENDENT facts about a build — a
 * gate reopening does not make a build that already failed its own last
 * attempt here trustworthy again, so the held-ness of a candidate must never
 * suppress its own failure. Exported (rather than left as an inline `{@const
 * justFailed = failedHere.kind === 'failed'}`) so the precedence itself is a
 * named, tested contract a future edit cannot silently invert again the way
 * the inline `!isBlocked &&` guard did.
 */
export function rowShowsFailed(failedHere: FailedHereVerdict): boolean {
	return failedHere.kind === 'failed';
}

/**
 * THE ENVIRONMENT NAME, FROM WHATEVER THE CALLER ACTUALLY HAS.
 *
 * Rollout detail holds the `Environment` object and passes `spec.environment` (the TIER; the site is not part of the name, so a prod site is prod).
 * Every other call site — `/apps/<name>`, `/versions/<rev>`, `FailurePanel` —
 * holds only the rollout, so this reads the label the fixtures and the live
 * cluster both set, then the theme annotations, then the namespace.
 *
 * ⚠️ THE NAMESPACE FALLBACK IS DELIBERATELY LOOSE, AND IT IS SAFE BECAUSE IT
 * IS ONE-DIRECTIONAL. `hello-world-prod` classifies as production. A false
 * positive costs a sentence and possibly a typed sha; a false negative costs
 * an unvetted production deploy with no pause. Only one of those is a defect
 * worth having.
 */
export function rolloutEnvironmentName(
	rollout: Rollout | null | undefined,
	explicit?: string | null
): string {
	if (explicit) return explicit;
	const meta = rollout?.metadata;
	return (
		meta?.labels?.environment ||
		meta?.annotations?.[ENVIRONMENT_THEME_LABEL_ANNOTATION]?.trim() ||
		meta?.annotations?.[ENVIRONMENT_THEME_ANNOTATION]?.trim() ||
		meta?.namespace ||
		''
	);
}

/** Production tier is `env-order`'s own definition, not a second one. */
export function isProductionTarget(environmentName: string): boolean {
	if (!environmentName) return false;
	return getEnvironmentRank(environmentName) >= 7;
}

/**
 * Would the controller ship this build right now if nobody pressed anything?
 *
 * `status.gates` is the controller's own evaluation. A gate that is not
 * passing refuses everything; a passing gate refuses anything outside its
 * `allowedVersions`, and a passing gate with an EMPTY allow-list (the
 * zero-allowlist approval gate the critic force-deployed through) refuses
 * everything too.
 */
export function gatesAllow(rollout: Rollout | null | undefined, tag: string | null): boolean {
	if (!tag) return false;
	const gates = rollout?.status?.gates ?? [];
	if (gates.length === 0) return true;
	// ⛔ A GATE WITH NO ALLOW-LIST VOUCHES BY PASSING. (2026-09-05, operator
	// walk) `hello-multi-dev`'s only gate is a passing schedule gate with
	// `allowedVersions: null`; this used to demand a list from every gate, so
	// a deploy the controller itself would make read *"overrides the rules
	// holding dev, which do not currently allow this build"* — a false first
	// sentence in a type-to-confirm dialog whose real blocker was the pin.
	// `promotion.ts`'s `gateAllows` already answers "does this gate allow this
	// tag" for the rest of the product: a published list decides by
	// membership, no list decides by `passing`. Same rule here.
	return gates.every((g) => g.passing !== false && gateAllows(g, tag));
}

/** Oldest-first index of a tag in this rollout's own release list. `-1` if absent. */
export function releaseIndex(rollout: Rollout | null | undefined, tag: string | null): number {
	if (!tag) return -1;
	return (availableReleases(rollout) ?? []).findIndex((r) => r.tag === tag);
}

/**
 * ⭐ `N back` / `N newer`, relative to the version RUNNING NOW — this
 * rollout's own oldest-first `availableReleases`, the same list the delta
 * summary and `env-rank.ts`'s own `N behind` both count from. `null` for the
 * current row itself (already the green `Current` badge) and for anything
 * not in this rollout's own list (a "show all repo tags" extra, or a version
 * this rollout has aged out of tracking) — a rank next to a build this list
 * cannot place would be inventing a distance.
 *
 * ⭐ ITEM 3 (coordinator, 2026-10-09). MOVED HERE FROM
 * `ChangeVersionModal.svelte`'s OWN `pickerRankLabel` — it closed over the
 * component's `rollout` prop, which made it a component-local function no
 * test outside the component could call, so `newer-builds-agreement.test.ts`
 * had to reimplement its arithmetic by hand (`dialogNewerCount`) rather than
 * call the real thing — the same gap `graphNodeForRollout` closed by moving
 * into `app-tasks.ts`. `rollout` is now a parameter rather than a closed-over
 * prop; `ChangeVersionModal.svelte` calls this export directly, so the
 * dialog and the agreement test read the identical function, not two
 * descriptions of it that can drift apart.
 */
export function pickerRankLabel(
	rollout: Rollout | null | undefined,
	versionTag: string
): string | null {
	const currentTag = rollout?.status?.history?.[0]?.version?.tag ?? null;
	if (!rollout || !currentTag || versionTag === currentTag) return null;
	const curIdx = releaseIndex(rollout, currentTag);
	const idx = releaseIndex(rollout, versionTag);
	if (curIdx === -1 || idx === -1) return null;
	const diff = idx - curIdx;
	return diff > 0 ? `${diff} newer` : `${-diff} back`;
}

/**
 * Forward, backward, or nowhere — measured against the rollout's OWN release
 * list, which is the same list `Change Version` shows and the same one
 * `env-rank.ts` counts `N behind` from.
 */
export function deployDirection(
	rollout: Rollout | null | undefined,
	tag: string | null
): DeployDirection {
	const currentTag = rollout?.status?.history?.[0]?.version?.tag ?? null;
	if (!tag) return 'same';
	if (tag === currentTag) return 'same';
	const currentIdx = releaseIndex(rollout, currentTag);
	const selectedIdx = releaseIndex(rollout, tag);
	if (currentIdx === -1 || selectedIdx === -1) return 'forward';
	return selectedIdx < currentIdx ? 'rollback' : 'forward';
}

/**
 * ONE NAME FOR WHERE A DEPLOY LANDS. A rollout in one site of a tier is named by both: `prod · eu-west`, never `prod` (which reads as every
 * prod region) and never `prod-eu-west` (a second spelling of the same place). The tier and the site come from the environment's own name
 * (`prod-eu-west`, or `prod` when the rollout's label carries the site: `prod-eu-west`); a site that is only a tier word is the default
 * site and is not printed. Everything that titles a Roll back / Retry / Deploy confirm reads this, via `targetPhrase`.
 */
const TIER_THEN_SITE = /^(dev|development|test|testing|qa|staging|stage|preprod|prod|production)[-_/. ]+(.+)$/i;
export function placeTarget(rollout: Rollout | null | undefined, explicit?: string | null, site?: string | null): string {
	const env = rolloutEnvironmentName(rollout, explicit);
	const own = rolloutEnvironmentName(rollout, null);
	const named = TIER_THEN_SITE.exec(env);
	const tier = named ? named[1] : env;
	// the Environment's own site wins; the rollout's label is the fallback
	let found: string | null = site && siteKey(site) !== 'default' ? site : null;
	if (!found && named) found = named[2];
	if (!found && own !== env) {
		// the page named the tier ("prod"), the rollout's own label names the place ("prod-eu-west")
		const fromOwn = TIER_THEN_SITE.exec(own);
		if (fromOwn && fromOwn[1].toLowerCase() === env.toLowerCase()) found = fromOwn[2];
	}
	return found && siteKey(found) !== 'default' ? `${tier} · ${found}` : env;
}

export function deployIntent(
	rollout: Rollout | null | undefined,
	tag: string | null,
	environmentName?: string | null,
	/** the Environment's site (`siteOf`); the rollout's label is the fallback */
	site?: string | null
): DeployIntent {
	const environment = rolloutEnvironmentName(rollout, environmentName);
	const releases = availableReleases(rollout) ?? [];
	return {
		direction: deployDirection(rollout, tag),
		production: isProductionTarget(environment),
		vouched: gatesAllow(rollout, tag),
		custom: !!tag && releases.length > 0 && releaseIndex(rollout, tag) === -1,
		environment,
		target: placeTarget(rollout, environmentName, site),
		knownFailedHere: failedHereVerdict(rollout, tag).kind === 'failed'
	};
}

/**
 * THE BUILD A RETRY WOULD SEND. `Retry` never picks a version: it re-runs the
 * deployment at the head of history, which is the build that just failed.
 */
export function retryTag(rollout: Rollout | null | undefined): string | null {
	return rollout?.status?.history?.[0]?.version?.tag ?? null;
}

/**
 * ⭐ A RETRY, EXPRESSED IN THE INPUTS THE RULE ALREADY WEIGHS. Nothing new is
 * measured here — the direction is `retry`, the target and the vouching test
 * are `deployIntent`'s own, evaluated against the build at the head of history.
 *
 * `vouched` is deliberately `gatesAllow` and nothing else. The health check
 * that just failed is a CONSEQUENCE the confirmation has to state (see
 * `retryConsequences`), not a fourth input to the level — folding it in would
 * make every retry in every environment `notice`, and "one click in dev" is a
 * requirement, not an oversight.
 */
export function retryIntent(
	rollout: Rollout | null | undefined,
	environmentName?: string | null,
	site?: string | null
): DeployIntent {
	const environment = rolloutEnvironmentName(rollout, environmentName);
	return {
		direction: 'retry',
		production: isProductionTarget(environment),
		vouched: gatesAllow(rollout, retryTag(rollout)),
		// A retry cannot be a custom tag: it re-sends what is already deployed.
		custom: false,
		environment,
		target: placeTarget(rollout, environmentName, site),
		// ⛔ DELIBERATELY `false`, NEVER DERIVED. (U-4, ledger, 2026-10-08) A
		// retry's own target (`retryTag`) is `history[0]` — which is
		// `bakeStatus: 'Failed'` on EVERY ordinary retry (that is the whole
		// reason `Retry` is on screen) — so running it through
		// `failedHereVerdict` would make `knownFailedHere` true on almost
		// every retry and `confirmLevel` `typed` on every one, which this
		// file's own header note exists to prevent ("one click in dev …
		// is a requirement, not an oversight"). The failure a retry is
		// about is already carried end-to-end by `retryConsequences`/
		// `RetryConfirmModal` — a separate, already-complete mechanism;
		// `knownFailedHere` is for the OTHER path, a forward `Deploy` on a
		// `releaseCandidates` row picking a build that failed on a PAST
		// attempt, which `ChangeVersionModal`'s generic flow does not
		// otherwise see coming.
		knownFailedHere: false
	};
}

/**
 * ⛔ SUPERSEDED, 2026-09-03 (B3, operator walk): **PRODUCTION IS `typed` IN
 * EITHER DIRECTION NOW**, including a rollback.
 *
 * The table and the reasoning above this function are the PREVIOUS ruling —
 * kept rather than deleted, because the argument it made ("a rollback is the
 * recovery you want fast at 3am") is still true in general and still governs
 * every NON-production rollback (`intent.production` false still falls
 * through to `notice`, unchanged — dev keeps its softer path). What changed
 * is narrower than it looks: a live walk rolled back
 * `hello-world-prod/hello-world-app` and found it was TWO TAPS — no typed
 * confirmation at all, a filled BLUE primary reading `Roll back production`
 * (blue is this product's colour for "a controller-speed forward move", not
 * a destructive one), a `Pin Version` toggle rendered `disabled checked`
 * (a locked-on switch drawn with a light, off-looking track — the same
 * "disabled reads as off" defect this pass also fixes on the toggle itself),
 * and no stated DISTANCE (the picker said `15 back`; the dialog never
 * repeated it). The forward force-deploy dialog on the identical rollout
 * demanded the typed sha and a red button for the identical class of change
 * — production, unattended by the controller — while going backwards did
 * not. **A rollback into production is still the fast, correct recovery;
 * "fast" cannot mean "with less ceremony than the forward move it is
 * undoing," on the one tier where a mistake is most expensive.**
 *
 * `intent.vouched` no longer spares a production FORWARD deploy either: the
 * old table read `notice` for "every rule currently allows this build,
 * which is the move the controller would make on its own" — true, but the
 * controller has not actually made it, and this function's OWN job is
 * deciding how much ceremony a PERSON'S press deserves on this tier, not
 * whether the controller agrees with them.
 *
 * The rule, restated: PRODUCTION IS `typed`, full stop, except a genuine
 * no-op (`same`) and an unlisted tag (already `typed` via `custom`, which
 * fires first and is unchanged). Every non-production row is untouched.
 */
export function confirmLevel(intent: DeployIntent): ConfirmLevel {
	// A retry never asks (2026-12-16). It picks no version and bypasses no
	// gate: it only re-runs the checks of the build already deployed here, so
	// typing that build's name back proves nothing. Every place offering Retry
	// is one click, in every environment.
	if (intent.direction === 'retry') return 'none';
	if (intent.direction === 'same') return 'none';
	if (intent.custom) return 'typed';
	// ⭐ A BUILD'S OWN FAILURE OUTRANKS THE TARGET'S TIER. (U-4, ledger,
	// 2026-10-08, TL ruling.) The risk here is the BUILD — it already
	// failed its checks on THIS rollout — not where it is going; a dev
	// redeploy of a build that just failed here gets the same ceremony a
	// production one would, which a plain `intent.production` check alone
	// would miss.
	if (intent.knownFailedHere) return 'typed';
	if (intent.production) return 'typed';
	if (intent.direction === 'rollback') return 'notice';
	return intent.vouched ? 'none' : 'notice';
}

/**
 * ⭐ SKIPPING ONE RULE FOR ONE BUILD: THE CEREMONY (bypass-only, 2026-11-13, coordinator ruling).
 *
 * `confirmLevel` grades a DEPLOY from direction, tier and vouching. Skipping a rule deploys nothing by itself, but it lets one
 * build past the thing that held it, on one or many rollouts, and production anywhere in the selection is the tier a mistake costs most
 * on. So: no production selected is the dialog's own sentence (`notice`); production selected is `typed`.
 *
 * WHAT IS TYPED depends on what the selection shares. When every selected production rollout takes the SAME build, the operator types
 * that build, exactly as the deploy dialogs ask. When the production rollouts span SEVERAL builds there is no single build to type, so
 * the dialog lists each production rollout with its build and asks for the one thing they share and the thing being switched off: the
 * rule's name. `why` says that in one plain line.
 */
export type SkipSelection = { env: string; build: string; name: string };

export type SkipConfirm =
	| { level: 'notice' }
	| {
			level: 'typed';
			/** `build`: type the one shared build. `rule`: the production builds differ, type the rule's name. */
			by: 'build' | 'rule';
			/** The exact text that unlocks the confirm. */
			expected: string;
			/** One plain line: why it asks for that. Null when the prompt already says it (one shared build: "Prod is selected. Type <build>"). */
			why: string | null;
			/** The label above the box, ending where the value goes. */
			prompt: string;
			/** The production rollouts, with their builds: listed when `by === 'rule'`. */
			production: SkipSelection[];
	  };

/** `typed` iff any selected rollout is production. */
export function skipConfirmLevel(envs: readonly string[]): 'notice' | 'typed' {
	return envs.some((e) => isProductionTarget(e)) ? 'typed' : 'notice';
}

export function skipConfirm(selection: readonly SkipSelection[], rule: { name: string }): SkipConfirm {
	const production = selection.filter((s) => isProductionTarget(s.env));
	if (skipConfirmLevel(selection.map((s) => s.env)) === 'notice') return { level: 'notice' };
	const builds = [...new Set(production.map((p) => p.build))];
	if (builds.length === 1) {
		return {
			level: 'typed',
			by: 'build',
			expected: builds[0],
			why: null,
			prompt: 'Prod is selected. Type',
			production: [...production]
		};
	}
	return {
		level: 'typed',
		by: 'rule',
		expected: rule.name,
		why: "Several builds are selected, so type the rule's name.",
		prompt: 'Prod is selected. Type',
		production: [...production]
	};
}

/** What a retry destroys and what it does not, as facts the caller measured. */
export type RetryFacts = {
	/** Health checks reporting failure right now, by display name. */
	failingChecks: string[];
	/**
	 * True when pressing Retry will reset a health check's status.
	 *
	 * ⛔ VERIFIED IN THE CONTROLLER, NOT ASSUMED.
	 * `healthcheck_controller.go` takes the reset cutoff as *"the later of the
	 * deployment time and the last retry timestamp"* with the comment **"A retry
	 * should force a reset even though no new deployment occurred"**, and
	 * `ResetHealthCheckStatus` then sets `Status = Pending`, `Message = "Health
	 * check reset due to new deployment"` and **`LastErrorTime = nil`**. The
	 * message naming what failed is overwritten and the error timestamp is
	 * deleted. An operator who is about to lose that evidence is owed the
	 * sentence before the click, not after it.
	 */
	clearsFailureDetail: boolean;
};

/**
 * THE CONSEQUENCES, ONE PER SENTENCE, IN THE ORDER A READER NEEDS THEM: where
 * it lands, what the rules think of it, what is still broken, and what pressing
 * it destroys. Returned as a list because a retry into production has four
 * facts and `message: string` can only print those as a run-on line.
 *
 * A pressed Retry never opens a dialog (`confirmLevel` is `none` for every
 * retry); these lines are read only by the dialog a Retry LINK opens when it
 * was not an in-app press (a cold load or Back), where nothing was pressed yet.
 */
export function retryConsequences(intent: DeployIntent, facts: RetryFacts, tag?: string | null): string[] {
	const where = targetPhrase(intent);
	const out: string[] = [];

	out.push(
		tag
			? `Retries ${tag} in ${where} — the same build whose last deploy here failed.`
			: `Retries the current build in ${where} — the same build whose last deploy here failed.`
	);

	out.push(
		intent.vouched
			? `Every rule here allows this build. Retrying deploys it again and runs its checks again.`
			: `A rule here is still holding this build back. It applies immediately and ${where} starts serving it.`
	);

	if (facts.failingChecks.length === 1) {
		out.push(`${facts.failingChecks[0]} is still failing right now. Nothing has re-checked this build since.`);
	} else if (facts.failingChecks.length > 1) {
		out.push(
			`${facts.failingChecks.length} health checks are still failing right now — ${facts.failingChecks.slice(0, 3).join(', ')}${facts.failingChecks.length > 3 ? ', …' : ''}. Nothing has re-checked this build since.`
		);
	}

	if (facts.clearsFailureDetail) {
		// ⛔ THREE WORDINGS, BECAUSE THE THIRD CASE IS REAL AND IS THE WORST ONE.
		// A check that FAILED and has since RECOVERED still carries
		// `lastErrorTime` — the witness this system deliberately keeps — and the
		// reset deletes it (`ResetHealthCheckStatus` sets it to nil). Losing the
		// only record that anything ever went wrong is not the same sentence as
		// losing a message that is still on screen, so it does not get it.
		out.push(
			facts.failingChecks.length === 0
				? 'Retrying resets this rollout’s health checks to “Pending — reset due to new deployment”, which erases the record that anything failed here.'
				: facts.failingChecks.length > 1
					? 'Retrying resets those checks to “Pending — reset due to new deployment”, which clears the recorded failure detail.'
					: 'Retrying resets that check to “Pending — reset due to new deployment”, which clears the recorded failure detail.'
		);
	}

	return out;
}

/**
 * WHAT HOLDS THE BUILD, IN WORDS (QA #22). Names the gates that disagree, never a generic "a rule" when the gate data says which:
 * "Manual approval is holding back", "A and B are holding back", "3 rules are holding back". A generated id that has no readable
 * name arrives as the plain word "Gate" and reads as "a rule".
 */
export function holdersPhrase(names: readonly string[]): string {
	// QA #14 round 2: the notice COUNTS the holders; the rule list directly below it NAMES them (once, in the one name every surface uses),
	// so "A and B are still holding back" no longer repeats them inside a sentence.
	const n = Math.max(names.length, 1);
	return n === 1 ? 'a rule is still holding back' : `${n} rules are still holding back`;
}

/**
 * How the target is named in prose. ⭐ ROUND 5 (squad-fleet, SPEC ruling
 * "one place name… never 'production'") — this used to collapse EVERY
 * production-tier target to the generic word "production" ("Deploy to
 * production", "Roll back production"), even though `intent.environment`
 * already carries the real, specific name ("prod", "prod-us-east") every
 * other surface in the product prints. A reader confirming a deploy to one
 * prod region read a dialog that named a different, bigger thing than the
 * row they clicked. The environment name, as written, always — the same
 * rule `/envs/<name>`'s own header and `/apps/<name>`'s map already follow.
 */
export function targetPhrase(intent: DeployIntent): string {
	return intent.target || intent.environment || 'this environment';
}

/**
 * THE CONSEQUENCE, IN THE SHAPE THE CRITIC NAMED AS THE BEST COPY IN THE
 * PRODUCT: *"states the consequence, the non-consequence, and names the rule
 * in human terms."* That is `Clear Version Pin`'s structure, and this matches
 * it rather than replacing it.
 *
 * Returns `null` when the level is `none` — a modal that explains every deploy
 * teaches the reader to stop reading it.
 */
export function confirmNotice(
	intent: DeployIntent,
	pins = false,
	/**
	 * ⭐ THE DISTANCE, STATED. (B3, 2026-09-03, operator walk) The version
	 * PICKER already says `15 back` on the row a reader clicked; the dialog
	 * one screen later dropped the number entirely and said only "goes back
	 * to a version". `releaseIndex`'s own oldest-first list is what the
	 * caller already counts this from (`env-rank.ts`'s own `N behind`
	 * vocabulary) — passed in rather than recomputed here, because this
	 * module takes no `Rollout` and has no release list of its own to count
	 * against. `null`/`undefined`/`0` all print the sentence without a
	 * count: a rollback whose distance could not be resolved, or a
	 * same-build edge case, states the fact it can prove and no more.
	 */
	stepsBack?: number | null,
	/** Display names of the gates that do NOT allow this build (QA #22): the sentence names what actually holds it. */
	holders: readonly string[] = [],
	/** the controller deployed this build here and rolled it back: say so, and what deploying it again means */
	rolledBack: { check: string | null } | null = null
): string | null {
	const level = confirmLevel(intent);
	if (level === 'none') return null;
	const where = targetPhrase(intent);
	const pinNote = pins
		? ` It also pins ${where} to this version, so nothing newer promotes until the pin is cleared.`
		: '';
	if (rolledBack && !intent.custom) {
		const why = rolledBack.check ? `The controller rolled this build back because ${rolledBack.check} failed.` : 'The controller rolled this build back.';
		return `${why} Deploying it again overrides that.${pinNote}`;
	}

	if (intent.custom) {
		return `This tag is not in ${where}'s release list, so no rule here has vouched for it and the commit list above may be incomplete. It applies immediately.${pinNote}`;
	}
	if (intent.direction === 'rollback') {
		const distance = stepsBack && stepsBack > 0 ? ` ${stepsBack} build${stepsBack === 1 ? '' : 's'}` : '';
		return `Goes back${distance} to a version ${where} has already run. It applies immediately; older code will run against data the newer version has already written.${pinNote}`;
	}
	if (intent.production) {
		return intent.vouched
			? `This changes ${where}. Every rule currently allows this build, so this is the move the controller would make on its own — it just has not made it yet.${pinNote}`
			: `This deploys to ${where} a build that ${holdersPhrase(holders)}. It applies immediately and ${where} starts serving it; nothing checks it first.${pinNote}`;
	}
	// ⛔ THIS SENTENCE USED TO END `Production is not touched.` AND THAT WAS
	// FALSE — in exactly the case it was printed. (2026-08-31)
	//
	// The environment controller writes the DOWNSTREAM environment's promotion
	// gate allow-list from the UPSTREAM environment's own history:
	// `githubenvironment_controller.go:updateAllowedVersionsFromRelationships`
	// collects every entry in the related environment's history whose
	// `BakeStatus == Succeeded` and sets `RolloutGate.Spec.AllowedVersions` to
	// exactly those tags. So force-deploying an unvouched build into staging
	// and letting it bake puts that build on production's allow-list, and if
	// production's remaining gates pass the controller promotes it there ON ITS
	// OWN. The reassurance was strongest precisely where the risk was.
	//
	// ⚠️ AND IT MAY NOT BE REPLACED BY THE OPPOSITE CLAIM. `DeployIntent` does
	// not know whether any environment promotes after this one (a later tier or wave),
	// so "this will reach production" would be the same defect with the sign
	// flipped. `can become allowed` is modal and true either way: it states the
	// mechanism that exists without asserting a consequence we cannot see.
	return `This overrides the rules holding ${where}, which do not currently allow this build. It applies immediately. It does not deploy to prod — but a build that deploys and passes its checks here can become allowed in whatever environment promotes after ${where}.${pinNote}`;
}

/**
 * ⭐ THE CONSEQUENCE IS BOLD; EVERYTHING AFTER IT IS NOT. (F10, design pass 2
 * re-check) `confirmNotice` composes several sentences — the consequence
 * itself, then how it applies, then (optionally) the pin note — and the
 * dialog printed all of them, plus the `gateWhy` sentence beside them, at one
 * flat weight: four facts (an icon, the prose, a `FactList` label and its
 * value) at equal loudness in the same red reads as nothing being louder than
 * anything else. This splits at the first sentence boundary so the template
 * can bold only the lead sentence — the one that names the actual
 * consequence — and print the rest at rest weight.
 */
export function splitLeadSentence(text: string): { lead: string; rest: string } {
	const match = text.match(/^([^.!?]*[.!?])\s*([\s\S]*)$/);
	if (!match) return { lead: text, rest: '' };
	return { lead: match[1], rest: match[2] };
}

/** The label above the type-to-confirm box, when there is one. */
export function typedPrompt(intent: DeployIntent): string {
	// ⛔ SUPERSEDED, 2026-10-08 (U-23, ledger). This used to read "every
	// change is typed" and return `'Type'` even when `confirmLevel` graded
	// `none`/`notice` — the caller showed the field for every direction but
	// `same`. See `ChangeVersionModal.svelte`'s own `needsTypedConfirmation`
	// note: the field now appears ONLY at `typed`, so this function is never
	// called below that level any more and the early-return is dead code
	// kept only as a defensive default.
	if (confirmLevel(intent) !== 'typed') return 'Type';
	if (intent.custom) return 'This version is not in the release list. Type';
	// ⭐ A BUILD'S OWN FAILURE IS A THIRD CLAIM, DISTINCT FROM BOTH OF THESE.
	// (U-4, ledger, 2026-10-08) Checked before `rollback`/vouching below —
	// `knownFailedHere` can be true on a FORWARD redeploy of a build this
	// rollout already tried and failed, which is neither "nothing has
	// vouched for this" (something tried it and it failed — stronger than
	// silence) nor the rollback tier's "already ran here successfully".
	if (intent.knownFailedHere) {
		return `This build already failed here. Type`;
	}
	// ⭐ A ROLLBACK IS A DIFFERENT CLAIM. (B3, 2026-09-03) `production` now
	// reaches `typed` on a rollback too (see `confirmLevel`'s own note), and
	// "nothing has vouched for this build" is false of it: the build already
	// ran here successfully, which is the whole reason it is a safe place to
	// go back to. The prompt names the actual reason typing is required —
	// the TIER, not a claim about vouching that only ever applied to a
	// forward move.
	if (intent.direction === 'rollback') {
		return `This changes ${targetPhrase(intent)}. Type`;
	}
	return `Nothing has vouched for this build in ${targetPhrase(intent)}. Type`;
}

/**
 * THE BUTTON SAYS WHERE IT LANDS. The critique's exact charge was that the
 * modal *"never says production"* — so the primary does, and so does the
 * notice above it.
 *
 * ⛔ SUPERSEDED IN PART, 2026-10-08 (U-11, ledger — canonical vocabulary,
 * decided by the TL). A rollback confirm used to repeat the target
 * (`Roll back production`) — the dialog's own TITLE now carries that
 * ("Roll back production to 3f1ed09", `ChangeVersionModal`'s own
 * `dialogTitle`), so the confirm button is bare `Roll back`: the title names
 * where and to what, the button names the act. Forward deploy is
 * UNCHANGED — its title is "Deploy <build> to <environment>" too, but the
 * confirm button still repeats the target (`Deploy to production`) per the
 * same TL ruling, because `Deploy` alone reads as "deploy something,
 * unspecified" where `Roll back` alone does not (there is only ever one
 * place to roll back TO: back).
 */
export function deployActionLabel(intent: DeployIntent): string {
	// ⭐ ROUND 5 (squad-fleet, SPEC ruling "never 'production'") — see
	// `targetPhrase`'s own note, above: the real environment name, always.
	const where = intent.environment || null;
	if (intent.direction === 'rollback') return 'Roll back';
	// ⭐ `Deploy anyway`. (U-4, ledger, 2026-10-08, TL ruling.) A forward
	// redeploy of a build that already failed here is not an ordinary
	// `Deploy to <env>` — the button names the override, matching the
	// quiet/secondary weight the row already demotes it to (`+page.svelte`'s
	// `justFailed` branch) and the `typed` ceremony `confirmLevel` now
	// grades it. Checked before the retry/forward branches below so it wins
	// over both.
	if (intent.knownFailedHere) return 'Deploy anyway';
	// ONE VERB FROM BUTTON TO CONFIRM: the page's button says `Retry`, so the dialog's confirm does too. The target and the build are the
	// title's (`retryTitle`), exactly as a rollback's are.
	if (intent.direction === 'retry') return 'Retry';
	return where ? `Deploy to ${where}` : 'Deploy Now';
}

/** The Retry dialog's title (without its question mark): the build and where it lands, `Retry 1.4.0 in prod`. The same verb as the button. */
export function retryTitle(intent: DeployIntent, tag?: string | null): string {
	return ['Retry', tag, 'in', targetPhrase(intent)].filter(Boolean).join(' ');
}

/**
 * ⛔ `Rollback` PRE-SELECTED `history[1]`, WHICH IS NOT NECESSARILY OLDER.
 *
 * The critic pressed `Rollback` and got a modal headed **"Deploy 51b976a →
 * aa17645"** — a roll-FORWARD — under a checkbox captioned *"Pin Version —
 * Required for rollback"*. The direction logic downstream was right; the
 * button's pre-selection was wrong, so the two disagreed on one screen.
 *
 * A rollback target must be **older than what is running**, and this proves
 * it rather than assuming the history is monotonic:
 *
 * 1. the most recent version this rollout has ALREADY RUN that is provably
 *    older (by release-list position, else by build `created` time);
 * 2. failing that, the release directly below the running one in this
 *    rollout's own list — never deployed here, but unambiguously backwards;
 * 3. failing that, **null** — and the caller must not offer the button. A
 *    `Rollback` with nothing to roll back to is the label lying again.
 */
export type RollbackTarget = {
	tag: string;
	/** Display form (`getDisplayVersion`'s input shape). */
	version?: string;
	created?: string;
	/** `ran-here` when this environment has served it before. */
	basis: 'ran-here' | 'older-release';
};

function olderThan(
	rollout: Rollout | null | undefined,
	candidateTag: string,
	candidateCreated: string | undefined,
	currentTag: string,
	currentCreated: string | undefined
): boolean {
	const ci = releaseIndex(rollout, currentTag);
	const si = releaseIndex(rollout, candidateTag);
	if (ci !== -1 && si !== -1) return si < ci;
	if (candidateCreated && currentCreated) {
		const a = new Date(candidateCreated).getTime();
		const b = new Date(currentCreated).getTime();
		if (Number.isFinite(a) && Number.isFinite(b)) return a < b;
	}
	return false;
}

export function rollbackTarget(rollout: Rollout | null | undefined): RollbackTarget | null {
	const history = rollout?.status?.history ?? [];
	const current = history[0]?.version;
	const currentTag = current?.tag;
	if (!currentTag) return null;

	const seen = new Set<string>([currentTag]);
	for (let i = 1; i < history.length; i++) {
		const v = history[i]?.version;
		if (!v?.tag || seen.has(v.tag)) continue;
		seen.add(v.tag);
		if (olderThan(rollout, v.tag, v.created, currentTag, current?.created)) {
			return { tag: v.tag, version: v.version, created: v.created, basis: 'ran-here' };
		}
	}

	const releases = availableReleases(rollout) ?? [];
	const currentIdx = releaseIndex(rollout, currentTag);
	if (currentIdx > 0) {
		const r = releases[currentIdx - 1];
		return { tag: r.tag, version: r.version, created: r.created, basis: 'older-release' };
	}
	return null;
}
