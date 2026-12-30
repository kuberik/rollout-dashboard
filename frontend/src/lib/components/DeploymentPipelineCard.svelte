<svelte:options runes={true} />

<script lang="ts">
	import PipeMark from './PipeMark.svelte';
	import { stepRows, testsDetail, orderTests, type StepFacts } from '$lib/view-models/canary-step-status';
	import { watched, liveOpen } from '$lib/watched.svelte';
	import { untrack } from 'svelte';
	import Leaving from './Leaving.svelte';
	import StepDisc from './StepDisc.svelte';
	import { bakeElapsedMs } from '$lib/bake-hold';
	import { formatShortDuration } from '$lib/view-models/stage-advance';
	import StatusSpinner from './StatusSpinner.svelte';
	import { TONE, hueInk, hueSolid, type ToneHue } from '$lib/view-models/state-tone';
	import { smoothHeight } from '$lib/smooth-height';
	import { steadyHeight } from '$lib/steady-height';
	import { deployKey, isDeployInFlight, pipelineSlots } from '$lib/view-models/pipeline-card';
	import { canHover } from '$lib/can-hover.svelte';
	import { formatWhen } from '$lib/display-time';
	import { Modal, Spinner, Tooltip } from 'flowbite-svelte';
	import {
		CheckCircleSolid,
		ExclamationCircleSolid,
		ClockSolid,
		ClockArrowOutline,
		ClockOutline,
		PlaySolid,
		QuestionCircleOutline,
		UserSolid,
		CogSolid,
		ArrowUpRightFromSquareOutline,
		CircleMinusSolid,
		ArrowsRepeatOutline,
		RefreshOutline,
		TerminalOutline,
		ClipboardCheckOutline,
		ChartMixedOutline,
		LinkOutline,
		UndoOutline
	} from 'flowbite-svelte-icons';
	import {
		formatTimeAgo,
		formatTimeAgoCompact,
		getDisplayVersion,
		mergeTestLinks,
		extractDatadogInfoFromContainers
	} from '$lib/utils';
	import { now, nowSecond } from '$lib/stores/time';
	import { bakeFraction, fraction } from '$lib/view-models/check-progress';
	import StatusMark from './StatusMark.svelte';
	import { HEALTH_CHECKS_UNAVAILABLE, classifyCheck, deployWindowStart } from '$lib/view-models/health-witness';
	import FailedCheckLine from './FailedCheckLine.svelte';
	import { stageAdvance, type StageAdvance } from '$lib/view-models/stage-advance';
	import { releaseBake, stageBake, parseStepStart, parseLatchedPercent, bakePercent, STEP_START_ANNOTATION, STEP_CONTINUED_ANNOTATION, generatedStepChecks, mergeChecks, stageCutoff, BAKE_PERCENT_ANNOTATION, currentAttempt, readerOf, deployLeftMs, hasChecks, bakeFailures, type StageBake } from '$lib/view-models/bake-checks';
	import { stageWeight, stageSplitText, type StageWeight } from '$lib/view-models/stage-weight';
	import { href } from '$lib/paths';
	import type { Rollout, RolloutTest, HealthCheck, KruiseRollout } from '../../types';

	/**
	 * ⭐ THE TEST ROW'S ONE ICON LANGUAGE. (2026-09-13, site review.)
	 *
	 * The row used to print two: plain blue text for a team's own
	 * `link.*` annotations and a violet link carrying the Datadog brand mark
	 * for every derived one — the mark being a COLOUR asset (`#632CA6`, or
	 * white on dark) which `DatadogLogo`'s own trademark note forbids
	 * recolouring, so it can never join a monochrome row. It is gone from
	 * this row; the destination is named in the link's accessible name and
	 * tooltip instead, which is what a reader actually needs to know.
	 *
	 * The marks are the product's own: `TerminalOutline` is the mark the
	 * rollout's OWN Logs tab uses (`+layout.svelte`), so `Logs` here and
	 * `Logs` in the tab strip are one word with one glyph. `kind` comes from
	 * `mergeTestLinks`, i.e. from the label, so a hand-written `Logs` and a
	 * derived one are marked identically.
	 */
	const TEST_LINK_MARK = {
		logs: TerminalOutline,
		ci: ClipboardCheckOutline,
		trace: ChartMixedOutline,
		other: LinkOutline
	} as const;

	type ValidKruiseRollout = {
		rolloutResource: any;
		kruiseRollout: KruiseRollout;
		rolloutData: any;
		canarySteps: any[];
		isCompleted: boolean;
	};

	interface Props {
		rollout: Rollout;
		latestEntry: any;
		pipelineValidRollouts: ValidKruiseRollout[];
		pipelineValidTests: RolloutTest[];
		healthChecks: HealthCheck[];
		/** the checks generated for the Kruise Rollouts' RolloutStepChecks (fetched apart from `healthChecks`); null until loaded */
		stepHealthChecks?: HealthCheck[] | null;
		/** The health-checks load failed: the checks are unknown, never Healthy. */
		healthChecksUnavailable?: boolean;
		/** The health-checks list has not arrived yet: `[]` here is "not known", not "none". */
		healthChecksPending?: boolean;
		canUpdate: boolean;
		namespace: string;
		name: string;
		cluster?: string;
		/** ROLLBACK PREVIEW (`previewLine`): where an automatic rollback would go while this build bakes, when it would not go to the usual build. Reference region: the card's own rows (a hairline above, `px-4 py-3`, a 16px mark column like the step marks). Null draws nothing. */
		rollbackPreview?: string | null;
		onContinue: (kruiseRolloutName: string, kruiseRolloutNamespace: string) => void;
	}

	let {
		rollout,
		latestEntry,
		pipelineValidRollouts,
		pipelineValidTests,
		healthChecks,
		stepHealthChecks = null,
		healthChecksUnavailable = false,
		healthChecksPending = false,
		canUpdate,
		namespace,
		name,
		cluster,
		rollbackPreview = null,
		onContinue
	}: Props = $props();

	function parseDuration(duration: string): number {
		const match = duration.match(/^(\d+)([smhd])$/);
		if (!match) return 0;
		const value = parseInt(match[1]);
		const unit = match[2];
		switch (unit) {
			case 's': return value * 1000;
			case 'm': return value * 60 * 1000;
			case 'h': return value * 60 * 60 * 1000;
			case 'd': return value * 24 * 60 * 60 * 1000;
			default: return 0;
		}
	}

	type NodeStatus = 'done' | 'running' | 'paused' | 'failed' | 'pending' | 'held';

	type StageNode = {
		id: string;
		kind: 'started' | 'stage' | 'test' | 'bake';
		/** the quiet suffix after the name (a Test step's test name) */
		detail?: string;
		shortLabel: string;
		longLabel: string;
		/** Canary traffic share of a stage (`stageWeight`); undefined for non-canary steps and replica-only steps. */
		weight?: StageWeight;
		status: NodeStatus;
		statusLabel: string;
		krName?: string;
		krIndex?: number;
		stepIndex?: number;
		isActive: boolean;
		firstInGroup: boolean;
		lastInGroup: boolean;
		// If set, render a KR group header before this node. `index` / `total`
		// indicate this group's position among all parallel tracks.
		groupHeader?: { name: string; index: number; total: number };
		stageData?: {
			kr: ValidKruiseRollout;
			stepNum: number;
			isCurrentStep: boolean;
			isPastStep: boolean;
			isStepPaused: boolean;
			isStepReady: boolean;
			rolloutDone: boolean;
			rolloutRunning: boolean;
			rolloutFailed: boolean;
			bakeDone: boolean;
			bakingNow: boolean;
			stepTests: RolloutTest[];
			hasTests: boolean;
			allTestsSucceeded: boolean;
			stageTestsFailed: boolean;
			bakeFailed: boolean;
			waitingForBake: boolean;
			isLastStep: boolean;
			stageAllDone: boolean;
		};
	};

	let allStagesDone = $derived(
		pipelineValidRollouts.length === 0 || pipelineValidRollouts.every((kr) => kr.isCompleted)
	);
	let bakeIsDeploying = $derived(allStagesDone && latestEntry.bakeStatus === 'Deploying');
	// The tone of whatever is in flight: steps still rolling or a deploy going
	// out is `active` (blue); a finished rollout being checked is `progress`.
	// The same notion `steadyHeight` holds the card for: rows below only keep their slots while it is true.
	let deployInFlight = $derived(!allStagesDone || isDeployInFlight([latestEntry]));
	let inflightIsDeploy = $derived(!allStagesDone || latestEntry.bakeStatus === 'Deploying');
	let bakeIsInProgress = $derived(allStagesDone && latestEntry.bakeStatus === 'InProgress');
	/** whole minutes once there is one ("4m"), seconds below it ("40s"): a bake figure never reads "15m 0s" */
	const wholeSpan = (ms: number) => (ms >= 60_000 ? (ms % 60_000 === 0 ? `${ms / 60_000}m` : formatShortDuration(ms)) : `${Math.floor(ms / 1000)}s`);
	/** each check that failed the bake: check, why in words, the provider's sentence (a Rollout with no checks has the entry's bakeStatusMessage) */
	const rowRecords = $derived(bakeFailures(rollout, healthChecks, $now));
	let bakeIsSucceeded = $derived(allStagesDone && latestEntry.bakeStatus === 'Succeeded');
	let bakeIsFailed = $derived(allStagesDone && latestEntry.bakeStatus === 'Failed');
	let recordedFailedCheckNames = $derived<string[]>(
		((latestEntry?.failedHealthChecks ?? []) as Array<{ name?: string }>)
			.map((c) => c?.name ?? '')
			.filter(Boolean)
	);
	/* when the health card draws observation rows the grey message box would say the same fact twice; a failed bake whose checks are all Healthy again but errored in the window reads Recovered */
	const hcShowsRows = $derived(healthChecks.some((hc) => (hc.status?.observations ?? []).some((o) => o.healthy !== true) && hc.status?.status !== 'Healthy'));
	const hcRecoveredFailure = $derived(healthChecks.some((hc) => hc.status?.status === 'Healthy' && !!hc.status?.lastErrorTime));
	const hcCardShowsEvidence = $derived(hcShowsRows || hcRecoveredFailure);
	/** time left before the release is failed for never getting healthy: the soonest timeout deadline of a check still waiting for its first Healthy, else (no checks) `spec.deployTimeout` from the deploy; null when nothing limits it */
	const deployDeadline = $derived.by((): number | null => {
		if (hasChecks(healthChecks)) return deployLeftMs(rollout, healthChecks, $now);
		const t = rollout.spec?.deployTimeout;
		return t && latestEntry?.timestamp ? new Date(latestEntry.timestamp).getTime() + parseDuration(t) - $now.getTime() : null;
	});
	const anyRecovered = $derived(healthChecks.some((hc) => classifyCheck(hc, deployWindowStart(rollout)) === 'recovered'));
	let hasHCSelector = $derived(Boolean(rollout.spec?.healthCheckSelector));
	let allHCHealthy = $derived(
		healthChecks.length === 0 || healthChecks.every((hc) => hc.status?.status === 'Healthy')
	);
	let hcUnknown = $derived(healthChecksUnavailable || healthChecksPending);
	/** the failed head's checks are all OK again (at least one check exists to say so): the header dot draws the recovered ring */
	const headerRecovered = $derived(bakeIsFailed && healthChecks.length > 0 && allHCHealthy && !hcUnknown);
	let hasMultipleKRs = $derived(pipelineValidRollouts.length > 1);

	let nodes = $derived<StageNode[]>(
		(() => {
			const result: StageNode[] = [];

			result.push({
				id: 'started',
				kind: 'started',
				shortLabel: 'Started',
				longLabel: 'Deployment started',
				status: 'done',
				statusLabel: 'Triggered',
				isActive: false,
				firstInGroup: true,
				lastInGroup: true
			});

			for (const [krIdx, kr] of pipelineValidRollouts.entries()) {
				const krName = kr.kruiseRollout?.metadata?.name;
				for (const [stepIdx] of kr.canarySteps.entries()) {
					const stepNum = stepIdx + 1;
					const currentStepIndex = kr.rolloutData.currentStepIndex;
					const isKrCompleted = kr.isCompleted;
					const isKrStalled =
						kr.kruiseRollout?.status?.conditions?.some(
							(c) => c.type === 'Stalled' && c.status === 'True'
						) ?? false;
					// KuberikBakeHealthy=False is set by the stepgate when the kuberik Rollout's
					// bake period has failed. Unlike Stalled, it does not trigger kstatus retry
					// machinery — it is observability-only, so we check it explicitly here.
					const isKrBakeFailed =
						kr.kruiseRollout?.status?.conditions?.some(
							(c) => c.type === 'KuberikBakeHealthy' && c.status === 'False'
						) ?? false;
					const isCurrentStep = currentStepIndex === stepNum;
					const isPastStep =
						isKrCompleted || (currentStepIndex !== undefined && stepNum < currentStepIndex);
					const isStepPaused =
						isCurrentStep && kr.rolloutData.currentStepState === 'StepPaused';
					const isStepReady =
						isCurrentStep && kr.rolloutData.currentStepState === 'StepReady';
					const isStepRunning =
						isCurrentStep &&
						!isStepPaused &&
						!isStepReady &&
						kr.rolloutData.currentStepState !== 'Completed' &&
						!isKrStalled;
					const rolloutDone = isPastStep || (isCurrentStep && (isStepPaused || isStepReady));
					const rolloutRunning = isStepRunning;
					const rolloutFailed = isKrStalled && isCurrentStep && !isStepPaused;
					const bakeDone = isPastStep;
					const stepTests = pipelineValidTests.filter(
						(t) =>
							krName && t.spec?.rolloutName === krName && t.spec?.stepIndex === stepNum
					);
					const hasTests = stepTests.length > 0;
					const allTestsSucceeded =
						!hasTests ||
						stepTests.every((t) => ['Succeeded', 'Skipped'].includes(t.status?.phase ?? ''));
					const bakingNow =
						isCurrentStep && isStepPaused && allTestsSucceeded && !isKrStalled && !isKrBakeFailed;
					const stageTestsFailed =
						isCurrentStep && stepTests.some((t) => t.status?.phase === 'Failed');
					const bakeFailed =
						(isKrStalled || isKrBakeFailed) && isCurrentStep && isStepPaused && !stageTestsFailed;
					const waitingForBake = isCurrentStep && isStepReady;
					const isLastStep = stepIdx === kr.canarySteps.length - 1;
					const stageAllDone =
						rolloutDone && allTestsSucceeded && !bakingNow && !waitingForBake && !bakeFailed;

					const facts: StepFacts = {
						isPastStep, isCurrentStep, isStepPaused, isStepReady, rolloutFailed, stageTestsFailed, bakeFailed, bakingNow,
						waitingForBake, stageAllDone, hasTests, isLastStep, allTestsSucceeded,
						testPhases: stepTests.map((t) => t.status?.phase ?? '')
					};
					const rows = stepRows(facts);
					const status: NodeStatus = rows.stage.status;
					const statusLabel = rows.stage.label;

					const weight = stageWeight(kr.canarySteps[stepIdx]);
					const isFirstInKr = stepIdx === 0;
					const isLastInKr = stepIdx === kr.canarySteps.length - 1;

					result.push({
						id: `stage-${krIdx}-${stepIdx}`,
						kind: 'stage',
						shortLabel: `Stage ${stepNum}`,
						longLabel: `Stage ${stepNum}`,
						weight: weight ?? undefined,
						status,
						statusLabel,
						krName,
						krIndex: krIdx,
						stepIndex: stepIdx,
						isActive: status === 'running' || status === 'paused',
						// For multi-KR, each KR group is self-contained; otherwise all stages are one group
						firstInGroup: hasMultipleKRs ? isFirstInKr : false,
						lastInGroup: hasMultipleKRs ? isLastInKr : false,
						groupHeader:
						hasMultipleKRs && isFirstInKr && krName
							? { name: krName, index: krIdx + 1, total: pipelineValidRollouts.length }
							: undefined,
						stageData: {
							kr,
							stepNum,
							isCurrentStep,
							isPastStep,
							isStepPaused,
							isStepReady,
							rolloutDone,
							rolloutRunning,
							rolloutFailed,
							bakeDone,
							bakingNow,
							stepTests,
							hasTests,
							allTestsSucceeded,
							stageTestsFailed,
							bakeFailed,
							waitingForBake,
							isLastStep,
							stageAllDone
						}
					});
					/* film pipeline: a stage's tests are their own step right after it ("Tests · 1"), never inside the stage row */
					if (hasTests && !isLastStep) {
						const ts = rows.test!;
						result.push({
							id: `test-${krIdx}-${stepIdx}`,
							kind: 'test',
							shortLabel: 'Tests',
							longLabel: 'Tests',
							detail: testsDetail(stepTests),
							status: ts.status,
							statusLabel: ts.label,
							krName,
							krIndex: krIdx,
							stepIndex: stepIdx,
							isActive: ts.status === 'running' || ts.status === 'paused',
							firstInGroup: false,
							lastInGroup: false,
							stageData: result[result.length - 1].stageData
						});
					}
				}
			}

			/**
			 * ⛔ THE STEP NAME IS NO LONGER AN EXCEPTION. (Reversed 2026-08-31.)
			 *
			 * `bake-status.ts` renamed the STATE to `checking` and explicitly
			 * spared the pipeline's step names — `Bake`, `Final Bake`, `Baked` —
			 * as proper nouns for the step. That ruling assumed the step name
			 * sits alone. On rollout detail it does not: a live critic watched
			 * one deploy print `Baking` in this chip, `InProgress` on the version
			 * card and `checking` on `/`, for the same rollout at the same
			 * second — Bake x7, Baking x3, bake x2, checking x1 on ONE page.
			 *
			 * A proper noun that shares its stem with the deprecated state word
			 * cannot be told apart from the state word by a reader who has never
			 * seen this product, which is the whole test the rename was made to
			 * pass. So the step goes with it: `Check` / `Final check` / `Checked`.
			 * The CRD field names (`spec.bakeTime`, `status.bakeStatus`) are
			 * untouched — they are the mechanism, and no reader sees them.
			 */
			let bakeStatus: NodeStatus;
			let bakeStatusLabel: string;
			if (bakeIsSucceeded) {
				bakeStatus = 'done';
				bakeStatusLabel = 'Done';
			} else if (bakeIsFailed) {
				bakeStatus = 'failed';
				bakeStatusLabel = 'Failed';
			} else if (bakeIsInProgress) {
				bakeStatus = 'paused';
				bakeStatusLabel = 'Checking';
			} else if (bakeIsDeploying) {
				bakeStatus = 'running';
				bakeStatusLabel = 'Deploying';
			} else {
				bakeStatus = 'pending';
				bakeStatusLabel = 'Pending';
			}

			result.push({
				id: 'bake',
				kind: 'bake',
				shortLabel: 'Check',
				longLabel: bakeIsSucceeded ? 'Checked' : 'Final check',
				status: bakeStatus,
				statusLabel: bakeStatusLabel,
				isActive: bakeIsDeploying || bakeIsInProgress,
				firstInGroup: true,
				lastInGroup: true
			});

			return result;
		})()
	);

	// All nodes that are actively doing something right now. When multiple
	// KruiseRollout tracks progress in parallel, there can be more than one.
	let activeNodes = $derived(
		nodes.filter(
			(n) => (n.status === 'running' || n.status === 'paused' || n.status === 'failed')
		)
	);

	// Default auto-selection: every active node if any exist, otherwise the last
	// node in the pipeline (typically Bake once the whole rollout is done).
	// A2: while the deploy is still going out and no step has started yet (the new rollout has not begun), the selected step is the NEXT one
	// (first pending stage), never "Final check — the new version is already live", which is false for a deploying build.
	let nextPendingId = $derived(
		latestEntry.bakeStatus === 'Deploying'
			? (nodes.find((n) => n.status === 'pending' && n.kind !== 'bake')?.id ?? null)
			: null
	);
	let autoSelectedIds = $derived(
		activeNodes.length > 0
			? activeNodes.map((n) => n.id)
			: nextPendingId
				? [nextPendingId]
				: nodes.length > 0
				? [nodes[nodes.length - 1].id]
				: []
	);

	let userSelectedId = $state<string | null>(null);

	// Clear any sticky user selection when a new deployment starts — so that
	// the moment a rollout kicks off we jump back to the active stage rather
	// than stranding the viewer on whatever step they were inspecting.
	let latestEntryKey = $derived(
		latestEntry?.timestamp ?? latestEntry?.version?.tag ?? latestEntry?.version?.revision ?? ''
	);
	$effect(() => {
		// eslint-disable-next-line @typescript-eslint/no-unused-expressions
		latestEntryKey;
		userSelectedId = null;
	});

	let selectedIds = $derived(userSelectedId !== null ? [userSelectedId] : autoSelectedIds);
	let selectedNodes = $derived(
		selectedIds
			.map((id) => nodes.find((n) => n.id === id))
			.filter((n): n is StageNode => n !== undefined)
	);
	let isAutoSelected = $derived(userSelectedId === null);

	// Label + decoration for the "jump back to default selection" button.
	let jumpButton = $derived.by(() => {
		if (activeNodes.length > 0) {
			return { label: 'Jump to active stage', active: true };
		}
		const fallbackId = autoSelectedIds[0];
		const fallback = fallbackId ? nodes.find((n) => n.id === fallbackId) : null;
		if (fallback) {
			return { label: `Jump to ${fallback.shortLabel.toLowerCase()}`, active: false };
		}
		return { label: 'Reset view', active: false };
	});

	function select(id: string) {
		userSelectedId = id;
	}

	function jumpToActive() {
		userSelectedId = null;
	}

	/**
	 * ⛔ ITEM 9 (integration round 3, Gates design review). `running` used to
	 * fold BOTH the literal `running` status (blue, `Deploying`) AND `paused`
	 * (yellow, `checking` in `bake-status.ts`'s own vocabulary — a canary
	 * mid-bake) into one bucket, and the header always painted that bucket
	 * blue — so a pipeline where every active step was `paused` (checking)
	 * still showed a blue "in progress" rollup, disagreeing with every one
	 * of its own step chips (`pillClasses`' `paused` branch, yellow). The
	 * header now reads `checking` separately, and the tone it picks follows
	 * which status is actually active — matching the step's own chip colour,
	 * never defaulting to blue.
	 */
	let summary = $derived(
		(() => {
			const failed = nodes.filter((n) => n.status === 'failed').length;
			const done = nodes.filter((n) => n.status === 'done').length;
			const running = nodes.filter((n) => n.status === 'running').length;
			const checking = nodes.filter((n) => n.status === 'paused').length;
			return { failed, done, running, checking, active: running + checking, total: nodes.length };
		})()
	);

	// Styling helpers
	/** a node's status as the one state-tone key (the disc, the ping and the sub-dot all read the table) */
	/** the step's 16px mark (PipeMark): anything in flight (a deploy, a running test) is the blue turning arc; only a timed check (a bake) is the yellow checking mark */
	const markOf = (n: StageNode): 'done' | 'deploying' | 'checking' | 'held' | 'failed' | 'pending' =>
		n.status === 'running' ? 'deploying' : n.status === 'paused' ? 'checking' : n.status;

	/**
	 * RUNNING CHECKS MOVE (Luka 2026-12-07: "icon is static yellow on that step and running is just static text"). A step whose
	 * mark says `checking` for a timed act draws `StatusMark`'s pie, filling elapsed / expected; when the duration is unknown the
	 * same mark turns (`spin`, the deploying arc in the checking tone). Sources: the final bake = counted bake time / `spec.bakeTime`;
	 * a between-stage bake = time since the step's ready-at / its `bake-time` annotation (on the Test row once the tests passed). A RUNNING
	 * test is not a timed check: it is in flight like a deploy, so it is the blue turning arc (`markOf`), never a pie (its timeout is not a
	 * forecast). Read off the ONE-SECOND clock, never the 10 Hz `now`. A step that is only `Waiting` (not counting) keeps the static hand.
	 */
	/**
	 * The current stage's bake, mirroring the step gate (nothing about a bake is stored): the gate records when it first saw the step
	 * paused in `step-start` on the Kruise Rollout and when it let the previous step continue in `step-continued` (the cutoff is the earlier: when this step's scale-up began), latches a patch's scale in `bake-percent`, and continues when every pod check
	 * is Baked from that cutoff (`bake-evaluate`). `stageBake` applies the same rule. null with no gating check.
	 */
	const stepStartOf = (sd: NonNullable<StageNode['stageData']>) => {
		const ann = sd.kr.kruiseRollout?.metadata?.annotations;
		const start = parseStepStart(ann?.[STEP_START_ANNOTATION]);
		return start && start.step === sd.stepNum && start.attempt === currentAttempt(rollout) ? { start, ann } : null;
	};
	/** the step gate owns this stage: it wrote `step-start` for this step and attempt, so the legacy `step-N-bake-time` annotations do not apply */
	const gateOwnsStage = (sd: NonNullable<StageNode['stageData']>) => stepStartOf(sd) !== null;
	const stageRows = (sd: NonNullable<StageNode['stageData']>, at: Date): StageBake | null => {
		if (!sd.isCurrentStep || sd.isPastStep) return null;
		const own = stepStartOf(sd);
		if (!own) return null;
		// the latched scale when the gate wrote one (0 = not scaled); the Rollout's own patch scale before it has
		const latched = own.ann?.[BAKE_PERCENT_ANNOTATION];
		const percent = latched ? parseLatchedPercent(latched, own.start.revision) : bakePercent(rollout);
		const cutoff = stageCutoff(own.start.seenAt, parseStepStart(own.ann?.[STEP_CONTINUED_ANNOTATION]), own.start);
		// the gate's checks of this step: the generated checks of the Kruise Rollout's RolloutStepChecks and the pod checks the kuberik Rollout selects, each for the batch it names
		return stageBake(mergeChecks(healthChecks ?? [], generatedStepChecks(stepHealthChecks, sd.kr.kruiseRollout?.metadata?.name)), cutoff, percent, at, sd.stepNum, readerOf(rollout));
	};
	const stageBakeFraction = (sd: NonNullable<StageNode['stageData']>, at: Date): number | null => {
		// the gate's own rule first (patch-scaled length); the annotations only for a stage the gate has no step-start for
		const row = stageRows(sd, at);
		if (row) return row.phase === 'baking' && row.totalMs > 0 ? row.fraction : null;
		if (gateOwnsStage(sd)) return null;
		const ann = sd.kr.kruiseRollout?.metadata?.annotations || {};
		const total = ann[`rollout.kuberik.io/step-${sd.stepNum}-bake-time`];
		const readyAt = ann[`internal.rollout.kuberik.io/step-${sd.stepNum}-ready-at`];
		if (!total || !readyAt) return null;
		return fraction(at.getTime() - Date.parse(readyAt), parseDuration(total));
	};
	const motionOf = (n: StageNode, at: Date): { progress: number | null; spin: boolean } => {
		let progress: number | null = null;
		if (markOf(n) === 'checking') {
			if (n.kind === 'bake') { const b = releaseBake(rollout, healthChecks, at); progress = b ? (b.source === 'checks' ? (b.phase === 'baking' && b.totalMs > 0 ? b.fraction : null) : bakeFraction(latestEntry, rollout.spec?.bakeTime, at)) : null; }
			else if ((n.kind === 'stage' || n.kind === 'test') && n.statusLabel === 'Checking' && n.stageData) progress = stageBakeFraction(n.stageData, at);
		}
		const timed = n.kind === 'bake' ? n.status === 'paused' : n.status === 'paused' && n.statusLabel === 'Checking';
		return { progress, spin: timed && progress == null };
	};

	/**
	 * MOTION ONLY ON LIVE CHANGES (owner rule; `$lib/watched.svelte`). A step whose state changes while the page is open re-mounts its
	 * mark with a short pop; first render, navigation and first data draw every mark still. `liveCard` turns on the transitions
	 * (bar widths) only after a watched change, so nothing slides in from zero on load.
	 */
	const liveCard = watched(() => nodes.map((n) => n.id + ':' + n.status).join('|'));
	let prevStatus: Map<string, NodeStatus> | null = null;
	let popIds = $state<Set<string>>(new Set());
	$effect.pre(() => {
		const cur = nodes.map((n) => [n.id, n.status] as const);
		untrack(() => {
			const was = prevStatus;
			prevStatus = new Map(cur);
			if (!was) return;
			const changed = new Set(cur.filter(([id, st]) => was.has(id) && was.get(id) !== st).map(([id]) => id));
			popIds = changed.size && liveOpen() ? changed : new Set();
		});
	});

	/** a test's state word and ink (the film's "smoke-test … Passed") */
	const testWord = (phase: string) => (({ Succeeded: 'Passed', Failed: 'Failed', Running: 'Running', Pending: 'Pending', Skipped: 'Skipped', Cancelled: 'Cancelled' }) as Record<string, string>)[phase] ?? 'Pending';
	/* the ink comes from the one table (state-tone.ts); this only names the hue a test phase speaks in */
	const TEST_HUE: Record<string, ToneHue> = { Succeeded: 'success', Failed: 'danger', Running: 'active', Pending: 'progress', Unknown: 'progress' };
	const testInk = (phase: string) => hueInk(TEST_HUE[phase] ?? 'subtle');

	/**
	 * Why a step failed when none of its tests did (the rollout stalled, or its check failed): the step list draws it red, so the
	 * Test pane says why in one line instead of leaving a lone "Pending" beside a failed step. Null when a test failed (its row says it).
	 */
	function stepHalt(sd: NonNullable<StageNode['stageData']>): { label: string; message: string } | null {
		if (!sd.isCurrentStep || sd.stageTestsFailed || !(sd.bakeFailed || sd.rolloutFailed)) return null;
		const conds = sd.kr.kruiseRollout?.status?.conditions ?? [];
		const bake = conds.find((c) => c.type === 'KuberikBakeHealthy' && c.status === 'False');
		const stalled = conds.find((c) => c.type === 'Stalled' && c.status === 'True');
		const notRun = sd.stepTests.some((t) => !['Succeeded', 'Failed', 'Running', 'Skipped', 'Cancelled'].includes(t.status?.phase ?? ''));
		const label = bake ? 'Check failed' : 'Rollout stalled';
		return { label: notRun ? `${label} before tests ran` : label, message: (bake ?? stalled)?.message ?? '' };
	}

	const nodeTone = (status: NodeStatus) => (({ done: 'done', running: 'deploying', paused: 'checking', held: 'held', failed: 'failed', pending: 'notreached' }) as const)[status];

	/**
	 * ⛔ THE STEP LABEL IS THE CHIP ATOM. (2026-09-03, from the human: "typography
	 * on these badges looks weird.") The type census had moved these pills to
	 * `t-label` — Montserrat 10/600 at 0.16em tracking — inside a rounded-full
	 * ring, which is the eyebrow role wearing a badge's clothes. A state word in
	 * a box is what `.chip` is for: mono 10/600 uppercase at 0.08em, 20px, 4px
	 * radius, 1px border. Only ink changes per state; the border stays neutral
	 * and nothing fills — the alarm chip is the only fill in the product.
	 */
	function pillClasses(status: NodeStatus): string {
		return {
			done: 'border-success-line text-fg-muted',
			running: 'border-active-line text-fg-muted',
			paused: 'border-progress-line text-fg-muted',
			held: 'border-held-line text-fg',
			failed: 'border-danger-line text-fg',
			pending: 'border-line text-fg-subtle'
		}[status];
	}

	/** the ink of a sub-row's status word: state only (`quiet`: a step that has nothing to wait for, e.g. no tests, stays neutral) */
	function subWordInk(status: NodeStatus, quiet = false): string {
		if (status === 'done' || (status === 'pending' && quiet)) return 'text-fg-subtle';
		return TONE[status === 'pending' ? 'checking' : nodeTone(status)].ink;
	}

	/** the sub-dot / ping fill: the status's solid; a pending node is the quiet grey line */
	function subDotBg(status: NodeStatus, wordInk = false): string {
		if (status === 'pending') return wordInk ? TONE.checking.bg : 'bg-line-strong'; /* a sub-row's dot takes its word's ink (`wordInk`) */
		return TONE[nodeTone(status)].bg;
	}

	/** the selected row's left edge: the status's solid (a pending node leans on the active blue) */
	function leftEdgeAccent(status: NodeStatus, selected: boolean): string {
		if (!selected) return 'bg-transparent';
		return TONE[status === 'pending' ? 'deploying' : nodeTone(status)].bg;
	}

	function rolloutSubStatus(sd: NonNullable<StageNode['stageData']>): {
		status: NodeStatus;
		label: string;
	} {
		if (sd.rolloutFailed || sd.stageTestsFailed) return { status: 'failed', label: 'Failed' };
		if (sd.rolloutDone) return { status: 'done', label: 'Done' };
		if (sd.rolloutRunning) return { status: 'running', label: 'Rolling' };
		return { status: 'pending', label: 'Pending' };
	}

	function stageBakeSubStatus(sd: NonNullable<StageNode['stageData']>): {
		status: NodeStatus;
		label: string;
	} {
		if (sd.bakeFailed) return { status: 'failed', label: 'Failed' };
		if (sd.bakeDone) return { status: 'done', label: 'Done' };
		if (sd.bakingNow) return { status: 'paused', label: 'Checking' };
		if (sd.waitingForBake) return { status: 'pending', label: 'Waiting' };
		return { status: 'pending', label: 'Pending' };
	}

	let finalHCStatus = $derived<{ status: NodeStatus; label: string }>(
		(() => {
			// The recorded failure wins over an unreadable LIVE list: "Unavailable"
			// describes only the current load, never the history's verdict.
			if (bakeIsFailed && hcUnknown) return { status: 'failed', label: 'Failed' };
			if (healthChecksUnavailable)
				return { status: 'pending', label: HEALTH_CHECKS_UNAVAILABLE.label };
			// A list that has not arrived is `[]` only by default: never Healthy.
			if (healthChecksPending) return { status: 'pending', label: 'Pending' };
			if (bakeIsFailed && !allHCHealthy) return { status: 'failed', label: 'Failed' };
			// Once any bake activity has started, report checks as healthy as soon
			// as they actually are — don't keep showing "Waiting" just because the
			// bake hasn't transitioned to InProgress yet.
			/* a check that failed during this bake and is Healthy again reads "Recovered", not "Healthy" */
			if (allHCHealthy && anyRecovered) return { status: 'done', label: 'Recovered' };
			if (
				allHCHealthy &&
				(bakeIsDeploying || bakeIsInProgress || bakeIsSucceeded || bakeIsFailed)
			)
				return { status: 'done', label: 'Healthy' };
			if (bakeIsDeploying && !allHCHealthy) return { status: 'running', label: 'Waiting' };
			return { status: 'pending', label: 'Pending' };
		})()
	);

	// ⛔ U-19 — `Checking`, NOT `In progress`. (2026-10-08.) This was the fifth
	// spelling of "this is checking right now" on the card (`Checking` on the
	// stage/bake node itself, `CHECKING` on its chip, `In progress` here) —
	// the exact class the step-name rename (see the comment above `nodes`)
	// closed for the step NAME, still open for the STATE word. One state, one
	// word, same as every other `NodeStatus` label on this card.
	let finalBakeTimerStatus = $derived<{ status: NodeStatus; label: string }>(
		(() => {
			/* a terminal Failed bake wins over every hold or pending reading: the timer never reads Pending once the bake has failed */
			if (bakeIsFailed) return { status: 'failed', label: 'Failed' };
			if (bakeIsSucceeded) return { status: 'done', label: 'Done' };
			if (bakeIsInProgress) return { status: 'paused', label: 'Checking' };
			return { status: 'pending', label: 'Pending' };
		})()
	);

	function testIconColor(phase: string): string {
		if (phase === 'Succeeded') return 'text-fg-muted';
		if (phase === 'Failed') return 'text-fg';
		if (phase === 'Cancelled') return 'text-fg-subtle';
		if (phase === 'Skipped') return 'text-fg-subtle';
		if (phase === 'Pending') return 'text-fg-muted';
		return 'text-fg-subtle';
	}

	/**
	 * ⭐ THE SAME TINT RECIPE AS THE BANNERS, AT THE ROW'S OWN STRENGTH.
	 * (2026-09-20.) These were `dark:bg-red-950/20` / `dark:bg-blue-950/15`,
	 * which composite BELOW the card they sit on — a failed stage drawn darker
	 * than the stages that are fine, the banner's own upside-down defect one
	 * object down. `app.css`'s `.alert-fill-*-quiet`/`-active` carry the
	 * mirrored version; light is byte-identical (the class's light half is the
	 * same `/40` and `/30` composite these strings already produced).
	 *
	 * ⛔ The ACTIVE node is in this commit too, though only the failed one was
	 * asked for: they are two branches of one function, and fixing one would
	 * have left a running stage and a failed stage at the same value — the
	 * distinction this function exists to draw.
	 */
	function nodeAccentRow(node: StageNode): string {
		if (node.status === 'failed') return 'alert-fill-error-quiet';
		if (node.isActive) return 'alert-fill-active';
		return '';
	}

	function shouldShowLineAbove(node: StageNode, idx: number): boolean {
		if (idx === 0) return false;
		if (hasMultipleKRs) {
			// In parallel-tracks mode, bookends (Started, Bake) are isolated
			if (node.kind === 'started' || node.kind === 'bake') return false;
			// First stage of a KR group starts its own track
			if (node.kind === 'stage' && node.firstInGroup) return false;
		}
		return true;
	}

	function shouldShowLineBelow(node: StageNode, idx: number): boolean {
		if (idx === nodes.length - 1) return false;
		if (hasMultipleKRs) {
			if (node.kind === 'started' || node.kind === 'bake') return false;
			if (node.kind === 'stage' && node.lastInGroup) return false;
		}
		return true;
	}
	/**
	 * The stage the reader has asked to advance, held until they confirm. `null`
	 * closes the dialog. Holding the DERIVED `adv` rather than re-deriving it in
	 * the dialog means the sentence they confirm is character-for-character the
	 * sentence they read on the button's caption.
	 */
	let pendingAdvance = $state<{ adv: StageAdvance; sd: any } | null>(null);
	let advanceModalOpen = $state(false);

	function askAdvance(adv: StageAdvance, sd: any) {
		pendingAdvance = { adv, sd };
		advanceModalOpen = true;
	}

	function cancelAdvance() {
		advanceModalOpen = false;
		pendingAdvance = null;
	}

	function confirmAdvance() {
		const p = pendingAdvance;
		advanceModalOpen = false;
		pendingAdvance = null;
		if (p) onContinue(p.sd.kr.rolloutResource.name, p.sd.kr.rolloutResource.namespace);
	}
</script>

<!-- ━━━━━━━━━━━━━━━━━━━━━━ snippets ━━━━━━━━━━━━━━━━━━━━━━ -->

<!--
	⛔ U-19 — ONE CHIP PER ROW. (2026-10-08.) `navRow` (and its mobile twin
	below) used to print a SECOND chip, "Active", beside the status chip
	whenever `node.isActive` — so the active bake step read `Check` ·
	`ACTIVE` · `CHECKING`, three objects for one fact. The pulsing ring
	already drawn on the circle (`node.isActive && status !== 'failed'`,
	just below) is the product's one "this is live right now" mark; the
	chip's own job is the STATE WORD, and that word (`Checking`) already
	says it is in progress. Deleted rather than merged into the status
	chip — a chip that said both would be two facts in one box, the other
	defect this rule exists to prevent.
-->
{#snippet navRow(node: StageNode, idx: number, mobile = false)}
	{@const isSelected = selectedIds.includes(node.id)}
	<li class="relative">
		<!-- film pipeline (exp/overview-film): a 2px connector through a 16px mark column; a segment leaving a finished step is green -->
		{#if shouldShowLineAbove(node, idx)}
			<span aria-hidden="true" class="dpc-line dpc-line-above" class:dpc-line-done={nodes[idx - 1]?.status === 'done'}></span>
		{/if}
		{#if shouldShowLineBelow(node, idx)}
			<span aria-hidden="true" class="dpc-line dpc-line-below" class:dpc-line-done={node.status === 'done'}></span>
		{/if}
		<button
			type="button"
			onclick={() => select(node.id)}
			aria-current={isSelected ? 'step' : undefined}
			class="dpc-row relative flex min-h-12 w-full items-center gap-3 py-2 pl-4 pr-4 text-left hover:bg-hover {isSelected ? 'bg-selected' : ''}"
			data-step={node.kind}
			data-step-state={node.status}
		>
			<span aria-hidden="true" class="dpc-bar absolute inset-y-0 left-0 w-0.5 {leftEdgeAccent(node.status, isSelected)}"></span>
			<span class="relative z-[1] inline-flex">{#key node.status}{@const mo = motionOf(node, $nowSecond)}<PipeMark state={markOf(node)} label={node.statusLabel} pop={popIds.has(node.id)} progress={mo.progress} spin={mo.spin} />{/key}</span>
			<span class="t-body min-w-0 flex-1 {node.status === 'failed' ? 'text-fg' : 'text-fg'}" data-step-label
				>{node.shortLabel}{#if node.weight}<span class="t-meta text-fg-subtle">{' · '}{node.weight.label}</span>{:else if node.detail}<span class="t-meta text-fg-subtle">{' · '}{node.detail}</span>{/if}</span
			>
		</button>
		{#if mobile && isSelected}
			<div class="pb-5 pl-11 pr-4 pt-1">{@render detailPanel(node, true)}</div>
		{/if}
	</li>
{/snippet}

{#snippet bar(pct: number, ink: string, live = true)}
	<!-- the film's quiet 4px track: the width is the true figure; nothing stripes or pulses -->
	<div class="h-1 w-full overflow-hidden rounded-full bg-line" class:invisible={!live} aria-hidden={!live}>
		<div class="h-full rounded-full {ink} {liveCard.on ? 'transition-[width] duration-500' : ''}" style="width: {Math.max(0, Math.min(100, pct))}%"></div>
	</div>
{/snippet}

{#snippet testList(sd: NonNullable<StageNode['stageData']>)}
	{@const halt = stepHalt(sd)}
	<ul class="flex flex-col" data-testid="stage-tests">
		{#each orderTests(sd.stepTests) as test}
			{#if test.metadata}
				{@const phase = test.status?.phase || 'Unknown'}
				{@const notRun = !!halt && !['Succeeded', 'Failed', 'Running', 'Skipped', 'Cancelled'].includes(phase)}
				{@const retryCount = test.status?.retryCount || 0}
				{@const testLinks = mergeTestLinks(
					test.metadata.annotations,
					extractDatadogInfoFromContainers(test.spec?.jobTemplate?.template?.spec?.containers || []),
					getDisplayVersion(latestEntry.version)
				)}
				{@const appLogs = phase === 'Failed' && !testLinks.some((l) => l.kind === 'logs')}
				<!-- two lines (Luka, 2026-12-16): the name whole on its own line with its state word at the end, the links under it; never a name squeezed into a sliver beside them -->
				<li class="flex flex-col gap-1 py-1.5" data-test-row={notRun ? 'NotRun' : phase}>
					<div class="flex items-start gap-3">
						<!-- the step mark's own 16px: a running test is in flight like a deploy, the blue turning arc (never a pie: its timeout is not a forecast); Passed the done mark, Failed the failed mark, anything not started the hollow ring -->
						<span class="flex h-[1lh] shrink-0 items-center t-body" data-test-mark={phase}><PipeMark state={phase === 'Running' ? 'deploying' : phase === 'Succeeded' ? 'done' : phase === 'Failed' ? 'failed' : 'pending'} /></span>
						<span class="t-body min-w-0 flex-1 break-words text-fg"
							>{test.metadata.name}{#if retryCount > 0}<span class="t-meta text-fg-subtle tabular-nums">{' · '}{retryCount} {retryCount === 1 ? 'retry' : 'retries'}</span>{/if}</span
						>
						<span class="t-meta mt-0.5 shrink-0 {notRun ? 'text-fg-subtle' : testInk(phase)}" data-test-word>{notRun ? 'Not run' : testWord(phase)}</span>
					</div>
					{#if appLogs || testLinks.length > 0}
						<div class="flex flex-wrap items-center gap-x-4 gap-y-1 pl-7" data-test-links>
							<!-- a failed test's in-app logs, unless the test already links its own Logs (two "Logs" side by side read as a glitch) -->
							{#if appLogs}
								<a href={href(`/rollouts/${cluster}/${namespace}/${name}/logs?tab=tests`)} class="t-ui-sm inline-flex items-center gap-1 text-fg-muted hover:text-fg hover:underline"
									>Logs<ArrowUpRightFromSquareOutline class="h-3 w-3" /></a
								>
							{/if}
							{#each testLinks as link}
								{@const Mark = TEST_LINK_MARK[link.kind]}
								<a
									href={link.url}
									target="_blank"
									rel="noopener noreferrer"
									title={link.vendor ? `${link.label} in ${link.vendor}` : link.label}
									aria-label={link.vendor ? `${link.label} in ${link.vendor}` : undefined}
									class="t-ui-sm inline-flex items-center gap-1 whitespace-nowrap text-fg-muted hover:text-fg hover:underline"
								>
									<Mark class="h-3 w-3 shrink-0" />{link.label}<ArrowUpRightFromSquareOutline class="h-3 w-3" />
								</a>
							{/each}
						</div>
					{/if}
				</li>
			{/if}
		{/each}
	</ul>
	{#if halt}
		<!-- why a step whose tests did not fail is Failed: the rollout's own condition, one short line (its message in the tooltip) -->
		<p class="t-body flex items-center gap-3 text-fg" title={halt.message || undefined} data-test-halt>
			<PipeMark state="failed" />
			{halt.label}
		</p>
	{/if}
{/snippet}

{#snippet timerRow(mark: 'done' | 'checking' | 'held' | 'failed' | 'pending', title: string, elapsedMs: number, totalMs: number, ink: string, live: boolean)}
	<div data-testid="check-timer" data-timer-state={mark}>
		<div class="flex items-center gap-3">
			<!-- the timer's own mark moves with its figure: the pie is whole seconds of elapsed / total (the figure beside it is the 10 Hz one, the mark is not) -->
			<PipeMark state={mark} progress={mark === 'checking' && live ? fraction(Math.floor(elapsedMs / 1000) * 1000, totalMs) : null} spin={mark === 'checking' && (!live || !(totalMs > 0))} />
			<span class="t-body min-w-0 flex-1 text-fg">{title}</span>
			{#if totalMs > 0}
				<span class="t-code-sm whitespace-nowrap tabular-nums text-fg"
					>{live || mark === 'done' || mark === 'failed' ? formatShortDuration(elapsedMs) : '0s'}<span class="text-fg-subtle">{' / '}{wholeSpan(totalMs)}</span></span
				>
			{:else}
				<span class="t-meta {subWordInk(finalBakeTimerStatus.status)}">{finalBakeTimerStatus.label}</span>
			{/if}
		</div>
		{#if totalMs > 0}
			<div class="mt-2 pl-7">{@render bar(totalMs > 0 ? (elapsedMs / totalMs) * 100 : 0, ink)}</div>
		{/if}
	</div>
{/snippet}

{#snippet stepBakeTimer(sd: NonNullable<StageNode['stageData']>)}
	{@const row = stageRows(sd, $now)}
	{#if row || gateOwnsStage(sd)}
		<!-- the stage's pod checks, baked from the moment the gate saw the step: the slowest one's length and counted time -->
		{#if row && row.totalMs > 0 && (sd.bakingNow || sd.bakeFailed)}
			{@const done = row.phase === 'baked'}
			{@const liveRow = !done && !sd.bakeFailed && row.phase === 'baking'}
			{@render timerRow(sd.bakeFailed || row.phase === 'failed' ? 'failed' : done ? 'done' : liveRow ? 'checking' : 'pending', 'Check', done ? row.totalMs : Math.min(row.elapsedMs, row.totalMs), row.totalMs, hueSolid(sd.bakeFailed || row.phase === 'failed' ? 'danger' : done ? 'success' : 'progress'), true)}
		{/if}
	{:else}
		{@const ann = sd.kr.kruiseRollout?.metadata?.annotations || {}}
		{@const stepBakeTime = ann[`rollout.kuberik.io/step-${sd.stepNum}-bake-time`]}
		{@const stepReadyAt = ann[`internal.rollout.kuberik.io/step-${sd.stepNum}-ready-at`]}
		{@const bakeTimeMs = stepBakeTime ? parseDuration(stepBakeTime) : 0}
		{@const live = sd.bakingNow && !!stepReadyAt && bakeTimeMs > 0}
		{#if live || (bakeTimeMs > 0 && sd.isPastStep)}
			{@const elapsed = live ? $now.getTime() - new Date(stepReadyAt).getTime() : bakeTimeMs}
			{@render timerRow(sd.bakeFailed ? 'failed' : live ? 'checking' : 'done', 'Check', Math.min(elapsed, bakeTimeMs), bakeTimeMs, hueSolid(sd.bakeFailed ? 'danger' : live ? 'progress' : 'success'), true)}
		{/if}
	{/if}
{/snippet}

{#snippet detailPanel(node: StageNode, hideHeader = false)}
	<div class="space-y-4" data-pane={node.kind}>
		<!-- The Started pane has no heading: its one line ("Started 6m ago · 12:07") already says it (owner, 2026-11-30). -->
		{#if !hideHeader && node.kind !== 'started'}
			<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
				<h3 class="t-heading text-fg">
					{node.longLabel}{#if node.weight}{' · '}{node.weight.label}{/if}
				</h3>
				{#if hasMultipleKRs && node.krName}
					<span class="t-meta inline-flex items-center gap-1 rounded-xs bg-subtle px-1.5 py-0.5 text-fg-muted">
						<ArrowsRepeatOutline class="h-3 w-3" />
						{node.krName}
					</span>
				{/if}
				{#if node.kind === 'bake' && bakeIsFailed && latestEntry.bakeEndTime}
					<span class="t-meta text-fg-subtle" title={formatWhen(latestEntry.bakeEndTime, $now).full}>{formatTimeAgoCompact(latestEntry.bakeEndTime, $now)}</span>
				{:else if node.kind === 'bake' && !bakeIsSucceeded && !bakeIsFailed && deployDeadline !== null && !bakeIsDeploying && !bakeIsInProgress}
					<span class="t-meta text-fg-subtle">{deployDeadline > 0 ? `Timeout in ${formatShortDuration(deployDeadline)}` : 'Timed out'}</span>
				{/if}
			</div>
		{/if}

		{#if node.kind === 'started'}
			<div class="space-y-3">
				<!-- ONE muted line (Luka, 2026-11-30): `Started 44m ago · 12:10`; the full date, time and zone sit in the tooltip. Replaces the header's bare age and the "Deployment initiated at <numeric date>." sentence. -->
				{#if latestEntry.timestamp}
					{@const when = formatWhen(latestEntry.timestamp, $now)}
					<p class="t-meta text-fg-subtle" title={when.full} data-started-line>Started {when.line}</p>
				{/if}
				{#if latestEntry.message}
					<p class="t-body text-fg-muted">{latestEntry.message}</p>
				{/if}
				{#if latestEntry.triggeredBy}
					<div class="t-meta inline-flex items-center gap-1.5 text-fg-subtle">
						{#if latestEntry.triggeredBy.kind === 'User'}
							<UserSolid class="h-4 w-4 flex-shrink-0" />
							<span>Triggered by <span class="t-ui-sm text-fg-muted">{latestEntry.triggeredBy.name}</span></span>
						{:else}
							<CogSolid class="h-4 w-4 flex-shrink-0" />
							<span>Triggered by System</span>
						{/if}
					</div>
				{/if}
			</div>
		{/if}

		{#if node.kind === 'test' && node.stageData}
			{@render testList(node.stageData)}
			<!-- the step's own bake counts on THIS row once its tests passed (stepRows) -->
			{#if node.statusLabel === 'Checking'}{@render stepBakeTimer(node.stageData)}{/if}
		{/if}

		{#if node.kind === 'stage' && node.stageData}
			{@const sd = node.stageData}
			{@const w = sd.kr.canarySteps ? stageWeight(sd.kr.canarySteps[sd.stepNum - 1]) : null}
			{@const current = sd.isCurrentStep && !sd.isPastStep && !sd.stageAllDone}
			{#if w}
				<!-- the film's traffic row: what this stage sends, as a label and a figure over one quiet track -->
				<div class="space-y-2" data-testid="stage-split" title={stageSplitText(w, sd.isPastStep || sd.stageAllDone ? 'past' : sd.isCurrentStep ? 'current' : 'pending', getDisplayVersion(latestEntry.version))}>
					<div class="flex items-baseline justify-between gap-3">
						<span class="t-meta text-fg-muted">Traffic on {getDisplayVersion(latestEntry.version)}</span>
						<span class="t-ui-sm text-fg tabular-nums">{w.label}</span>
					</div>
					<div role="img" aria-label="{w.label} of traffic on the new version">
						{@render bar(w.pct, node.status === 'failed' ? hueSolid('danger') : current ? hueSolid('active') : node.status === 'pending' ? 'bg-line-strong' : 'bg-fg-subtle')}
					</div>
				</div>
			{/if}
			{@const gate = nodes.find((n) => n.kind === 'test' && n.krIndex === node.krIndex && n.stepIndex === (node.stepIndex ?? 0) - 1)}
			{#if gate?.stageData && (sd.isCurrentStep || sd.isPastStep)}
				<!-- AD r1-8: the tests that let traffic reach this stage (the film's "smoke-test · Passed" under Stage 2) -->
				{@render testList(gate.stageData)}
			{/if}
			{#if !sd.isLastStep}{@render stepBakeTimer(sd)}{/if}
			{#if sd.isLastStep && sd.hasTests}
				<p class="t-meta flex items-center gap-1.5 text-fg">
					<ExclamationCircleSolid class="h-4 w-4 shrink-0" />
					Tests on the last step do not run.
				</p>
			{/if}
			{@const advLive = sd.isCurrentStep && !sd.isPastStep && sd.isStepPaused && canUpdate}
			{#if advLive}
				{@const adv = stageAdvance(
					{
						stepNum: sd.stepNum,
						isLastStep: sd.isLastStep,
						canarySteps: sd.kr.canarySteps,
						annotations: sd.kr.kruiseRollout?.metadata?.annotations || {},
						bake: stageRows(sd, $now),
						trackName: sd.kr.kruiseRollout?.metadata?.name,
						multipleTracks: pipelineValidRollouts.length > 1
					},
					$now
				)}
				<!-- ONE CONFIRMATION, NO TYPING: moving live traffic earns a dialog; the caption says what will happen at rest -->
				<div class="flex flex-col gap-1.5">
					<div>
						<button type="button" class="btn {adv.emphasis === 'primary' ? 'btn-primary' : 'btn-secondary'} btn-sm" title={adv.consequence} onclick={() => askAdvance(adv, sd)}>
							<PlaySolid />
							{adv.label}
						</button>
					</div>
					<p class="t-meta max-w-md text-fg-subtle">{adv.consequence}</p>
				</div>
			{/if}
		{/if}

		{#if node.kind === 'bake'}
			{#if bakeIsFailed && rowRecords.length > 0}
				<!-- the failed checks' own record, one line per check: name, then why and what the provider said (the check list below shows the live evidence instead when it has rows) -->
				{#if !hcCardShowsEvidence}
					<ul class="flex flex-col gap-1.5" data-testid="bake-row-failures">
						{#each rowRecords as f (f.check)}
							<li><FailedCheckLine check={{ name: f.check, message: [f.reason, f.message].filter(Boolean).join(' \u00b7 ') }} danger /></li>
						{/each}
					</ul>
				{/if}
			{:else}
				<Leaving value={bakeIsFailed && !hcCardShowsEvidence && latestEntry.bakeStatusMessage}>
					{#snippet children(message)}
						<p class="t-meta text-fg-muted">{message}</p>
					{/snippet}
				</Leaving>
			{/if}
			<!-- the checks set the length and the counted time; a Rollout with no checks to read uses spec.bakeTime and the entry's own fields -->
			{@const rb = releaseBake(rollout, healthChecks, $now)}
			{@const fromRows = rb?.source === 'checks'}
			{@const totalMs = rb?.totalMs ?? 0}
			{@const live = bakeIsInProgress && (fromRows ? rb?.phase === 'baking' : !!latestEntry.bakeStartTime)}
			{@const doneMs = fromRows ? (rb?.elapsedMs ?? 0) : latestEntry.bakeEndTime && latestEntry.bakeStartTime ? new Date(latestEntry.bakeEndTime).getTime() - new Date(latestEntry.bakeStartTime).getTime() : totalMs}
			{@const elapsedMs = live ? (fromRows ? (rb?.elapsedMs ?? 0) : bakeElapsedMs(latestEntry, $now)) : bakeIsSucceeded ? totalMs : bakeIsFailed ? Math.min(doneMs, totalMs) : 0}
			{@const mk = bakeIsFailed ? 'failed' : bakeIsSucceeded ? 'done' : bakeIsInProgress ? 'checking' : 'pending'}
			{@render timerRow(mk, 'Check timer', Math.min(elapsedMs, totalMs || elapsedMs), totalMs, hueSolid(bakeIsFailed ? 'danger' : bakeIsSucceeded ? 'success' : 'progress'), live || bakeIsSucceeded || bakeIsFailed || deployInFlight)}
		{/if}
	</div>
{/snippet}

{#snippet groupHeader(info: { name: string; index: number; total: number })}
	<li aria-hidden="false" class="px-4 pt-4 pb-1">
		<div
			class="t-label flex items-center gap-2 text-fg-subtle"
		>
			<ArrowsRepeatOutline class="h-3 w-3 flex-shrink-0" />
			<span class="truncate">{info.name}</span>
			<span class="h-px flex-1 bg-line"></span>
			<span
				class="chip t-label chip-wide flex-shrink-0 border-line text-fg-subtle"
				title="Parallel rollouts progress independently"
			>
				track {info.index} / {info.total}
			</span>
		</div>
	</li>
{/snippet}

<!-- ━━━━━━━━━━━━━━━━━━━━━━ card ━━━━━━━━━━━━━━━━━━━━━━ -->

<!-- The card (its own border, not just what follows it) glides to a new height when the pipeline's state changes
     (`$lib/smooth-height`): a retry turning a failed check with its alert
     into a pending one, and its header from two lines to one, used to drop
     this card ~100px in one frame. -->
<div
	data-tour="pipeline"
	class="dpc-cq overflow-hidden rounded-md border border-line bg-surface"
	use:smoothHeight
>
	<div use:steadyHeight={hcCardShowsEvidence ? null : deployKey(latestEntry, `${cluster ?? ""}/${namespace}/${name}`)}>
	<!--
		⭐ `min-h-[47px]`, MATCHING `Card`'S OWN FLOOR EXACTLY. (defect #4,
		design re-check) This header hand-rolls its own bar rather than using
		`Card` — its body is a master-detail split (a left nav column plus a
		right detail pane, desktop and mobile laid out differently) that does
		not fit `Card`'s single `children` slot without restructuring the
		component, so the migration is deferred. The NUMBER does not have to
		wait: `Card`'s header measures 47px because of this exact class
		(`min-h-47px`, `px-4 py-3`); this bar had no floor and measured 45px —
		one pixel value short of the reference page's own `Deployment
		Pipeline`. Byte-identical now.
	-->
	<!-- The header's own height can change with its rollup (at 390 a failed
	     run's `1 failed · 1/2 done` wraps the title to two lines; after a Retry
	     it is one). The border sits on this gliding box, so the rows below it
	     follow smoothly instead of jumping 18px — `$lib/smooth-height`. -->
	<div class="border-b border-line" use:smoothHeight>
	<div
		class="flex min-h-[47px] flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3"
	>
		<div class="flex items-center gap-2">
			<!-- Card's own header icon: 16px outline object icon, text-fg-subtle, gap-2. State lives in the rollup + step marks. -->
			<ClockOutline class="h-4 w-4 shrink-0 text-fg-subtle" />
			<h2 class="t-card-title text-fg">Deployment pipeline</h2>
		</div>
		<div class="flex items-center gap-3">
			{#if !isAutoSelected && summary.done !== summary.total}
				<!-- Hidden once the pipeline is complete (2/2): nothing left to jump to. AD r4-1: inside the 47px header; on a phone the active mark is the way back -->
				<button type="button" onclick={jumpToActive} class="pill -my-1 whitespace-nowrap max-sm:hidden" data-jump-active>{jumpButton.label}</button>
			{/if}
			<!--
				⛔ U-19 — `STEPS DONE`, NOT THE BARE WORD `done`. (2026-10-08.) Home's
				own rail counts a DIFFERENT thing under the same word — its
				promotion stepper's "N/M stages done" is environments reached
				(dev → staging → prod), while this card's "done" is pipeline NODES
				(the Started marker, each canary step, the final check) for ONE
				environment's one deploy. Measured live, the two numbers for the
				same rollout at the same moment disagreed (`1/2` here, `2/3` there)
				with nothing to tell a reader they were never counting the same
				thing. `steps` scopes the word to what THIS card counts; Home's own
				stepper needs the matching scope word on its side (flagged to that
				lane — see the commit message).

				⛔ ITEM 2 (integrate-fixa, 2026-10-08) — ONE LINE ON PHONES, TWO
				WORDINGS OF THE SAME FACTS. At 360/390 this header measured 64px
				(two lines, not the `min-h-[47px]` floor above) because the h2 had
				no `whitespace-nowrap` of its own (fixed above) AND because "1/2
				steps done · in progress" plus "Deployment pipeline" plus the
				icon simply do not fit a ~340px content width on one line. Rather
				than drop the `steps` word everywhere (losing the U-19 fix above
				on every width), the card keeps the full "N/M steps done" phrasing
				once there is room for it (`.dpc-summary-full`, ≥480px of this
				card's own container — well under the 600px master-detail split
				above, which is about the BODY, not this header) and falls back to
				"N/M · in progress" / "N/M" below that — `steps` is implied by the
				fraction sitting next to the pipeline's own heading, the way
				`cardVerdict`'s chips already imply their own units next to a named
				row. Same four branches, same colours, half the characters. -->
			<!-- ONE SHORT ROLLUP, NO FULL/COMPACT TWINS (design rollout, 2026-10-09):
			     "N/M steps" fits a 47px header at 360 on its own. The rollup tone
			     follows the step (integrator's rule): failed is stated by the
			     banner (one fact, once), so the count stays subtle; in flight =
			     the step's own ink (deploying active, checking progress — the
			     word "checking" is the step's own, not repeated here, so the
			     header holds 47px at 360); all
			     done = success. -->
			<span class="t-ui-sm whitespace-nowrap tabular-nums text-fg-subtle" data-pipeline-rollup>{#if summary.failed > 0}{headerRecovered ? 'Recovered' : 'Failed'}{' · '}{/if}{summary.done} of {summary.total} steps done</span>
		</div>
	</div>
	</div>

	<!--
		⭐ F4: MASTER-DETAIL SPLIT ON A CONTAINER QUERY (`.dpc-desktop`), NOT
		`md`. (2026-09-03,
		breakpoints pass) This card sits in rollout detail's MAIN column, whose
		own width is decided by a separate container query now (see that
		page's `.ov-split` note) — so this card's rendered width and the
		viewport are two different numbers. Measured on the live page at 1024
		viewport (main 417px before that fix): the explanation pane fell to
		127px, wrapping a single sentence over 14 lines. `.dpc-cq`
		(`container-type: inline-size`, on the card's own outer wrapper above)
		makes the query subject this card's actual box. 600px is the same
		floor the finding measured against (`~600px`): below it, the nav list
		and the step detail stack in reading order (the mobile shape below);
		at or above it, the two-pane split returns.
	-->
	<div class="dpc-desktop">
		<!-- Left nav. ⭐ ONE SURFACE, ROUND 2 (2026-10-08, coordinator
		     review): the nav used to sit on its own `bg-subtle` panel beside
		     the detail pane's plain `bg-surface` — two surfaces reading as
		     two cards glued together. Both panes are `bg-surface` now (the
		     card's own ground); the `border-r` alone is the seam. -->
		<nav
			class="border-r border-line"
			aria-label="Pipeline stages"
		>
			<ol>
				{#each nodes as node, idx}
					{#if node.groupHeader}
						{@render groupHeader(node.groupHeader)}
					{/if}
					{@render navRow(node, idx)}
				{/each}
			</ol>
		</nav>

		<!-- Right detail -->
		<div class="px-6 py-5">
			{#each selectedNodes as node, idx (node.id)}
				{#if idx > 0}
					<div class="my-5 border-t border-line"></div>
				{/if}
				{@render detailPanel(node)}
			{/each}
		</div>
	</div>

	<!-- Mobile (card under 600px): vertical stepper with inline detail -->
	<!-- AD r3 (exp/overview-film): the phone is the film's phone frame: a horizontal stepper (16px marks on a 2px join, a short label
	     under each), then the selected step's pane under it. A vertical list pushed Health checks below the fold (HC top y=881 at 390). -->
	<div class="dpc-mobile">
		<ol class="dpc-hstep" aria-label="Pipeline stages">
			{#each nodes as node, idx (node.id)}
				{@const isSelected = selectedIds.includes(node.id)}
				<li class="dpc-hcol" class:dpc-hjoin={idx > 0 && !(hasMultipleKRs && (node.kind === 'bake' || node.firstInGroup))} class:dpc-hjoin-done={nodes[idx - 1]?.status === 'done'}>
					<button
						type="button"
						onclick={() => select(node.id)}
						aria-current={isSelected ? 'step' : undefined}
						aria-label="{node.longLabel}{node.weight ? ` ${node.weight.label}` : node.detail ? ` ${node.detail}` : ''}: {node.statusLabel}"
						class="dpc-hbtn {isSelected ? 'bg-selected' : 'hover:bg-hover'}"
						data-step={node.kind}
						data-step-state={node.status}
					>
						<span class="relative z-[1] inline-flex">{#key node.status}{@const mo = motionOf(node, $nowSecond)}<PipeMark state={markOf(node)} pop={popIds.has(node.id)} progress={mo.progress} spin={mo.spin} />{/key}</span>
						<span class="t-meta whitespace-nowrap {node.status === 'failed' ? 'text-fg' : isSelected ? 'text-fg' : 'text-fg-muted'}" data-step-label>{node.kind === 'stage' && node.weight ? node.weight.label : node.shortLabel}</span>
					</button>
				</li>
			{/each}
		</ol>
		{#each selectedNodes as node (node.id)}
			<div class="border-t border-line px-4 py-4" data-mobile-pane>{@render detailPanel(node, true)}</div>
		{/each}
	</div>
	{#if rollbackPreview}
		<div class="t-meta flex items-start gap-2 border-t border-line px-4 py-3 text-fg-muted" data-testid="rollback-preview">
			<UndoOutline class="mt-0.5 h-4 w-4 shrink-0 text-fg-subtle" aria-hidden="true" />
			<span class="min-w-0 [overflow-wrap:anywhere]">{rollbackPreview}</span>
		</div>
	{/if}
	</div>
</div>

<style>
	/*
	 * ⭐ F4: THE TWO RENDERED SHAPES, TOGGLED BY THE CARD'S OWN WIDTH. See the
	 * doc comment on `.dpc-desktop` in the markup. Both blocks always render
	 * (two different DOM structures, not a CSS reflow of one), so the
	 * container query only ever flips `display`, matching the mobile-first
	 * default `hidden md:grid` / `md:hidden` used to. One class per state,
	 * both properties set together in each rule, so there is no cross-class
	 * specificity tie to reason about.
	 */
	.dpc-cq {
		container-type: inline-size;
	}

	.dpc-desktop {
		display: none;
	}

	.dpc-mobile {
		display: block;
	}

	/* the connector: 2px through the mark column's centre (16px inset + 8px, the header icon's x), stopping 8px short of each mark */
	.dpc-line {
		position: absolute;
		left: 23px;
		width: 2px;
		background-color: var(--k-line);
		pointer-events: none;
	}
	.dpc-line-above {
		top: 0;
		height: calc(50% - 8px);
	}
	.dpc-mobile .dpc-line-above {
		height: 16px;
	}
	.dpc-line-below {
		top: calc(50% + 8px);
		bottom: 0;
	}
	.dpc-mobile .dpc-line-below {
		top: 32px;
	}
	/* the phone stepper: equal columns, the join drawn by each column after the first, through the marks' centre (8px pad + 8px) */
	.dpc-hstep {
		display: flex;
		gap: 4px;
		padding: 12px;
		overflow-x: auto;
	}
	.dpc-hcol {
		position: relative;
		flex: 1 1 0;
		min-width: 44px;
	}
	.dpc-hjoin::before {
		content: '';
		position: absolute;
		top: 15px;
		right: calc(50% + 12px);
		left: calc(-50% + 12px - 4px);
		height: 2px;
		background-color: var(--k-line);
	}
	.dpc-hjoin-done::before {
		background-color: color-mix(in oklab, var(--k-success-solid) 75%, var(--k-surface));
	}
	.dpc-hbtn {
		display: flex;
		width: 100%;
		min-height: 52px;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		border-radius: 6px;
		padding: 8px 2px;
	}
	.dpc-line-done {
		background-color: color-mix(in oklab, var(--k-success-solid) 75%, var(--k-surface));
	}
	@container (min-width: 600px) {
		.dpc-desktop {
			display: grid;
			grid-template-columns: minmax(240px, 46%) 1fr;
		}

		.dpc-mobile {
			display: none;
		}
	}
</style>

{#if pendingAdvance}
	<Modal bind:open={advanceModalOpen} title={pendingAdvance.adv.confirmTitle} size="sm" autoclose={false}>
		<div class="space-y-4">
			<p class="t-body text-fg-subtle">{pendingAdvance.adv.consequence}</p>
			<div class="flex justify-end gap-2">
				<button type="button" class="btn btn-secondary" onclick={cancelAdvance}>Cancel</button>
				<button type="button" class="btn btn-primary" onclick={confirmAdvance}>
					<PlaySolid />
					{pendingAdvance.adv.label}
				</button>
			</div>
		</div>
	</Modal>
{/if}
