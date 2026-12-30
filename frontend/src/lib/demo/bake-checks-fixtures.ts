/**
 * BAKE CHECKS, MOCK ONLY. A bake stores no state: a bake is read off each HealthCheck's own status (healthySince,
 * lastChangeTime, lastEvaluatedTime, lastErrorTime) against the Rollout's cutoff, so the fixtures are three Rollouts and their checks, no rows.
 * Three Kruise-canary apps, each with dev and staging on the newest build and ONE prod place that tells one story. Every time is
 * relative to the read (`restamp`, and the health-check hook runs per request).
 *
 *   app           prod place    story
 *   catalog-api   us-east-1     canary at step 2 of 3 BAKING: the gate saw step 2 2m36s ago (`step-start`), the pod check has been Healthy
 *                               since (2m30s of 5m); the Deployment-level check is Pending (Kruise holds the Deployment) and does not gate
 *                               the step; the alert waits for the release
 *   payments-api  us-east-1     CRASH: attempt 2 (a retry 11m ago is the cutoff); the pod check went Unhealthy 4m into its 10m bake, its
 *                               health history cleared, `lastErrorTime` the witness; the alert baked
 *   search-api    eu-west-1     a PATCH at scaled length (`spec.patches.bakePercent` 10 and `version.patches`: 30m -> 3m, 15m -> 90s) with
 *                               a Pending check mid-bake: the latency alert was Healthy, went Pending 24s ago after an earlier 12s Pending, and
 *                               keeps counting (nothing is subtracted, nothing reset); the Kustomization has no `spec.bake` and baked at its first reading
 *
 * Opt-in: `MOCK_FIXTURES=bake-checks` (dev-mock-api.ts); chains to the overview hooks of whatever installed before it, like shipping-api.
 * Never in the demo bundle.
 */
import { registeredExtraApps, registerExtraApps, curated, OWNER, type AppFixture } from './github-data';
import { setExtraFixtures, setExtraOverview, getExtraOverview, keepFailed } from './extra-fixtures';
import { build, environmentsOf, rolloutsOf } from './release-switch-fixtures';

type Obj = Record<string, unknown>;
const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

export const CATALOG = 'catalog-api';
export const PAYMENTS = 'payments-api';
export const SEARCH = 'search-api';
const mk = (app: string, prefix: string, semver: (n: number) => string, bake: string) =>
	build(app, prefix, semver, 18, 22, [
		{ tier: 'dev', site: 'default', wave: 1, cluster: 'dev', at: 22, bake: 'Succeeded' },
		{ tier: 'staging', site: 'default', wave: 1, cluster: 'dev', at: 22, bake: 'Succeeded' },
		{ tier: 'prod', site: app === SEARCH ? 'eu-west-1' : 'us-east-1', wave: 1, cluster: 'prod', at: 22, bake }
	]);
const CAT = mk(CATALOG, 'ca', (n) => `3.${n}.0`, 'Deploying');
const PAY = mk(PAYMENTS, 'pa', (n) => `5.${n}.0`, 'Failed');
const SRC = mk(SEARCH, 'sr', (n) => `2.${n}.1`, 'InProgress');
const FIXTURES = [CAT, PAY, SRC];
const prodNs = (app: string) => (app === SEARCH ? `${app}-prod-eu-west-1` : `${app}-prod-us-east-1`);
const appOfNs = (ns: string) => [CATALOG, PAYMENTS, SEARCH].find((a) => prodNs(a) === ns);

export const BAKE_CHECKS_ROUTES = {
	baking: `/rollouts/prod/${prodNs(CATALOG)}/${CATALOG}`,
	failed: `/rollouts/prod/${prodNs(PAYMENTS)}/${PAYMENTS}`,
	patch: `/rollouts/prod/${prodNs(SEARCH)}/${SEARCH}`
};

const crash = (ns: string): Obj => ({
	name: `${PAYMENTS}-pods`,
	namespace: ns,
	class: 'kstatus',
	message: 'CrashLoopBackOff: payments-api-7d9f5 restarted 6 times',
	failures: [{ source: `Pod ${ns}/payments-api-7d9f5`, kind: 'CrashLoop', reason: 'CrashLoopBackOff', message: 'payments-api-7d9f5 restarted 6 times, last exit 137 (OOMKilled)', severity: 'Critical', rollsBack: true, why: 'AtOrAboveThreshold' }]
});

function head(app: string): Obj {
	const f = FIXTURES.find((x) => x.app === app)!;
	const r = f.releases[f.releases.length - 1];
	const base: Obj = { id: 1, version: { tag: r.tag, version: r.version, revision: r.revision, created: r.created, ...(app === SEARCH ? { patches: f.releases[f.releases.length - 2].tag } : {}) }, deployKind: 'Automatic', triggeredBy: { kind: 'System', name: 'rollout-controller' } };
	if (app === CATALOG) return { ...base, timestamp: ago(11), attempt: 1, bakeStatus: 'Deploying', bakeStatusMessage: 'Waiting for the canary to finish.' };
	/* attempt 2: a retry 11m ago is the cutoff (the later of the deploy and the retry); the pod check failed 4m into its bake */
	if (app === PAYMENTS) return { ...base, timestamp: ago(18), lastRetryTimestamp: ago(11), attempt: 2, bakeStatus: 'Failed', bakeStartTime: ago(8), bakeEndTime: ago(4), bakeStatusMessage: '1 of 2 health checks failed', failedHealthChecks: [crash(prodNs(app))] };
	return { ...base, timestamp: ago(5), attempt: 1, bakeStatus: 'InProgress', bakeStartTime: ago(4) };
}

function shape(r: Obj): Obj {
	const m = r.metadata as { namespace: string };
	const app = appOfNs(m.namespace);
	if (!app) return r;
	const st = r.status as Obj;
	/* no bakeTime or deployTimeout: the checks carry their own spec.bake. The patch place scales every bake to 10% (floored at each check's minTime). */
	const spec: Obj = { ...(r.spec as Obj), healthCheckSelector: { matchLabels: { app } }, ...(app === SEARCH ? { patches: { bakePercent: 10 } } : {}) };
	return { ...r, spec, status: { ...st, history: [head(app), ...((st.history as Obj[] | undefined) ?? []).slice(1)] } };
}
const rollouts = (): Obj[] => FIXTURES.flatMap((f) => rolloutsOf(f)).map((r) => shape(r as Obj));

/** cached rollouts re-read their times: the head's ages are relative to THIS read */
function restamp(r: Obj): void {
	const m = r.metadata as { namespace?: string; name?: string } | undefined;
	const app = m?.namespace ? appOfNs(m.namespace) : undefined;
	if (!app || m!.name !== app) return;
	const st = r.status as { history?: Obj[] };
	if (st.history?.[0]) {
		const fresh = head(app);
		for (const k of ['timestamp', 'lastRetryTimestamp', 'bakeStartTime', 'bakeEndTime']) {
			if (fresh[k]) st.history[0][k] = fresh[k];
			else delete st.history[0][k];
		}
	}
}

const STEPS = [{ traffic: '10%', pause: {} }, { traffic: '50%', pause: {} }, { traffic: '100%' }];
/** the KruiseRollout and the stage-1 RolloutTest: catalog-api is at step 2 (paused, baking), the others have finished their canary */
function managed(ns: string): Obj[] | undefined {
	const app = appOfNs(ns);
	if (!app) return undefined;
	const mid = app === CATALOG;
	const failed = app === PAYMENTS;
	const kr = {
		apiVersion: 'rollouts.kruise.io/v1beta1',
		kind: 'Rollout',
		metadata: { name: app, namespace: ns, ...(mid ? { annotations: { 'internal.rollout.kuberik.io/step-start': `ca-22/1.1/2@${ago(2.6)}` } } : {}) },
		spec: { workloadRef: { apiVersion: 'apps/v1', kind: 'Deployment', name: app }, strategy: { canary: { steps: STEPS } } },
		status: {
			phase: mid ? 'Progressing' : 'Healthy',
			canaryStatus: mid
				? { currentStepIndex: 2, currentStepState: 'StepPaused', nextStepIndex: 3, canaryReplicas: 2, canaryReadyReplicas: 2, canaryRevision: 'ca-22', message: 'BatchRelease is at state Ready, step 2', lastUpdateTime: ago(2.5) }
				: { currentStepIndex: 3, currentStepState: 'Completed', lastUpdateTime: ago(failed ? 12 : 4) },
			conditions: [{ type: 'Progressing', status: 'True', reason: mid ? 'InRolling' : 'Completed' }]
		}
	};
	const test = { apiVersion: 'rollout.kuberik.com/v1alpha1', kind: 'RolloutTest', metadata: { name: 'smoke-test', namespace: ns }, spec: { rolloutName: app, stepIndex: 1, jobTemplate: { template: { spec: { containers: [] } } } }, status: { phase: 'Succeeded' } };
	const res = (o: Obj, gvk: string) => ({ groupVersionKind: gvk, name: (o.metadata as Obj).name, namespace: ns, status: 'Current', message: '', lastModified: ago(1), object: o });
	return [res(kr, 'rollouts.kruise.io/v1beta1/Rollout'), res(test, 'rollout.kuberik.com/v1alpha1/RolloutTest')];
}

/**
 * the place's checks, as the controller leaves them: each carries the health history the bake rule reads (healthySince), the producer it came from (`spec.sourceRef`) and its own `spec.bake`.
 */
function healthChecks(ns: string): Obj | undefined {
	const app = appOfNs(ns);
	if (!app) return undefined;
	const rhc = (name: string) => ({ apiVersion: 'kuberik.com/v1alpha1', kind: 'ResourceHealthCheck', name: `${app}-${name}` });
	const alert = (name: string) => ({ apiVersion: 'kuberik.com/v1alpha1', kind: 'PrometheusAlertCheck', name: `${app}-${name}` });
	const hc = (name: string, display: string, cls: string, sourceRef: Obj | null, status: Obj, bake?: Obj): Obj => ({
		apiVersion: 'kuberik.com/v1alpha1',
		kind: 'HealthCheck',
		metadata: { name: `${app}-${name}`, namespace: ns, labels: { app }, annotations: { 'kuberik.com/display-name': display } },
		spec: { class: cls, ...(sourceRef ? { sourceRef } : {}), ...(bake ? { bake } : {}) },
		status
	});
	/* Healthy since `since` minutes ago, read `read` minutes ago */
	const okS = (msg: string, since: number, extra: Obj = {}, read = 0.1) => ({ status: 'Healthy', message: msg, lastChangeTime: ago(since), healthySince: ago(since), lastEvaluatedTime: ago(read), ...extra });
	const pend = (msg: string, since: number, extra: Obj = {}) => ({ status: 'Pending', message: msg, lastChangeTime: ago(since), lastEvaluatedTime: ago(0.1), ...extra });
	if (app === CATALOG)
		return {
			healthChecks: [
				/* the pod check joined with the canary pods at step 2: Healthy 2m30s, the bake counts from the gate's step-start */
				hc('pods', 'Pods', 'kstatus', rhc('pods'), okS('4 pods ready', 2.5), { time: '5m', timeout: '20m' }),
				/* a Deployment-level check is Pending while Kruise holds the Deployment: it does not gate the step */
				hc('deployment', 'Deployment', 'kstatus', rhc('deployment'), pend('Deployment is paused by the rollout', 11), { time: '5m', timeout: '20m' }),
				hc('high-latency', 'HighLatency', 'prometheus-alert', alert('high-latency'), pend('Waiting for the canary to finish', 6), { time: '5m', timeout: '20m' })
			]
		};
	if (app === PAYMENTS)
		return {
			healthChecks: [
				/* crashed 4m ago: Unhealthy clears healthySince and the hold history; lastErrorTime is the witness the bake rule reads */
				hc('pods', 'Pods', 'kstatus', rhc('pods'), {
					status: 'Unhealthy',
					message: 'CrashLoopBackOff: payments-api-7d9f5 restarted 6 times',
					lastChangeTime: ago(4),
					lastErrorTime: ago(4),
					lastEvaluatedTime: ago(0.3),
					observations: [{ name: 'Pod payments-api-7d9f5', kind: 'State', value: 'CrashLoopBackOff', healthy: false, message: 'restarted 6 times, last exit 137 (OOMKilled)', observedTime: ago(1) }]
				}, { time: '10m', timeout: '25m' }),
				hc('high-error-rate', 'HighErrorRate', 'prometheus-alert', alert('high-error-rate'), okS('Alert is not firing', 8), { time: '5m' })
			]
		};
	return {
		healthChecks: [
			/* 30m x 10% = 3m, Healthy 2m30s */
			hc('pods', 'Pods', 'kstatus', rhc('pods'), okS('All pods ready', 2.5), { time: '30m', minTime: '3m' }),
			/* 15m x 10% = 90s (the floor). Healthy since 1m12s ago, Pending for the last 24s: the clock keeps running (72s), the check is waited for */
			hc('high-latency', 'HighLatency', 'prometheus-alert', alert('high-latency'),
				pend('Waiting for 90s of samples', 0.4, {
					healthySince: ago(1.2)
				}), { time: '15m', minTime: '90s', timeout: '20m' }),
			/* no spec.bake: baked at its first fresh Healthy reading */
			hc('kustomization', app, 'kustomization', null, okS('Kustomization is reconciled', 4))
		]
	};
}

const TITLES = ['Page the catalog search results', 'Cache category trees per tenant', 'Index variants by size', 'Drop the legacy price field'];
const GH: Record<string, AppFixture> = Object.fromEntries(FIXTURES.map((f) => [f.app, curated(OWNER, f.app, f.releases.map((r) => r.tag), TITLES, undefined, `Initial ${f.app} release`)]));
const MERGE: Record<string, number> = Object.fromEntries(FIXTURES.flatMap((f) => f.releases.map((r, k) => [r.tag, (f.releases.length - k) * 150 + 20] as const)));

/** OPT-IN (`MOCK_FIXTURES=bake-checks`). Name it AFTER auto-rollback / film-app: it chains to their overview hooks. `install(false)` takes the apps out. */
export function install(on = true): void {
	if (!on) {
		setExtraFixtures('bake-checks', null);
		keepFailed(prodNs(PAYMENTS), PAYMENTS, false);
		return;
	}
	keepFailed(prodNs(PAYMENTS), PAYMENTS, true);
	setExtraFixtures('bake-checks', { environments: () => FIXTURES.flatMap((f) => environmentsOf(f)), rollouts, restamp });
	const prev = getExtraOverview();
	setExtraOverview({
		managed: (ns) => managed(ns) ?? prev?.managed(ns),
		healthChecks: (ns) => healthChecks(ns) ?? prev?.healthChecks(ns),
		list: () => prev?.list?.() ?? { kustomizations: [], kruiseRollouts: [] }
	});
	const had = registeredExtraApps();
	registerExtraApps({ ...had.apps, ...GH }, { ...had.merge, ...MERGE });
}
