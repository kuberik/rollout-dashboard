/**
 * OVERVIEW FILM, MOCK ONLY (exp/overview-film). The rollout Overview's two in-flight states the hero film shows (Canary chapter
 * 15-24 s, Check 24-27 s) had no rollout in main's fixtures: no app had canary stages, a stage test and a check window at once.
 * One app, `basket-api`, built like the auto-rollback apps (release-switch generator) and installed with them
 * (`MOCK_FIXTURES=auto-rollback`, dev-mock-api.ts). Derived from the mock-data variant `variant-staged-pipeline.json`
 * (KruiseRollout with 10% / 50% / 100% steps) and the film's check list (one Kustomization, two Prometheus alerts).
 *
 *   place              state
 *   prod us-east-1     canary in progress: Stage 1 done, smoke-test passed, Stage 2 (50%) rolling, Stage 3 and Check to go
 *   prod us-east-2     checking: every stage done, the 5m check window 2m in, one alert still pending
 *   prod eu-west-1     wave 2, one build behind (not reached)
 *   dev, staging       on the newest build
 *
 * A second app, `invoice-api` (exp/mock-invoice), is a 4-stage canary in a DIFFERENT state, for pipeline previews:
 *
 *   place              state
 *   prod eu-west-1     canary PAUSED at Stage 3 (manual continue, no timer): Stage 1-2 done, Stage 4 and Check to go
 *   dev, staging       on the newest build
 *
 * RUNNING-CHECK MOTION (mock only, `MOCK_RUNNING_CHECK=test|bake`, or GET /api/demo/running-check?mode=...): the two places above
 * re-stamped so a check is in flight, in the shape a real cluster reports. `test`: basket-api prod us-east-1 is at Stage 1 with Kruise
 * `currentStepState: StepPaused` (the batch is Ready, traffic is at the 10% weight; the rollout controller runs the step's tests in this
 * state) and its smoke-test is `Running`. `bake`: prod us-east-2's check window is 2m, restarted every 2 minutes (the pie fills). Off by default.
 *
 * Every time is relative to the read (`restamp`), so a capture at any moment reads the same ages.
 */
import { registerExtraApps, registeredExtraApps, curated, OWNER, type AppFixture } from './github-data';
import { setExtraFixtures, setExtraOverview, runningCheck } from './extra-fixtures';
import { anchoredBakeStart, anchoredBakeTime } from './anchored-bake';
import { build, environmentsOf, rolloutsOf } from './release-switch-fixtures';

type Obj = Record<string, unknown>;
const APP = 'basket-api';
const BASKET = build(APP, 'bk', (n) => `4.${n}.0`, 42, 46, [
	{ tier: 'dev', site: 'default', wave: 1, cluster: 'dev', at: 46, bake: 'Succeeded' },
	{ tier: 'staging', site: 'default', wave: 1, cluster: 'dev', at: 46, bake: 'Succeeded' },
	{ tier: 'prod', site: 'us-east-1', wave: 1, cluster: 'prod', at: 46, bake: 'Deploying' },
	{ tier: 'prod', site: 'us-east-2', wave: 1, cluster: 'prod', at: 46, bake: 'InProgress' },
	{ tier: 'prod', site: 'eu-west-1', wave: 2, cluster: 'prod', at: 45, bake: 'Succeeded' }
]);
const INV = 'invoice-api';
const INVOICE = build(INV, 'iv', (n) => `2.${n}.0`, 30, 34, [
	{ tier: 'dev', site: 'default', wave: 1, cluster: 'dev', at: 34, bake: 'Succeeded' },
	{ tier: 'staging', site: 'default', wave: 1, cluster: 'dev', at: 34, bake: 'Succeeded' },
	{ tier: 'prod', site: 'eu-west-1', wave: 1, cluster: 'prod', at: 34, bake: 'Deploying' }
]);
const PAUSED_NS = `${INV}-prod-eu-west-1`;
const CANARY_NS = `${APP}-prod-us-east-1`;
const CHECK_NS = `${APP}-prod-us-east-2`;
export const OVERVIEW_FILM_ROUTES = { paused: `/rollouts/prod/${PAUSED_NS}/${INV}`, canary: `/rollouts/prod/${CANARY_NS}/${APP}`, checking: `/rollouts/prod/${CHECK_NS}/${APP}` };

const running = () => runningCheck();
const BAKE_LOOP_MS = 120_000;
/** the start of the current loop of `ms`: the pie fills for one loop, then starts over */
const loopStart = (ms: number) => Date.now() - (Date.now() % ms);

const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const ours = (ns: string) => ns === CANARY_NS || ns === CHECK_NS || ns === PAUSED_NS;
const appOf = (ns: string) => (ns === PAUSED_NS ? INV : APP);

function shape(r: Obj): Obj {
	const m = r.metadata as { namespace: string };
	if (!ours(m.namespace)) return r;
	return { ...r, spec: { ...(r.spec as Obj), bakeTime: m.namespace === CHECK_NS ? (running() === 'bake' ? '2m' : anchoredBakeTime(m.namespace)) : '5m', healthCheckSelector: { matchLabels: { app: appOf(m.namespace) } } } };
}
const rollouts = (): Obj[] => [...rolloutsOf(BASKET), ...rolloutsOf(INVOICE)].map((r) => shape(r as Obj));

/** head ages: the canary started 4m ago, the checking place's window opened 2m ago */
const HEAD_AGE: Record<string, { at: number; bake?: number }> = { [CANARY_NS]: { at: 4 }, [CHECK_NS]: { at: 9, bake: 2 }, [PAUSED_NS]: { at: 14 } };
function restamp(r: Obj): void {
	const m = r.metadata as { namespace?: string; name?: string } | undefined;
	const want = m?.namespace && m.name === appOf(m.namespace) ? HEAD_AGE[m.namespace] : undefined;
	const head = (r.status as { history?: Obj[] } | undefined)?.history?.[0];
	if (!want || !head) return;
	head.timestamp = ago(want.at);
	if (m!.namespace === CHECK_NS) (r.spec as Obj).bakeTime = running() === 'bake' ? '2m' : anchoredBakeTime(CHECK_NS); /* cached rollouts: the mode can change after install */
	if (want.bake != null) head.bakeStartTime = running() === 'bake' ? new Date(loopStart(BAKE_LOOP_MS)).toISOString() : anchoredBakeStart(m!.namespace!);
	else delete head.bakeStartTime;
}

/** the KruiseRollout and the stage-1 RolloutTest, as the Kustomization's managed resources */
function managed(ns: string): Obj[] | undefined {
	if (!ours(ns)) return undefined;
	if (ns === PAUSED_NS) return pausedManaged();
	const canary = ns === CANARY_NS;
	const steps = [{ traffic: '10%', pause: {} }, { traffic: '50%', pause: {} }, { traffic: '100%' }];
	const kr = {
		apiVersion: 'rollouts.kruise.io/v1beta1',
		kind: 'Rollout',
		metadata: { name: APP, namespace: ns },
		spec: { workloadRef: { apiVersion: 'apps/v1', kind: 'Deployment', name: APP }, strategy: { canary: { steps } } },
		status: {
			phase: canary ? 'Progressing' : 'Healthy',
			canaryStatus: canary && running()?.startsWith('multi') || canary && running() === 'test'
				? { currentStepIndex: 1, currentStepState: 'StepPaused', nextStepIndex: 2, canaryReplicas: 1, canaryReadyReplicas: 1, canaryRevision: 'bk-46', message: 'BatchRelease is at state Ready, rollout-id bk-46, step 1', lastUpdateTime: new Date().toISOString() }
				: canary
				? { currentStepIndex: 2, currentStepState: 'StepUpgrade', lastUpdateTime: new Date().toISOString() }
				: { currentStepIndex: 3, currentStepState: 'Completed', lastUpdateTime: new Date().toISOString() },
			conditions: [{ type: 'Progressing', status: 'True', reason: canary ? 'InRolling' : 'Completed' }]
		}
	};
	/** one RolloutTest of step 1 (`status` as the controller writes it: a phase, and conditions once the job has run) */
	const mkTest = (name: string, status: Obj): Obj => ({
		apiVersion: 'rollout.kuberik.com/v1alpha1',
		kind: 'RolloutTest',
		metadata: { name, namespace: ns },
		spec: { rolloutName: APP, stepIndex: 1, jobTemplate: { template: { spec: { containers: [] } } } },
		status
	});
	const done = (name: string) => ({ phase: 'Succeeded', jobName: `${name}-q8w2m`, conditions: [{ type: 'Ready', status: 'True', reason: 'JobSucceeded', message: 'Test job completed successfully', lastTransitionTime: ago(1) }] });
	const run = (name: string) => ({ phase: 'Running', activePods: 1, jobName: `${name}-x7k2p` });
	const fail = (name: string) => ({ phase: 'Failed', jobName: `${name}-v3n9d`, conditions: [{ type: 'Failed', status: 'True', reason: 'JobFailed', message: 'Test job failed: 2 of 14 contract checks failed', lastTransitionTime: ago(1) }] });
	const queued = () => ({ phase: 'Pending' });
	const mode = canary ? running() : null;
	const tests: Obj[] =
		mode === 'multi'
			? [mkTest('smoke-test', done('smoke-test')), mkTest('api-contract', run('api-contract')), mkTest('load-test', run('load-test')), mkTest('migration-check', queued())]
			: mode === 'multi-8'
				? [mkTest('smoke-test', done('smoke-test')), mkTest('auth-flow', done('auth-flow')), mkTest('basket-totals', done('basket-totals')), mkTest('api-contract', run('api-contract')), mkTest('load-test', run('load-test')), mkTest('checkout-e2e', run('checkout-e2e')), mkTest('migration-check', queued()), mkTest('payment-sandbox', queued())]
			: mode === 'multi-fail'
				? [mkTest('smoke-test', done('smoke-test')), mkTest('api-contract', fail('api-contract')), mkTest('load-test', run('load-test'))]
				: [mkTest('smoke-test', mode === 'test' ? run('smoke-test') : { phase: 'Succeeded' })];
	const res = (o: Obj, gvk: string) => ({ groupVersionKind: gvk, name: (o.metadata as Obj).name, namespace: ns, status: 'Current', message: '', lastModified: ago(1), object: o });
	return [res(kr, 'rollouts.kruise.io/v1beta1/Rollout'), ...tests.map((t) => res(t, 'rollout.kuberik.com/v1alpha1/RolloutTest'))];
}

/**
 * invoice-api prod: a 4-stage canary (10% / 25% / 50% / 100%) PAUSED at Stage 3 with no timer: the Kruise `pause: {}` that waits for
 * a person. Same shapes DeploymentPipelineCard reads: `currentStepIndex` 3 (1-based), `currentStepState: 'StepPaused'`; the stage tests
 * for stages 1 and 2 passed (tests sit on the step before the stage they gate), so the pipeline reads
 * Started > Stage 1 Done > Stage 2 Done > Stage 3 paused (Continue to stage 4 of 4) > Stage 4 Pending > Check Pending.
 */
function pausedManaged(): Obj[] {
	const ns = PAUSED_NS;
	const steps = [{ traffic: '10%', pause: {} }, { traffic: '25%', pause: {} }, { traffic: '50%', pause: {} }, { traffic: '100%' }];
	const kr = {
		apiVersion: 'rollouts.kruise.io/v1beta1',
		kind: 'Rollout',
		metadata: { name: INV, namespace: ns },
		spec: { workloadRef: { apiVersion: 'apps/v1', kind: 'Deployment', name: INV }, strategy: { canary: { steps } } },
		status: {
			phase: 'Progressing',
			canaryStatus: { currentStepIndex: 3, currentStepState: 'StepPaused', lastUpdateTime: new Date().toISOString() },
			conditions: [{ type: 'Progressing', status: 'True', reason: 'InRolling' }]
		}
	};
	const test = (name: string, stepIndex: number) => ({
		apiVersion: 'rollout.kuberik.com/v1alpha1',
		kind: 'RolloutTest',
		metadata: { name, namespace: ns },
		spec: { rolloutName: INV, stepIndex, jobTemplate: { template: { spec: { containers: [] } } } },
		status: { phase: 'Succeeded' }
	});
	const res = (o: Obj, gvk: string) => ({ groupVersionKind: gvk, name: (o.metadata as Obj).name, namespace: ns, status: 'Current', message: '', lastModified: ago(1), object: o });
	return [res(kr, 'rollouts.kruise.io/v1beta1/Rollout'), res(test('smoke-test', 1), 'rollout.kuberik.com/v1alpha1/RolloutTest'), res(test('ledger-contract-test', 2), 'rollout.kuberik.com/v1alpha1/RolloutTest')];
}

/** the film's three checks: the Kustomization, two Prometheus alerts; on the checking place one alert is still pending */
function healthChecks(ns: string): Obj | undefined {
	if (!ours(ns)) return undefined;
	const APP = appOf(ns); // eslint-disable-line @typescript-eslint/no-shadow
	const canary = ns !== CHECK_NS; // every place but the checking one is still in its canary
	const hc = (name: string, display: string, cls: string, status: string, message: string) => ({
		apiVersion: 'kuberik.com/v1alpha1',
		kind: 'HealthCheck',
		metadata: { name, namespace: ns, labels: { app: APP }, annotations: { 'kuberik.com/display-name': display } },
		spec: { class: cls },
		status: { status, message, lastChangeTime: ago(canary ? 4 : 1) }
	});
	return {
		healthChecks: [
			hc(`${APP}-kustomization`, APP, 'kustomization', canary ? 'Pending' : 'Healthy', canary ? 'Waiting for the canary to finish' : 'Kustomization is reconciled'),
			hc(`${APP}-high-latency`, 'HighLatency', 'prometheus-alert', canary ? 'Pending' : 'Healthy', canary ? 'Waiting for the canary to finish' : 'Alert is not firing'),
			hc(`${APP}-high-error-rate`, 'HighErrorRate', 'prometheus-alert', 'Pending', 'Waiting for 5m of samples')
		]
	};
}

/** two PRs merged between 4.45.0 and 4.46.0 that were never released on their own (MOCK ONLY, r5 rollouts lane) */
const BASKET_UNRELEASED = ['bk-45a', 'bk-45b'];
const GH: Record<string, AppFixture> = {
	[INV]: curated(OWNER, INV, INVOICE.releases.map((r) => r.tag), ['Round invoice totals per line item', 'Add the VAT breakdown to the PDF', 'Retry the ledger post once on conflict', 'Stream the invoice export'], undefined, `Initial ${INV} release`),
	/* r5 rollouts lane (Luka: "what happens when it's rolling out more than one change?"): 4.46.0 carries THREE merged PRs, two of them never released
	   on their own (`unreleased`), so the canary and the checking place each roll out 3 changes at once. */
	[APP]: { ...curated(OWNER, APP, [...BASKET.releases.slice(0, -1).map((r) => r.tag), ...BASKET_UNRELEASED, BASKET.releases[BASKET.releases.length - 1].tag], ['Batch basket writes per session', 'Retry inventory reads once on timeout', 'Show the saved-for-later count', 'Drop unused fields from the basket response', 'Cache basket totals per session', 'Trim the basket payload for mobile'], undefined, `Initial ${APP} release`), unreleased: BASKET_UNRELEASED }
};
const MERGE: Record<string, number> = { ...Object.fromEntries([BASKET, INVOICE].flatMap((f) => f.releases.map((r, k) => [r.tag, (f.releases.length - k) * 150 + 20] as const))), [BASKET_UNRELEASED[0]]: 270, [BASKET_UNRELEASED[1]]: 220 };

/** the fleet list's copy of the paused canary: the Kustomization that owns the KruiseRollout (linked to the Rollout by the substitute annotation) and the KruiseRollout itself */
function list(): { kustomizations: Obj[]; kruiseRollouts: Obj[] } {
	const kr = (pausedManaged()[0].object as Obj);
	return {
		kruiseRollouts: [kr],
		kustomizations: [{ apiVersion: 'kustomize.toolkit.fluxcd.io/v1', kind: 'Kustomization', metadata: { name: `${INV}-prod`, namespace: PAUSED_NS, annotations: { 'rollout.kuberik.com/substitute.INVOICE_API_VERSION.from': INV } }, status: { inventory: { entries: [{ id: `${PAUSED_NS}_${INV}_rollouts.kruise.io_Rollout`, v: 'v1beta1' }] } } }]
	};
}

/** OPT-IN, called from dev-mock-api.ts with the auto-rollback set. `install(false)` takes the app out. */
export function install(on = true): void {
	if (!on) {
		setExtraFixtures('overview-film', null);
		setExtraOverview(null);
		return;
	}
	setExtraFixtures('overview-film', { environments: () => [...environmentsOf(BASKET), ...environmentsOf(INVOICE)], rollouts, restamp });
	setExtraOverview({ managed, healthChecks, list });
	const had = registeredExtraApps(); // auto-rollback registered first: add to it, never replace it
	registerExtraApps({ ...had.apps, ...GH }, { ...had.merge, ...MERGE });
}
