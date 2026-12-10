// Pipeline-stage derivation shared between the rollouts list (compact
// glyph) and any future component that needs a structured view of a
// kuberik Rollout's deployment pipeline. Mirrors the logic in
// `DeploymentPipelineCard.svelte` so both surfaces stay in sync — keep
// changes here and there together.

import { categorizeFailure } from '$lib/utils';
import { sourceDashboardURL } from '$lib/source-dashboard';
import type { Rollout, Kustomization, KruiseRollout, HelmRelease } from '../types';

export type StageState = 'done' | 'active' | 'fail' | 'cancelled' | 'pending';

export type PipelineTrack = {
	name: string;
	stages: StageState[];
};

export type PipelineSummary = {
	// One track per KruiseRollout. Multiple tracks run in parallel; render
	// them as stacked rows in the glyph so the eye doesn't read step 4 of
	// track B as following step 3 of track A.
	tracks: PipelineTrack[];
	// The trailing kuberik-level bake cell. Only flips out of `pending`
	// once every track is completed — matches the controller's behaviour.
	bake: StageState;
};

const SUBSTITUTE_FROM_RE = /^rollout\.kuberik\.com\/substitute\.[^/]+\.from$/;
// The same opt-in on a HelmRelease: `values.<dot.path>.from`, `chart-version.from`, or the read-only `rollout` annotation.
const HELM_FROM_RE = /^rollout\.kuberik\.com\/(values\..+\.from|chart-version\.from|rollout)$/;

// Find every KruiseRollout that belongs to a given kuberik Rollout. Walks
// the Kustomizations in the same namespace, picks those whose
// `rollout.kuberik.com/substitute.*.from` annotations name this rollout,
// and reads their inventory entries for `rollouts.kruise.io/_/Rollout` IDs.
// HelmReleases (`helmReleases`, optional: the rollout detail payload carries
// them, the fleet list does not yet) are scanned the same way through their
// own `status.inventory` (Flux 2.8+), linked by the HelmRelease annotations.
// In multi-cluster fanout the hub merges resources from every spoke into one
// list, so match by source-cluster annotation too — otherwise a KR with the
// same ns+name on another cluster gets picked up as a phantom extra track.
export function kruiseRolloutsForRollout(
	rollout: Rollout,
	kustomizations: Kustomization[],
	kruiseRollouts: KruiseRollout[],
	helmReleases: HelmRelease[] = []
): KruiseRollout[] {
	const ns = rollout.metadata?.namespace;
	const name = rollout.metadata?.name;
	if (!ns || !name) return [];
	const rolloutSource = sourceDashboardURL(rollout);

	const ids = new Set<string>();
	for (const k of kustomizations) {
		if (k.metadata?.namespace !== ns) continue;
		if (sourceDashboardURL(k) !== rolloutSource) continue;
		const annotations = k.metadata?.annotations || {};
		const linked = Object.entries(annotations).some(
			([key, value]) => SUBSTITUTE_FROM_RE.test(key) && value === name
		);
		if (!linked) continue;
		const entries = (k as any).status?.inventory?.entries ?? [];
		for (const e of entries) {
			if (typeof e?.id !== 'string') continue;
			if (e.id.endsWith('_rollouts.kruise.io_Rollout')) ids.add(e.id);
		}
	}
	for (const h of helmReleases) {
		if (h.metadata?.namespace !== ns) continue;
		// a HelmRelease inside one rollout payload is not source-stamped; one that is stamped must come from the rollout's cluster
		const hs = sourceDashboardURL(h as never);
		if (hs && hs !== rolloutSource) continue;
		const annotations = h.metadata?.annotations || {};
		const linked = Object.entries(annotations).some(([key, value]) => HELM_FROM_RE.test(key) && value === name);
		if (!linked) continue;
		for (const e of h.status?.inventory?.entries ?? []) {
			if (typeof e?.id !== 'string') continue;
			if (e.id.endsWith('_rollouts.kruise.io_Rollout')) ids.add(e.id);
		}
	}
	if (ids.size === 0) return [];

	const out: KruiseRollout[] = [];
	for (const kr of kruiseRollouts) {
		const krNs = kr.metadata?.namespace;
		const krName = kr.metadata?.name;
		if (!krNs || !krName) continue;
		if (sourceDashboardURL(kr) !== rolloutSource) continue;
		if (ids.has(`${krNs}_${krName}_rollouts.kruise.io_Rollout`)) out.push(kr);
	}
	return out;
}

/**
 * QA #5 (2026-11-09): right after Deploy the KruiseRollout still carries the
 * PREVIOUS deploy's canaryStatus (e.g. step 4/4 Completed) until kruise
 * starts the new rollout, so the pipeline read "4/5 done" while the canary
 * was at step 1. A KruiseRollout whose last status update is OLDER than the
 * current history entry's start, while that entry is still `Deploying`, has
 * not begun this deploy: none of its steps count. Shared by the list glyph
 * (`derivePipeline`) and the detail card (the page neutralises the same KRs
 * through this predicate) so both always agree.
 */
export function kruiseStatusIsPreviousDeploy(
	kr: KruiseRollout,
	rollout: Pick<Rollout, 'status'> | null | undefined
): boolean {
	const head = rollout?.status?.history?.[0];
	if (!head || head.bakeStatus !== 'Deploying' || !head.timestamp) return false;
	const updated = (kr.status as any)?.canaryStatus?.lastUpdateTime;
	if (!updated) return false;
	const u = Date.parse(updated);
	const t = Date.parse(head.timestamp as unknown as string);
	return Number.isFinite(u) && Number.isFinite(t) && u < t;
}

/** the RolloutTest fields `stepPausedOf` reads: which KruiseRollout and canary step it tests, and how far it got */
export type StepTest = { metadata?: { namespace?: string }; spec?: { rolloutName?: string; stepIndex?: number }; status?: { phase?: string } };

const TEST_DONE = new Set(['Succeeded', 'Failed', 'Skipped']);
/** a `pause: {}` step that a RolloutTest owns (same namespace, spec.rolloutName = the KruiseRollout, spec.stepIndex = the step) and whose test
 *  is still queued or running: the rollout-controller resumes the step itself once the test passes, so it waits on the test, not on a person.
 *  A step still paused after its test finished (or one no test owns) is a real pause. */
export function stepWaitsOnTest(kr: KruiseRollout, tests: readonly StepTest[] | null | undefined): boolean {
	const step = (kr.status as { canaryStatus?: { currentStepIndex?: number } } | undefined)?.canaryStatus?.currentStepIndex;
	const ns = kr.metadata?.namespace;
	return !!tests?.some((t) => t.spec?.rolloutName === kr.metadata?.name && (t.metadata?.namespace ?? ns) === ns && t.spec?.stepIndex === step && !TEST_DONE.has(t.status?.phase ?? ''));
}

/** a canary step of THIS deploy waits for a person: the KruiseRollout's current step is `StepPaused` while the rollout is still Deploying (a status left by the previous deploy does not count),
 *  and no RolloutTest owns that step (a test's step is paused until the test passes: that is the deploy testing, not a pause; `stepWaitsOnTest`). The product's own word for it is "Paused". */
export function stepPausedOf(rollout: Rollout | null | undefined, krs: readonly KruiseRollout[], tests?: readonly StepTest[] | null): boolean {
	if (!rollout || rollout.status?.history?.[0]?.bakeStatus !== 'Deploying') return false;
	return krs.some((kr) => !kruiseStatusIsPreviousDeploy(kr, rollout) && (kr.status as { canaryStatus?: { currentStepState?: string } } | undefined)?.canaryStatus?.currentStepState === 'StepPaused' && !stepWaitsOnTest(kr, tests));
}

// Derive the per-step state of a single KruiseRollout — same conditions
// DeploymentPipelineCard.svelte uses.
function trackStagesForKR(kr: KruiseRollout, rollout?: Rollout): StageState[] {
	if (rollout && kruiseStatusIsPreviousDeploy(kr, rollout)) {
		return ((kr.spec as any)?.strategy?.canary?.steps ?? []).map((): StageState => 'pending');
	}
	const steps = (kr.spec as any)?.strategy?.canary?.steps ?? [];
	const currentStepIndex = (kr.status as any)?.canaryStatus?.currentStepIndex;
	const currentStepState = (kr.status as any)?.canaryStatus?.currentStepState;
	const conditions: any[] = (kr.status as any)?.conditions ?? [];
	const isStalled = conditions.some((c) => c.type === 'Stalled' && c.status === 'True');
	const isBakeFailed = conditions.some(
		(c) => c.type === 'KuberikBakeHealthy' && c.status === 'False'
	);
	const isCompleted = currentStepState === 'Completed';

	const out: StageState[] = [];
	for (let i = 0; i < steps.length; i++) {
		const stepNum = i + 1;
		const isCurrent = currentStepIndex === stepNum;
		const isPast =
			isCompleted || (currentStepIndex !== undefined && stepNum < currentStepIndex);
		if (isPast) out.push('done');
		else if (isCurrent && (isStalled || isBakeFailed)) out.push('fail');
		else if (isCurrent) out.push('active');
		else out.push('pending');
	}
	return out;
}

// Has this single KruiseRollout finished all of its canary steps?
function isKrCompleted(kr: KruiseRollout, rollout?: Rollout): boolean {
	if (rollout && kruiseStatusIsPreviousDeploy(kr, rollout)) return false;
	const currentStepState = (kr.status as any)?.canaryStatus?.currentStepState;
	return currentStepState === 'Completed';
}

// Build the structured pipeline summary for a kuberik Rollout, given the
// KruiseRollouts that drive it. The bake cell only goes "active"/"done"/
// "fail" once every track is completed — same gating as the detail page.
// When no KruiseRollouts are linked (no openkruise canary in use, or data
// not yet propagated), produce a single-stage "deploy" track so the glyph
// renders as deploy + bake — mirroring the detail page's Started + Bake.
export function derivePipeline(rollout: Rollout, krs: KruiseRollout[]): PipelineSummary {
	const bakeStatus = rollout.status?.history?.[0]?.bakeStatus || 'None';

	if (krs.length === 0) {
		const [deploy, bake] = deployBakeStates(rollout);
		return { tracks: [{ name: '', stages: [deploy] }], bake };
	}

	const allStagesDone = krs.every((kr) => isKrCompleted(kr, rollout));
	let bake: StageState = 'pending';
	if (allStagesDone) {
		if (bakeStatus === 'Succeeded') bake = 'done';
		else if (bakeStatus === 'Failed') bake = 'fail';
		else if (bakeStatus === 'InProgress') bake = 'active';
		else if (bakeStatus === 'Deploying') bake = 'active';
		else if (bakeStatus === 'Cancelled') bake = 'cancelled';
	}

	const tracks: PipelineTrack[] = krs.map((kr) => ({
		name: kr.metadata?.name ?? '',
		stages: trackStagesForKR(kr, rollout)
	}));

	return { tracks, bake };
}

// Derive (deploy, bake) cell states for a rollout without a KruiseRollout
// pipeline. test/image failures fall on deploy; gate/healthcheck/timeout
// failures fall on bake — matches where the rollout controller marks the
// stage failed.
function deployBakeStates(rollout: Rollout): [StageState, StageState] {
	const latest = rollout.status?.history?.[0];
	const status = latest?.bakeStatus || 'None';
	if (status === 'Succeeded') return ['done', 'done'];
	if (status === 'InProgress') return ['done', 'active'];
	if (status === 'Deploying') return ['active', 'pending'];
	if (status === 'Cancelled') return ['done', 'cancelled'];
	if (status === 'Failed') {
		const cat = categorizeFailure(latest?.bakeStatusMessage);
		if (cat === 'test' || cat === 'image') return ['fail', 'pending'];
		return ['done', 'fail'];
	}
	return ['pending', 'pending'];
}

/**
 * QA round 2, A1/A2. The detail card read its KruiseRollouts from the `managed-resources` query while `/rollouts` read the SAME objects from the
 * fleet list; the list is patched by every KruiseRollout stream event, the managed-resources copy only on a throttled refetch, so during a
 * deploy the list said "Stage 2" while the detail sat on "Stage 1 pending". One current-stage fact: of two copies of the same KruiseRollout,
 * the one whose `canaryStatus.lastUpdateTime` is newer wins (ties keep the first).
 */
export function freshestKruise(a: KruiseRollout, b: KruiseRollout | null | undefined): KruiseRollout {
	if (!b) return a;
	const ta = Date.parse((a.status as any)?.canaryStatus?.lastUpdateTime ?? '') || 0;
	const tb = Date.parse((b.status as any)?.canaryStatus?.lastUpdateTime ?? '') || 0;
	return tb > ta ? b : a;
}
