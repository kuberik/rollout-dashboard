/**
 * BAKE CHECKS — what a bake looks like on screen, computed from the checks' own status (nothing is stored about a bake).
 *
 * Every clock, meter, wait and deadline comes from `evaluateMs` (`bake-evaluate.ts`, the mirror of rollout-controller `pkg/bake`) run over
 * each HealthCheck the Rollout selects, with the attempt's inputs:
 *  - cutoff = the later of the deploy time (`history[0].timestamp`) and `history[0].lastRetryTimestamp`;
 *  - scale = `spec.patches.bakePercent` when `history[0].version.patches` is set (the deployed release is a patch), else none;
 *  - a check with no `spec.bake` is judged by the Rollout's legacy `spec.bakeTime` (length) and `spec.deployTimeout` (timeout = bakeTime + deployTimeout, absolute).
 * A Pending check is waited for: its clock keeps running and its counted time stays; Unhealthy fails it.
 *
 * Fallbacks, kept: with no checks to read (an older controller, a Rollout without a selector, a list that has not loaded) the release
 * bake reads `spec.bakeTime` and the history entry's own fields; a Kruise stage with no `step-start` annotation reads the legacy
 * `step-N-bake-time` / `ready-at` annotations (the pipeline card does that, not this file).
 *
 * Pure: `now`, the rollout and the checks come in, a plain value comes out, so the rules are unit-tested (`bake-checks.test.ts`).
 */
import type { HealthCheck } from '../../types';
import { parseGoDuration } from '$lib/utils';
import { bakeElapsedMs, type BakeHoldFields } from '$lib/bake-hold';
import { evaluateMs, healthyMs, specMs, statusMs, type BakeResult, type BakeSpecMs, type ReaderMs } from './bake-evaluate';

/** the slice of a Rollout this module reads (a full `Rollout` fits) */
export type BakeRollout = {
	metadata?: { namespace?: string | null; name?: string | null } | null;
	spec?: { bakeTime?: string | null; deployTimeout?: string | null; patches?: { bakePercent?: number | null } | null } | null;
	status?: {
		history?:
			| ({
					/** the deployment (unique, auto-incrementing); with `attempt` it identifies a try */
					id?: number | null;
					/** the tries of THIS deployment: 1 at the deploy, +1 per retry (not a running count across deployments) */
					attempt?: number | null;
					timestamp?: string | null;
					lastRetryTimestamp?: string | null;
					bakeStartTime?: string | null;
					bakeEndTime?: string | null;
					version?: { patches?: string | null } | null;
			  } & BakeHoldFields)[]
			| null;
	} | null;
};

const ms = (d: string | null | undefined) => (d ? parseGoDuration(d) : 0);
const at = (s: string | null | undefined) => (s ? Date.parse(s) : NaN);

/** the try being baked, `<deployment>.<attempt>` (history[0].id and history[0].attempt: the attempt counts the tries of that deployment, so it
 *  takes both to name a try); "0.0" for a Rollout that predates the counter. The form the step gate writes into its annotations. */
export function currentAttempt(r: BakeRollout | null | undefined): string {
	const h = r?.status?.history?.[0];
	return `${h?.id ?? 0}.${h?.attempt ?? 0}`;
}

/** the Rollout as a reader of its checks: null without a namespaced name or an attempt */
export function readerOf(r: BakeRollout | null | undefined): ReaderMs | null {
	const h = r?.status?.history?.[0];
	if (!r?.metadata?.name || !h?.attempt) return null;
	return { namespace: r.metadata.namespace ?? '', name: r.metadata.name, deploymentId: h.id ?? 0, attempt: h.attempt };
}

/** when the attempt being baked began: the later of the deploy and the last retry; null with no history */
export function bakeCutoffMs(r: BakeRollout | null | undefined): number | null {
	const h = r?.status?.history?.[0];
	const t = [at(h?.timestamp), at(h?.lastRetryTimestamp)].filter(Number.isFinite);
	return t.length ? Math.max(...t) : null;
}

/** `spec.patches.bakePercent` when the deployed release is a patch (`history[0].version.patches`), else null */
export function bakePercent(r: BakeRollout | null | undefined): number | null {
	const h = r?.status?.history?.[0];
	const p = r?.spec?.patches?.bakePercent;
	return h?.version?.patches && p != null && p > 0 ? p : null;
}

/**
 * what a check with no `spec.bake` is judged by: the Rollout's legacy bakeTime and deployTimeout; null when it has neither. The timeout is
 * absolute from the attempt's start, and deployTimeout was the time allowed for the bake to start, so it maps to bakeTime + deployTimeout
 * (as in the controller's `bakeSpecFor`).
 */
export function legacyCheckSpec(r: BakeRollout | null | undefined): BakeSpecMs | null {
	const time = ms(r?.spec?.bakeTime);
	const limit = ms(r?.spec?.deployTimeout);
	if (!(time > 0) && !(limit > 0)) return null;
	return { time: time > 0 ? time : null, timeout: limit > 0 ? limit + (time > 0 ? time : 0) : null };
}

export type CheckPhase = 'Waiting' | 'Baking' | 'Baked' | 'Failed';

/** one check's bake, for one attempt */
export type CheckBake = {
	/** `namespace/name` */
	check: string;
	name: string;
	phase: CheckPhase;
	result: BakeResult;
	/** the bake length after scaling; 0: no timer */
	totalMs: number;
	/** Healthy time counted so far: a Pending check keeps the figure it had; a Baked check is whole */
	elapsedMs: number;
	/** `totalMs - elapsedMs`, 0 once Baked */
	leftMs: number;
	/** 0..1 */
	fraction: number;
	/** the clock has run on this attempt */
	started: boolean;
	/** Failed: Unhealthy or TimedOut */
	failure: string | null;
	/** while waiting for the first Healthy with a timeout: time until it fails the bake */
	startLeftMs: number | null;
	/** the check observes nothing (`BakeResult.notApplicable`): drawn "Nothing to check"; a Rollout skips it, the step gate does not count it */
	notApplicable: boolean;
};

const keyOf = (hc: HealthCheck) => `${hc.metadata?.namespace ?? ''}/${hc.metadata?.name ?? ''}`;

/** one check's bake from its own status. `spec` overrides the check's `spec.bake` (the Kruise gate's own rule has no legacy fallback). */
export function bakeOfCheck(hc: HealthCheck, cutoffMs: number, percent: number | null, now: Date, spec?: BakeSpecMs | null, reader?: ReaderMs | null): CheckBake {
	const st = statusMs(hc);
	const sp = spec === undefined ? specMs(hc.spec?.bake) : spec;
	const nowMs = now.getTime();
	const result = evaluateMs(st, sp, cutoffMs, percent, nowMs, reader);
	const totalMs = result.lengthMs;
	const phase: CheckPhase = result.failed ? 'Failed' : result.baked ? 'Baked' : result.reason === 'Baking' ? 'Baking' : 'Waiting';
	// a check counts while it is fresh and Healthy; a Pending one that had been Healthy on this attempt is waited for and its clock keeps running;
	// anything else has counted nothing
	// healthySince of a previous release (before the cutoff), or a reading that is not fresh, counts nothing: the controller throws it away when the join lands
	const counting = phase === 'Baking' || phase === 'Baked' || (phase === 'Waiting' && st.status === 'Pending' && st.healthySince != null && st.healthySince > cutoffMs && st.lastEvaluatedTime != null && st.lastEvaluatedTime > cutoffMs);
	const elapsedMs = phase === 'Baked' ? totalMs : counting ? Math.min(totalMs, healthyMs(st, cutoffMs, nowMs)) : 0;
	return {
		check: keyOf(hc),
		name: hc.metadata?.name ?? '',
		phase,
		result,
		totalMs,
		elapsedMs,
		leftMs: phase === 'Baked' ? 0 : totalMs - elapsedMs,
		fraction: totalMs > 0 ? Math.max(0, Math.min(1, elapsedMs / totalMs)) : phase === 'Baked' ? 1 : 0,
		started: counting,
		failure: result.failed ? result.reason : null,
		startLeftMs: phase === 'Waiting' && (sp?.timeout ?? 0) > 0 ? result.remainingMs : null,
		notApplicable: result.notApplicable
	};
}

/** the bake of one check of this Rollout's current attempt; null when the Rollout has no history to take a cutoff from */
export function checkBake(r: BakeRollout | null | undefined, hc: HealthCheck, now: Date): CheckBake | null {
	const cutoff = bakeCutoffMs(r);
	if (cutoff == null) return null;
	return bakeOfCheck(hc, cutoff, bakePercent(r), now, hc.spec?.bake ? undefined : legacyCheckSpec(r), readerOf(r));
}

/** every check of the attempt */
export function checkBakes(r: BakeRollout | null | undefined, checks: readonly HealthCheck[] | null | undefined, now: Date): CheckBake[] {
	return (checks ?? []).flatMap((hc) => {
		const b = checkBake(r, hc, now);
		return b ? [b] : [];
	});
}

export type BakeSummaryPhase = 'waiting' | 'baking' | 'baked' | 'failed';

export type BakeSummary = {
	/** `checks`: the selected checks judged by the bake rule; `legacy`: `spec.bakeTime` and the entry's own fields */
	source: 'checks' | 'legacy';
	phase: BakeSummaryPhase;
	/** the longest bake the checks ask for (0: no timer) */
	totalMs: number;
	elapsedMs: number;
	/** time left on the check that finishes last; null when there is no clock to read (legacy and not started) */
	leftMs: number | null;
	fraction: number;
	/** the checks behind it (empty on legacy) */
	checks: CheckBake[];
};

function summarize(checks: CheckBake[]): BakeSummary | null {
	if (checks.length === 0) return null;
	const phase: BakeSummaryPhase = checks.some((c) => c.phase === 'Failed')
		? 'failed'
		: checks.every((c) => c.phase === 'Baked')
			? 'baked'
			: checks.some((c) => c.phase === 'Baking')
				? 'baking'
				: 'waiting';
	const totalMs = Math.max(0, ...checks.map((c) => c.totalMs));
	// the check that finishes last sets the pace: parallel checks bake together, so the slowest one is "how long left"
	const pending = checks.filter((c) => c.phase !== 'Baked' && c.totalMs > 0);
	const lead = pending.length ? pending.reduce((a, b) => (b.leftMs > a.leftMs ? b : a)) : null;
	return {
		source: 'checks',
		phase,
		totalMs,
		elapsedMs: lead ? lead.elapsedMs : totalMs,
		leftMs: lead ? lead.leftMs : 0,
		fraction: lead ? lead.fraction : phase === 'baked' ? 1 : 0,
		checks
	};
}

/**
 * The release bake: the slowest of the selected checks, else the legacy clock (`bakeStartTime` / `spec.bakeTime`) when there are no
 * checks to read. null when neither has anything to say.
 */
export function releaseBake(r: BakeRollout | null | undefined, checks: readonly HealthCheck[] | null | undefined, now: Date): BakeSummary | null {
	// the Rollout skips a check that observes nothing (it counts as satisfied); the step gate does not (`stageBake`)
	const skipped = (b: CheckBake): CheckBake => (b.notApplicable ? { ...b, phase: 'Baked', totalMs: 0, elapsedMs: 0, leftMs: 0, fraction: 1, started: true } : b);
	const sum = summarize(checkBakes(r, checks, now).map(skipped));
	if (sum) {
		// a failed bake ends: its clock stops where the controller stopped it (the entry's own start and end), not at the check's reading
		const h = r?.status?.history?.[0];
		if (sum.phase === 'failed' && h?.bakeStartTime && h.bakeEndTime) {
			const counted = Math.max(0, at(h.bakeEndTime) - at(h.bakeStartTime));
			if (Number.isFinite(counted)) {
				const total = sum.totalMs;
				return { ...sum, elapsedMs: counted, leftMs: Math.max(0, total - counted), fraction: total > 0 ? Math.min(1, counted / total) : 0 };
			}
		}
		return sum;
	}
	return legacyBake(r, now);
}

function legacyBake(r: BakeRollout | null | undefined, now: Date): BakeSummary | null {
	const totalMs = ms(r?.spec?.bakeTime);
	if (!(totalMs > 0)) return null;
	const head = r?.status?.history?.[0];
	const started = !!head?.bakeStartTime && Number.isFinite(at(head.bakeStartTime));
	const elapsedMs = started ? bakeElapsedMs(head, now) : 0;
	return {
		source: 'legacy',
		phase: started ? 'baking' : 'waiting',
		totalMs,
		elapsedMs,
		leftMs: started ? totalMs - elapsedMs : null,
		fraction: Math.max(0, Math.min(1, elapsedMs / totalMs)),
		checks: []
	};
}

/** `internal.rollout.kuberik.io/step-start` on the Kruise Rollout: `<revision>/<deployment>.<attempt>/<step>@<time>`, written by the step gate when it first sees the step paused */
export const STEP_START_ANNOTATION = 'internal.rollout.kuberik.io/step-start';
/** `internal.rollout.kuberik.io/bake-percent` on the Kruise Rollout: `<revision>@<percent>`, the patch scale the gate latched for the canary revision (0: not scaled) */
export const BAKE_PERCENT_ANNOTATION = 'internal.rollout.kuberik.io/bake-percent';

export type StepStart = { revision: string; /** `<deployment>.<attempt>`, as `currentAttempt` */ attempt: string; step: number; seenAt: string };

export function parseStepStart(value: string | null | undefined): StepStart | null {
	if (!value) return null;
	const k = value.lastIndexOf('@');
	if (k < 0) return null;
	const seenAt = value.slice(k + 1);
	const p = value.slice(0, k).split('/');
	if (p.length < 3 || !Number.isFinite(Date.parse(seenAt))) return null;
	const step = Number(p[p.length - 1]);
	const attempt = p[p.length - 2];
	if (!Number.isInteger(step) || !/^\d+\.\d+$/.test(attempt)) return null;
	return { revision: p.slice(0, -2).join('/'), attempt, step, seenAt };
}

/** the scale the gate latched for a canary revision: the annotation's percent, null when unscaled, absent, or latched for another revision */
export function parseLatchedPercent(value: string | null | undefined, revision?: string | null): number | null {
	if (!value) return null;
	const k = value.lastIndexOf('@');
	if (k < 0) return null;
	if (revision && value.slice(0, k) !== revision) return null;
	const n = Number(value.slice(k + 1));
	return Number.isInteger(n) && n > 0 && n < 100 ? n : null;
}

export type StageBake = BakeSummary & {
	/** the gate's condition on the checks holds: every gating check is Baked (the tests are drawn by the card itself) */
	ready: boolean;
};

/** a check that is a candidate to gate a Kruise step: generated by a ResourceHealthCheck */
const fromResourceHealthCheck = (hc: HealthCheck) => hc.spec?.sourceRef?.kind === 'ResourceHealthCheck';

/** what the ResourceHealthCheck generator stamps on the HealthCheck it makes: the Kind of its target, and the Kruise batch its selector names */
export const TARGET_KIND_LABEL = 'resource.healthcheck.kuberik.com/target-kind';
export const TARGET_BATCH_LABEL = 'resource.healthcheck.kuberik.com/batch-id';

type LabelSelectorJson = { matchLabels?: Record<string, string>; matchExpressions?: { key: string; operator: string; values?: string[] }[] };

/** Kubernetes label-selector matching (matchLabels and matchExpressions) */
export function selectorMatches(labels: Record<string, string> | undefined, sel: LabelSelectorJson): boolean {
	const l = labels ?? {};
	for (const [k, v] of Object.entries(sel.matchLabels ?? {})) if (l[k] !== v) return false;
	for (const e of sel.matchExpressions ?? []) {
		const has = e.key in l;
		const vals = e.values ?? [];
		if (e.operator === 'In' && !(has && vals.includes(l[e.key]))) return false;
		if (e.operator === 'NotIn' && has && vals.includes(l[e.key])) return false;
		if (e.operator === 'Exists' && !has) return false;
		if (e.operator === 'DoesNotExist' && has) return false;
	}
	return true;
}

/** the label openkruise-controller puts on the objects it generates for a `RolloutStepCheck`: the Kruise Rollout the check gates */
export const STEP_CHECK_ROLLOUT_LABEL = 'rollout.kuberik.io/step-check-rollout';

/** the selector (JSON, as the annotation's) that picks the checks generated for the RolloutStepChecks of one Kruise Rollout */
export const stepCheckRolloutSelector = (kruiseRolloutName: string): string => JSON.stringify({ matchLabels: { [STEP_CHECK_ROLLOUT_LABEL]: kruiseRolloutName } });

/**
 * the checks generated for the RolloutStepChecks of one Kruise Rollout, out of `fetched` (the checks the page asked for with
 * `stepCheckRolloutSelector`). They gate the step of their batch, with the pod checks the kuberik Rollout selects: `stageBake` takes the union.
 */
export function generatedStepChecks(fetched: readonly HealthCheck[] | null | undefined, kruiseRolloutName: string | null | undefined): HealthCheck[] {
	return kruiseRolloutName ? (fetched ?? []).filter((hc) => hc.metadata?.labels?.[STEP_CHECK_ROLLOUT_LABEL] === kruiseRolloutName) : [];
}

/** the union of two lists of checks by namespace/name (the first wins) */
export function mergeChecks(a: readonly HealthCheck[], b: readonly HealthCheck[]): HealthCheck[] {
	const seen = new Set(a.map(keyOf));
	return [...a, ...b.filter((hc) => !seen.has(keyOf(hc)))];
}

/** `internal.rollout.kuberik.io/step-continued` on the Kruise Rollout, same form as step-start: when the gate let a step continue (the next step's scale-up begins then) */
export const STEP_CONTINUED_ANNOTATION = 'internal.rollout.kuberik.io/step-continued';

/**
 * The cutoff of step N, as the gate computes it: when the step's scale-up began. That is the gate's record of when it let step N-1 continue
 * (`step-continued`, for the same revision and attempt), or, for step 1 or when that record is missing, when it first saw the step
 * (`step-start`). null when step-start is not a time.
 */
export function stageCutoff(stepSeenAt: string | null | undefined, continued: StepStart | null | undefined, started: StepStart | null | undefined): string | null {
	const seen = at(stepSeenAt);
	if (!Number.isFinite(seen)) return null;
	if (continued && started && continued.step === started.step - 1 && continued.attempt === started.attempt && continued.revision === started.revision) {
		const c = at(continued.seenAt);
		if (Number.isFinite(c) && c < seen) return continued.seenAt;
	}
	return stepSeenAt as string;
}

/**
 * The bake of the current canary stage, mirroring the step gate's rule (openkruise-controller `reconcileFromChecks`): the cutoff is when the
 * step's scale-up began (`stageCutoff`), the scale is the gate's latched `bake-percent`, the length is the check's own `spec.bake` (no
 * legacy fallback in the gate), and the step continues when every gating check is Baked.
 *
 * WHICH checks gate step N: the pod checks (a ResourceHealthCheck whose target is `kind: Pod`; the generator stamps the kind
 * `TARGET_KIND_LABEL` and the batch `TARGET_BATCH_LABEL` on the HealthCheck) that name batch N: the generated checks of the Kruise Rollout's
 * RolloutStepChecks and the ones the kuberik Rollout selects. A check that names another batch, or none, gates no step. An empty check
 * (`notApplicable`) is not Baked: the step waits for it. A check made before the label existed falls back to its sourceRef: a ResourceHealthCheck-made check
 * counts once it is not Waiting (a pod check is Healthy, Pending after having been Healthy, or failed after the gate saw the step, a Deployment-level one stays Pending
 * while Kruise holds the Deployment). A traffic-only step never has a figure (as in the gate).
 *
 * `reader`: the kuberik Rollout as the gate reads it: a check whose `observedRollouts` entry for it equals its current (deployment, attempt)
 * is fresh even when its `lastEvaluatedTime` is not after the step began, as in the gate.
 *
 * null with no gating check or no cutoff.
 */
export function stageBake(checks: readonly HealthCheck[] | null | undefined, stepSeenAt: string | null | undefined, percent: number | null, now: Date, step?: number | null, reader?: ReaderMs | null): StageBake | null {
	const seen = at(stepSeenAt);
	if (!Number.isFinite(seen)) return null;
	const all = checks ?? [];
	// the gate's sources: generated checks and the pod checks the Rollout selects, each only for the batch it names (no batch: no step)
	const labelled = all.filter((hc) => hc.metadata?.labels?.[TARGET_KIND_LABEL] !== undefined);
	const pods = labelled.filter((hc) => hc.metadata?.labels?.[TARGET_KIND_LABEL] === 'Pod' && (hc.spec?.class == null || hc.spec.class === 'kstatus') && step != null && hc.metadata?.labels?.[TARGET_BATCH_LABEL] === String(step));
	const legacy = all.filter((hc) => hc.metadata?.labels?.[TARGET_KIND_LABEL] === undefined && fromResourceHealthCheck(hc));
	const gating = [...pods.map((hc) => bakeOfCheck(hc, seen, percent, now, undefined, reader)), ...legacy.map((hc) => bakeOfCheck(hc, seen, percent, now, undefined, reader)).filter((b) => b.started || b.phase !== 'Waiting')];
	const sum = summarize(gating);
	if (!sum) return null;
	return { ...sum, ready: sum.phase === 'baked' };
}

/** one line of a failed check's record: the check, why, and the provider's own sentence */
export type CheckFailure = { check: string; reason: string; message: string };

const REASON: Record<string, string> = {
	TimedOut: 'did not finish its bake in time',
	Unhealthy: 'unhealthy'
};
export const failureWord = (reason: string | null | undefined): string => (reason ? (REASON[reason] ?? reason.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()) : 'failed');

/** the checks that failed the bake of this attempt, each with why and the provider's own message */
export function bakeFailures(r: BakeRollout | null | undefined, checks: readonly HealthCheck[] | null | undefined, now: Date): CheckFailure[] {
	const failed = new Map(checkBakes(r, checks, now).filter((b) => b.phase === 'Failed').map((b) => [b.check, b]));
	return (checks ?? []).flatMap((hc) => {
		const b = failed.get(keyOf(hc));
		return b ? [{ check: b.name, reason: failureWord(b.failure), message: hc.status?.message ?? '' }] : [];
	});
}

/** true when there are checks to read: then they, not `spec.bakeTime` or `spec.deployTimeout`, answer clocks and deadlines */
export const hasChecks = (checks: readonly HealthCheck[] | null | undefined): boolean => (checks ?? []).length > 0;

/**
 * Time left before a release that has not started its bake is failed for never getting healthy: the soonest timeout deadline over the
 * checks still waiting for their first Healthy reading (a check without `spec.bake` takes `spec.deployTimeout`). null when none has a limit.
 */
export function deployLeftMs(r: BakeRollout | null | undefined, checks: readonly HealthCheck[] | null | undefined, now: Date): number | null {
	const lefts = checkBakes(r, checks, now).flatMap((b) => (b.startLeftMs != null ? [b.startLeftMs] : []));
	return lefts.length ? Math.min(...lefts) : null;
}
