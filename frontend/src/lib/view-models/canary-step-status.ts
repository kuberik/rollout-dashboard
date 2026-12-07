/**
 * THE STATE OF ONE CANARY STEP'S ROWS, in one pure place (Luka 2026-12-07: "10% canary should've been completed here and then
 * test show with blue running if it's indeed running").
 *
 * What a real cluster reports (kind-rollout-dev, Kruise `canaryStatus.currentStepState`): `StepUpgrade` while the step shifts
 * replicas and traffic; `StepPaused` once the batch is Ready (traffic is AT the step's weight) and the step's pause holds; `StepReady`
 * when the pause is released and the next step may start; `Completed` at the end. The rollout controller runs a step's tests while it is
 * `StepPaused`. So `StepPaused` / `StepReady` already mean "the traffic part is done"; nothing finer exists or is needed.
 *
 * The rows, in list order: Stage N (traffic) then, when the step has tests and is not the last, a Test row, then the next Stage.
 * One rule for the whole list: every row before the active one is done, exactly one row is active, every row after is pending.
 *   - Stage row: shifting = running, traffic reached = done. It never waits for the tests: the tests are the next row.
 *   - Test row (only when the step has tests): traffic not reached = pending; reached and a test not yet passed = running (blue);
 *     reached, tests passed, the step's own bake counting = checking ("Checking", yellow); step ready to advance = "Waiting".
 *   - A step with no Test row keeps its bake / wait on the Stage row (nothing else can carry it).
 */
export type StepRowStatus = 'done' | 'running' | 'paused' | 'failed' | 'pending';
export type StepRow = { status: StepRowStatus; label: string };

export type StepFacts = {
	isPastStep: boolean;
	isCurrentStep: boolean;
	isStepPaused: boolean;
	isStepReady: boolean;
	rolloutFailed: boolean;
	stageTestsFailed: boolean;
	bakeFailed: boolean;
	bakingNow: boolean;
	waitingForBake: boolean;
	stageAllDone: boolean;
	hasTests: boolean;
	isLastStep: boolean;
	allTestsSucceeded: boolean;
	/** the step's tests, by phase */
	testPhases: string[];
};

/** this step draws its own Test row */
export const hasTestRow = (f: Pick<StepFacts, 'hasTests' | 'isLastStep'>): boolean => f.hasTests && !f.isLastStep;

export function stepRows(f: StepFacts): { stage: StepRow; test: StepRow | null } {
	const row = hasTestRow(f);
	const trafficReached = f.isPastStep || (f.isCurrentStep && (f.isStepPaused || f.isStepReady));

	if (!row) {
		// no Test row: the Stage row carries everything (the original rule)
		let stage: StepRow;
		if (f.rolloutFailed || f.stageTestsFailed || f.bakeFailed) stage = { status: 'failed', label: 'Failed' };
		else if (f.isPastStep) stage = { status: 'done', label: 'Done' };
		else if (f.isCurrentStep && f.bakingNow) stage = { status: 'paused', label: 'Checking' };
		else if (f.isCurrentStep && f.waitingForBake) stage = { status: 'paused', label: 'Waiting' };
		else if (f.isCurrentStep && f.stageAllDone) stage = { status: 'done', label: 'Done' };
		else if (f.isCurrentStep) stage = { status: 'running', label: 'In Progress' };
		else stage = { status: 'pending', label: 'Pending' };
		return { stage, test: null };
	}

	// the Stage row is the traffic only
	let stage: StepRow;
	if (f.rolloutFailed) stage = { status: 'failed', label: 'Failed' };
	else if (trafficReached) stage = { status: 'done', label: 'Done' };
	else if (f.isCurrentStep) stage = { status: 'running', label: 'In Progress' };
	else stage = { status: 'pending', label: 'Pending' };

	let test: StepRow;
	if (f.isPastStep) test = { status: 'done', label: 'Passed' };
	else if (!f.isCurrentStep || !trafficReached) test = { status: 'pending', label: 'Pending' };
	else if (f.stageTestsFailed || f.bakeFailed) test = { status: 'failed', label: 'Failed' };
	else if (!f.allTestsSucceeded) test = { status: 'running', label: f.testPhases.includes('Running') ? 'Running' : 'Pending' };
	else if (f.bakingNow) test = { status: 'paused', label: 'Checking' };
	else if (f.waitingForBake) test = { status: 'paused', label: 'Waiting' };
	else test = { status: 'done', label: 'Passed' };
	return { stage, test };
}

/** the quiet suffix of a Test step in the list: one test keeps its name; several say how many passed, and any failure wins ("2 failed") */
export function testsDetail(tests: { status?: { phase?: string } }[], names: string[]): string | undefined {
	if (names.length <= 1) return names[0];
	const failed = tests.filter((t) => t.status?.phase === 'Failed').length;
	if (failed > 0) return `${failed} failed`;
	const passed = tests.filter((t) => t.status?.phase === 'Succeeded').length;
	return `${passed} of ${names.length} passed`;
}

const TEST_RANK: Record<string, number> = { Failed: 0, Running: 1 };
/** a step's tests for its pane: failed, then running, then pending (anything not started), then passed; the API's order inside each group */
export function orderTests<T extends { status?: { phase?: string } }>(tests: T[]): T[] {
	const rank = (t: T) => {
		const p = t.status?.phase ?? '';
		if (p in TEST_RANK) return TEST_RANK[p];
		return p === 'Succeeded' || p === 'Skipped' || p === 'Cancelled' ? 3 : 2;
	};
	return tests.map((t, i) => ({ t, i, r: rank(t) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.t);
}
