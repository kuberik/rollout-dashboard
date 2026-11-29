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
 * Every time is relative to the read (`restamp`), so a capture at any moment reads the same ages.
 */
import { registerExtraApps, registeredExtraApps, curated, OWNER, type AppFixture } from './github-data';
import { setExtraFixtures, setExtraOverview } from './extra-fixtures';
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
const CANARY_NS = `${APP}-prod-us-east-1`;
const CHECK_NS = `${APP}-prod-us-east-2`;
export const OVERVIEW_FILM_ROUTES = { canary: `/rollouts/prod/${CANARY_NS}/${APP}`, checking: `/rollouts/prod/${CHECK_NS}/${APP}` };

const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const ours = (ns: string) => ns === CANARY_NS || ns === CHECK_NS;

function shape(r: Obj): Obj {
	const m = r.metadata as { namespace: string };
	if (!ours(m.namespace)) return r;
	return { ...r, spec: { ...(r.spec as Obj), bakeTime: '5m', healthCheckSelector: { matchLabels: { app: APP } } } };
}
const rollouts = (): Obj[] => rolloutsOf(BASKET).map((r) => shape(r as Obj));

/** head ages: the canary started 4m ago, the checking place's window opened 2m ago */
const HEAD_AGE: Record<string, { at: number; bake?: number }> = { [CANARY_NS]: { at: 4 }, [CHECK_NS]: { at: 9, bake: 2 } };
function restamp(r: Obj): void {
	const m = r.metadata as { namespace?: string; name?: string } | undefined;
	const want = m?.namespace && m.name === APP ? HEAD_AGE[m.namespace] : undefined;
	const head = (r.status as { history?: Obj[] } | undefined)?.history?.[0];
	if (!want || !head) return;
	head.timestamp = ago(want.at);
	if (want.bake != null) head.bakeStartTime = ago(want.bake);
	else delete head.bakeStartTime;
}

/** the KruiseRollout and the stage-1 RolloutTest, as the Kustomization's managed resources */
function managed(ns: string): Obj[] | undefined {
	if (!ours(ns)) return undefined;
	const canary = ns === CANARY_NS;
	const steps = [{ traffic: '10%', pause: {} }, { traffic: '50%', pause: {} }, { traffic: '100%' }];
	const kr = {
		apiVersion: 'rollouts.kruise.io/v1beta1',
		kind: 'Rollout',
		metadata: { name: APP, namespace: ns },
		spec: { workloadRef: { apiVersion: 'apps/v1', kind: 'Deployment', name: APP }, strategy: { canary: { steps } } },
		status: {
			phase: canary ? 'Progressing' : 'Healthy',
			canaryStatus: canary
				? { currentStepIndex: 2, currentStepState: 'StepUpgrade', lastUpdateTime: new Date().toISOString() }
				: { currentStepIndex: 3, currentStepState: 'Completed', lastUpdateTime: new Date().toISOString() },
			conditions: [{ type: 'Progressing', status: 'True', reason: canary ? 'InRolling' : 'Completed' }]
		}
	};
	const test = {
		apiVersion: 'rollout.kuberik.com/v1alpha1',
		kind: 'RolloutTest',
		metadata: { name: 'smoke-test', namespace: ns },
		spec: { rolloutName: APP, stepIndex: 1, jobTemplate: { template: { spec: { containers: [] } } } },
		status: { phase: 'Succeeded' }
	};
	const res = (o: Obj, gvk: string) => ({ groupVersionKind: gvk, name: (o.metadata as Obj).name, namespace: ns, status: 'Current', message: '', lastModified: ago(1), object: o });
	return [res(kr, 'rollouts.kruise.io/v1beta1/Rollout'), res(test, 'rollout.kuberik.com/v1alpha1/RolloutTest')];
}

/** the film's three checks: the Kustomization, two Prometheus alerts; on the checking place one alert is still pending */
function healthChecks(ns: string): Obj | undefined {
	if (!ours(ns)) return undefined;
	const canary = ns === CANARY_NS;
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

const GH: Record<string, AppFixture> = {
	[APP]: curated(OWNER, APP, BASKET.releases.map((r) => r.tag), ['Batch basket writes per session', 'Retry inventory reads once on timeout', 'Show the saved-for-later count', 'Trim the basket payload for mobile'], undefined, `Initial ${APP} release`)
};
const MERGE: Record<string, number> = Object.fromEntries(BASKET.releases.map((r, k) => [r.tag, (BASKET.releases.length - k) * 150 + 20] as const));

/** OPT-IN, called from dev-mock-api.ts with the auto-rollback set. `install(false)` takes the app out. */
export function install(on = true): void {
	if (!on) {
		setExtraFixtures('overview-film', null);
		setExtraOverview(null);
		return;
	}
	setExtraFixtures('overview-film', { environments: () => environmentsOf(BASKET), rollouts, restamp });
	setExtraOverview({ managed, healthChecks });
	const had = registeredExtraApps(); // auto-rollback registered first: add to it, never replace it
	registerExtraApps({ ...had.apps, ...GH }, { ...had.merge, ...MERGE });
}
