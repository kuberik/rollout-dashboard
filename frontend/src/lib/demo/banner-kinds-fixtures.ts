/**
 * FIXTURES, MOCK ONLY: three prod rollouts, one per rollout-page banner kind the base mock never reaches (banner v2).
 * Opt-in: `MOCK_FIXTURES=banner-kinds` (dev-mock-api.ts); inert otherwise. Stacks with `deploy-refused`.
 *
 *   statements-api  prod/default  held-dependency  gate `dependency-statements-api-needs-ledger-svc`: 5.9.0 waits for ledger-svc ~3.2.0 (it serves 3.1.4)
 *   receipt-web     prod/default  pinned           spec.wantedVersion = the running build; 3 newer builds refused
 *   notify-worker   prod/default  paused ("Held")  DeploymentBlocked=True, the message the controller writes while health checks are unhealthy
 *
 * Built with the release-switch fixture builder; the dependency gate and RolloutDependency are the shape the controller writes
 * (status.gateName, status.blockedReleases[].requiredVersion, status.providedVersion).
 */
import { build, environmentsOf, rolloutsOf, type Fixture } from './release-switch-fixtures';
import { hcAgo, SOURCE_CLUSTER } from './mock-data';
import { setExtraFixtures, setExtraHealthChecks } from './extra-fixtures';
import { addExtraApps, curated, OWNER, type AppFixture } from './github-data';

type Obj = Record<string, unknown>;
const PROD = (at: number) => [{ tier: 'prod', site: 'default', wave: 1, cluster: 'prod', at, bake: 'Succeeded' }];

const STATEMENTS = build('statements-api', 'sa', (n) => `5.${n}.0`, 1, 10, PROD(8));
const RECEIPT = build('receipt-web', 'rw', (n) => `2.${n}.0`, 1, 9, PROD(6));
const NOTIFY = build('notify-worker', 'nw', (n) => `1.${n}.0`, 1, 8, [{ ...PROD(7)[0], spec: { healthCheckSelector: { matchLabels: { app: 'notify-worker' } } } }]);

export const BANNER_KINDS_FIXTURES: Fixture[] = [STATEMENTS, RECEIPT, NOTIFY];
export const BANNER_KINDS_APPS = BANNER_KINDS_FIXTURES.map((f) => f.app);
export const BANNER_KINDS_NS = { dependency: 'statements-api-prod-default', pin: 'receipt-web-prod-default', blocked: 'notify-worker-prod-default' } as const;
export const DEPENDENCY_GATE = 'dependency-statements-api-needs-ledger-svc';
export const BLOCKED_MINUTES = 6;
export const BLOCKED_MESSAGE = `Health checks are unhealthy: notify-worker-queue-depth has failed for ${BLOCKED_MINUTES}m.`;
export const BLOCKED_CHECK = 'notify-worker-queue-depth';

/** the check the DeploymentBlocked message names: Unhealthy since the condition's own time, one Threshold observation over its limit */
export function bannerKindsCheck(): Obj {
	const at = hcAgo(BLOCKED_MINUTES);
	return {
		apiVersion: 'kuberik.com/v1alpha1',
		kind: 'HealthCheck',
		metadata: { name: BLOCKED_CHECK, namespace: BANNER_KINDS_NS.blocked, labels: { app: 'notify-worker' }, annotations: { 'kuberik.com/display-name': 'Queue depth' } },
		spec: { class: 'prometheus-alert' },
		status: {
			status: 'Unhealthy',
			message: 'notify-worker queue depth is 1840 messages, above the limit of 500',
			lastChangeTime: at,
			lastErrorTime: at,
			observations: [{ name: 'notify-worker queue depth', kind: 'Threshold', value: '1840', limit: '500', direction: 'Above', unit: 'messages', window: '5m', healthy: false, observedTime: hcAgo(1) }]
		}
	};
}
const checksOne = (ns: string, name: string): Obj | undefined => (ns === BANNER_KINDS_NS.blocked && name === 'notify-worker' ? { healthChecks: [bannerKindsCheck()] } : undefined);
const checksFleet = (): Obj => ({
	rolloutHealthChecks: { items: [{ metadata: { namespace: BANNER_KINDS_NS.blocked, name: 'notify-worker', annotations: { [SOURCE_CLUSTER]: 'prod' } }, healthChecks: [bannerKindsCheck()] }] },
	clusterErrors: []
});

export function bannerKindsRollouts(): Obj[] {
	return BANNER_KINDS_FIXTURES.flatMap(rolloutsOf).map((r) => {
		const o = r as Obj;
		const ns = (o.metadata as { namespace: string }).namespace;
		const st = o.status as Obj;
		const spec = o.spec as Obj;
		if (ns === BANNER_KINDS_NS.dependency) {
			const allowed = (st.availableReleases as { tag: string }[]).slice(0, 8).map((x) => x.tag);
			return { ...o, status: { ...st, gates: [{ name: DEPENDENCY_GATE, kind: 'dependency', allowedVersions: allowed, passing: false }] } };
		}
		if (ns === BANNER_KINDS_NS.pin) return { ...o, spec: { ...spec, wantedVersion: st.currentVersion } };
		if (ns === BANNER_KINDS_NS.blocked) {
			return { ...o, status: { ...st, conditions: [{ type: 'DeploymentBlocked', status: 'True', reason: 'HealthChecksUnhealthy', message: BLOCKED_MESSAGE, lastTransitionTime: hcAgo(BLOCKED_MINUTES) }] } };
		}
		return o;
	});
}

export function bannerKindsDependencies(): Obj[] {
	const blocked = STATEMENTS.releases.slice(8).map((r) => ({ tag: r.tag, version: r.version, requiredVersion: '~3.2.0' }));
	return [
		{
			apiVersion: 'kuberik.com/v1alpha1',
			kind: 'RolloutDependency',
			metadata: { name: 'statements-api-needs-ledger-svc', namespace: BANNER_KINDS_NS.dependency, annotations: { [SOURCE_CLUSTER]: 'prod' } },
			spec: { contract: 'ledger-svc', providerRef: { name: 'ledger-svc', namespace: 'ledger-svc-prod-default' }, rolloutRef: { name: 'statements-api' } },
			status: {
				providedVersion: '3.1.4',
				admittedVersions: [],
				blockedReleases: blocked,
				gateName: DEPENDENCY_GATE,
				conditions: [
					{ type: 'Ready', status: 'True', reason: 'GateSynced', message: 'Gate allows 8 release(s)' },
					{ type: 'Satisfied', status: 'False', reason: 'ConstraintNotSatisfied', message: 'ledger-svc 3.1.4 does not satisfy ~3.2.0' }
				]
			}
		}
	];
}

const GH: Record<string, AppFixture> = Object.fromEntries(
	BANNER_KINDS_FIXTURES.map((f) => [f.app, curated(OWNER, f.app, f.releases.map((r) => r.tag), ['Tune connection pool sizes', 'Add retry budget to outbound calls', 'Cache lookups for 30 seconds'], undefined, `Initial ${f.app} release`)])
);

/** OPT-IN, same contract as deploy-refused's `install`; `install(false)` takes them out. */
export function install(on = true): void {
	if (!on) {
		setExtraFixtures('banner-kinds', null);
		setExtraHealthChecks(null);
		return;
	}
	setExtraFixtures('banner-kinds', { environments: () => BANNER_KINDS_FIXTURES.flatMap(environmentsOf), rollouts: bannerKindsRollouts, dependencies: bannerKindsDependencies });
	setExtraHealthChecks({ one: checksOne, fleet: checksFleet });
	addExtraApps(GH, {});
}
