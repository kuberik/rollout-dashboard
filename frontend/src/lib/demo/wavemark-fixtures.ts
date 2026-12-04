/**
 * WAVEMARK, MOCK ONLY (exp/wavemark). Three apps whose PROD node has several sites in MIXED states, so the rollout Overview's environment
 * strip (PromotionLane `sites`, EnvRow; `?opt=wavemark | wavedots | wavebar`) shows what one mark per node has to say.
 *
 *   OPT-IN: `MOCK_FIXTURES=auto-rollback,film-app,wavemark` (dev-mock-api.ts). Without it nothing here is imported. Additive: name it AFTER
 *   auto-rollback and film-app, whose registered apps it adds to.
 *
 *   app            dev        staging      prod sites (wave: state)
 *   cart-pricing   healthy    healthy      us-east-1 (1) DEPLOYING newest      eu-west-1 (2) healthy, previous build
 *   order-router   healthy    DEPLOYING    us-east-1 (1) CHECKING              eu-west-1 (2) HELD by a rule      ap-southeast-2 (2) healthy
 *   fraud-scorer   healthy    HELD (appr.) us-east-1 (1) FAILED (a check)      eu-west-1 (2) DEPLOYING           eu-central-1 (2) CHECKING
 *                                          ap-southeast-2 (3) HELD by a rule   ap-northeast-1 (3) healthy        sa-east-1 (3) healthy
 *   ledger-sync    healthy    healthy      12 sites over 3 waves: 10 ROLLED BACK (build 4 failed, auto-rolled back to 3), 2 healthy on 3
 *                                          (AD r3: the longest phrase the strip can say, "Rolled back 10 of 12", must hold one line at 360)
 *
 * Shapes are the ones the other fixture sets use: places come from release-switch-fixtures.ts `build` (one namespace per site, `<app>-prod-<site>`,
 * `wave` on the Environment); a failed head is home-asks-fixtures.ts' (bake Failed, failedHealthChecks snapshot, an Unhealthy HealthCheck, the failure
 * kept past the scenario heal); a held place is a promotion gate that refuses the newest build; staging's approval is home-asks' approval gate.
 * Every time is `ago(m)` of THIS read (`restamp`), so a capture at any moment reads the same ages.
 */
import { SOURCE_CLUSTER } from './mock-data';
import { addExtraApps, curated, OWNER, type AppFixture } from './github-data';
import { setExtraFixtures, setExtraHealthChecks, keepFailed } from './extra-fixtures';
import { build, environmentsOf, rolloutsOf, type Fixture } from './release-switch-fixtures';

type Obj = Record<string, unknown>;
const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

/** what a place is doing; `held` = a rule refuses the newest build, `approval` = an approval gate does */
export type Kind = 'rest' | 'deploying' | 'checking' | 'failed' | 'held' | 'approval' | 'rolledBack';
type SiteSpec = { tier: 'dev' | 'staging' | 'prod'; site: string; wave: number; at: number; kind: Kind };
type Spec = { app: string; prefix: string; titles: string[]; sites: SiteSpec[] };

const LAST = 5;
const DEPLOYING_MSG = 'Waiting for health checks to become healthy before starting bake.';
const CHECKING_MSG = 'checking';
const S = (tier: SiteSpec['tier'], site: string, wave: number, at: number, kind: Kind): SiteSpec => ({ tier, site, wave, at, kind });

export const SPECS: Spec[] = [
	{
		app: 'cart-pricing', prefix: 'cpx2',
		titles: ['Cache price rules per region', 'Round totals after tax, not before', 'Apply bundle discounts once per cart', 'Skip repricing on unchanged carts'],
		sites: [S('dev', 'default', 1, 5, 'rest'), S('staging', 'default', 1, 5, 'rest'), S('prod', 'us-east-1', 1, 5, 'deploying'), S('prod', 'eu-west-1', 2, 4, 'rest')]
	},
	{
		app: 'order-router', prefix: 'orx3',
		titles: ['Route split shipments by warehouse', 'Prefer the nearest warehouse with stock', 'Retry failed handoffs with backoff', 'Add a dead-letter queue for routing errors'],
		sites: [S('dev', 'default', 1, 5, 'rest'), S('staging', 'default', 1, 5, 'deploying'), S('prod', 'us-east-1', 1, 4, 'checking'), S('prod', 'eu-west-1', 2, 3, 'held'), S('prod', 'ap-southeast-2', 2, 3, 'rest')]
	},
	{
		app: 'fraud-scorer', prefix: 'fsx4',
		titles: ['Score returning customers separately', 'Lower the review threshold for new cards', 'Cache device fingerprints for an hour', 'Flag mismatched billing countries'],
		sites: [
			S('dev', 'default', 1, 5, 'rest'), S('staging', 'default', 1, 4, 'approval'),
			S('prod', 'us-east-1', 1, 4, 'failed'), S('prod', 'eu-west-1', 2, 4, 'deploying'), S('prod', 'eu-central-1', 2, 4, 'checking'),
			S('prod', 'ap-southeast-2', 3, 3, 'held'), S('prod', 'ap-northeast-1', 3, 3, 'rest'), S('prod', 'sa-east-1', 3, 3, 'rest')
		]
	},
	{
		/* AD r3: 12 sites, 10 rolled back: the longest count phrase ("Rolled back 10 of 12") at the widest site count */
		app: 'ledger-sync', prefix: 'lsx6',
		titles: ['Batch ledger writes per account', 'Reconcile settlements every five minutes', 'Write journal entries in one transaction', 'Drop the legacy posting queue'],
		sites: [
			S('dev', 'default', 1, 5, 'rest'), S('staging', 'default', 1, 5, 'rest'),
			...['us-east-1', 'eu-west-1'].map((x) => S('prod', x, 1, 3, 'rolledBack')),
			...['us-west-2', 'eu-central-1', 'ap-southeast-1', 'ap-northeast-1'].map((x) => S('prod', x, 2, 3, 'rolledBack')),
			...['ap-southeast-2', 'ap-south-1', 'ca-central-1', 'sa-east-1'].map((x) => S('prod', x, 3, 3, 'rolledBack')),
			S('prod', 'eu-north-1', 3, 3, 'rest'), S('prod', 'me-south-1', 3, 3, 'rest')
		]
	}
];

const BAKE: Record<Kind, { bake: string; msg?: string }> = {
	rest: { bake: 'Succeeded' }, held: { bake: 'Succeeded' }, approval: { bake: 'Succeeded' }, rolledBack: { bake: 'Succeeded' },
	deploying: { bake: 'Deploying', msg: DEPLOYING_MSG }, checking: { bake: 'InProgress', msg: CHECKING_MSG }, failed: { bake: 'Failed' }
};
const NS = (s: Spec, x: SiteSpec) => (x.tier === 'prod' ? `${s.app}-prod-${x.site}` : `${s.app}-${x.tier}`);
const tagOf = (s: Spec, n: number) => `${s.prefix}-${String(n).padStart(2, '0')}`;
const fixtureOf = (s: Spec): Fixture =>
	build(s.app, s.prefix, (n) => `2.${n}.0`, 1, LAST, s.sites.map((x) => ({ tier: x.tier, site: x.site, wave: x.wave, cluster: x.tier === 'prod' ? 'prod' : 'dev', at: x.at, ...BAKE[x.kind] })));

/** minutes before now build n was created (the newest 40 minutes ago, one every 150) */
const createdMin = (n: number) => 40 + (LAST - n) * 150;
const FAIL_AGE = 22;

const failedCheck = (app: string, ns: string) => {
	const o = { name: 'fraud decision latency', kind: 'Threshold', value: '640', limit: '400', direction: 'Above', unit: 'ms', window: '5m', healthy: false, message: 'service:fraud-scorer, env:prod' };
	const obs = (m: number): Obj => ({ ...o, observedTime: ago(m) });
	return {
		name: `${app}-datadog`, message: '1 of 4 monitors alerting', snap: [obs(9)],
		object: { apiVersion: 'kuberik.com/v1alpha1', kind: 'HealthCheck', metadata: { name: `${app}-datadog`, namespace: ns, labels: { app }, annotations: { 'kuberik.com/display-name': 'Datadog monitors' } }, spec: { class: 'datadog' }, status: { status: 'Unhealthy', message: '1 of 4 monitors alerting', lastChangeTime: ago(9), lastErrorTime: ago(1), observations: [obs(1)] } }
	};
};

/** one generated rollout, every time re-read from now; the failed head and the approval gate are added here */
function shape(s: Spec, f: Fixture, r: Obj): Obj {
	const m = r.metadata as { namespace: string };
	const st = r.status as Obj;
	const x = s.sites.find((y) => NS(s, y) === m.namespace)!;
	const rel = (n: number) => f.releases[n - 1];
	const availableReleases = f.releases.map((y, i) => ({ ...y, created: ago(createdMin(i + 1)) }));
	const history = (st.history as Obj[]).map((h, i) => {
		const n = x.at - i;
		const base = { ...h, version: { tag: rel(n).tag, version: rel(n).version, revision: rel(n).revision, created: availableReleases[n - 1].created }, triggeredBy: { kind: 'System', name: 'System' }, deployKind: 'Automatic' };
		if (i !== 0) return { ...base, bakeStatus: 'Succeeded', timestamp: ago(createdMin(n) - 10), bakeStartTime: ago(createdMin(n) - 12), bakeEndTime: ago(createdMin(n) - 22) };
		switch (x.kind) {
			case 'deploying': return { ...base, timestamp: ago(4) };
			case 'checking': return { ...base, timestamp: ago(9), bakeStartTime: ago(7) };
			case 'failed': {
				const c = failedCheck(s.app, m.namespace);
				return { ...base, timestamp: ago(FAIL_AGE), bakeStartTime: ago(FAIL_AGE - 2), bakeEndTime: ago(7), bakeStatus: 'Failed', bakeStatusMessage: c.message, failedHealthChecks: [{ name: c.name, namespace: m.namespace, message: c.message, observations: c.snap }] };
			}
			default: return { ...base, timestamp: ago(createdMin(n) - 10), bakeStartTime: ago(createdMin(n) - 12), bakeEndTime: ago(createdMin(n) - 22) };
		}
	});
	/* rolled back: build at+1 failed its bake and the controller deployed build `at` again (auto-rollback-fixtures.ts' shape: an AutoRollback head with
	   `rollbackOf`, the failed entry under it, the AutoRollback condition RolledBack), so the place reads "Rolled back" for the fresh window */
	if (x.kind === 'rolledBack') {
		const bad = rel(x.at + 1);
		const id0 = Number((history[0] as { id?: number }).id ?? x.at);
		const failed = { id: id0 + 1, version: { tag: bad.tag, version: bad.version, revision: bad.revision, created: availableReleases[x.at].created }, timestamp: ago(36), bakeStartTime: ago(35), bakeEndTime: ago(31), bakeStatus: 'Failed', bakeStatusMessage: 'RolloutTest ledger-smoke-test failed', triggeredBy: { kind: 'System', name: 'System' }, deployKind: 'Automatic' };
		const back = { ...history[0], id: id0 + 2, timestamp: ago(30), bakeStartTime: ago(30), bakeEndTime: ago(25), bakeStatus: 'Succeeded', deployKind: 'AutoRollback', rollbackOf: id0 + 1, message: `Automatic rollback: ${bad.version} failed bake (RolloutTest ledger-smoke-test)` };
		history.unshift(back, failed);
		const conditions = [...((st.conditions as Obj[]) ?? []), { type: 'AutoRollback', status: 'True', reason: 'RolledBack', message: `Rolled back ${bad.version} to ${rel(x.at).version}: RolloutTest ledger-smoke-test failed`, lastTransitionTime: ago(30) }];
		return { ...r, status: { ...st, availableReleases, history, conditions } };
	}
	const out: Obj = { ...r, status: { ...st, availableReleases, history } };
	if (x.kind === 'failed') (out as { spec: Obj }).spec = { ...(r.spec as Obj), healthCheckSelector: { matchLabels: { app: s.app } } };
	if (x.kind === 'approval') {
		const allowed = f.releases.slice(0, x.at).map((y) => y.tag);
		(out.status as Obj).gates = [...((st.gates as Obj[]) ?? []), { name: `approval-gate-${s.prefix}`, kind: 'approval', allowedVersions: allowed, passing: false, message: 'Gate does not allow any release candidate' }];
	}
	/* held by a rule: a closed deploy window (the base mock's schedule gate shape, `schedule-gate-*`); the newest build has passed every tier below and only the clock refuses it here */
	if (x.kind === 'held') {
		/* the promotion order has cleared (staging finished that build), so the clock is the only thing left that refuses it: chain sequencing would otherwise read "waiting", never "held" (held.ts) */
		const stg = s.sites.find((y) => y.tier === 'staging')!;
		const cleared = f.releases.slice(0, stg.kind === 'deploying' ? stg.at - 1 : stg.at).map((y) => y.tag);
		const gates = ((st.gates as Obj[]) ?? []).map((g) => (g.kind === 'promotion' ? { ...g, allowedVersions: cleared, passing: true } : g));
		(out.status as Obj).gates = [...gates, { name: `schedule-gate-${s.prefix}`, kind: 'schedule', passing: false, message: 'Outside the prod deploy window' }];
	}
	return out;
}

const fixtures = (): { s: Spec; f: Fixture }[] => SPECS.map((s) => ({ s, f: fixtureOf(s) }));
const rollouts = (): Obj[] => fixtures().flatMap(({ s, f }) => rolloutsOf(f).map((r) => shape(s, f, r as Obj)));
const failingSite = (s: Spec) => s.sites.find((x) => x.kind === 'failed');

/** the cached rollouts re-read their times (history stamps, release `created`, the failed head's snapshot), matched by build tag so an approval applied in memory keeps its gate */
function restamp(r: Obj): void {
	const m = r.metadata as { namespace?: string; name?: string } | undefined;
	const hit = fixtures().find(({ s }) => s.app === m?.name && m.namespace?.startsWith(`${s.app}-`));
	if (!hit) return;
	const fresh = rolloutsOf(hit.f).map((x) => shape(hit.s, hit.f, x as Obj)).find((x) => (x.metadata as { namespace: string }).namespace === m!.namespace);
	if (!fresh) return;
	const fs = fresh.status as { availableReleases: Obj[]; history: Obj[] };
	const st = r.status as { availableReleases?: Obj[]; history?: Obj[] };
	const byTag = new Map([...fs.history].reverse().map((h) => [(h.version as { tag: string }).tag + '|' + String(h.deployKind ?? ''), h] as const));
	st.availableReleases = fs.availableReleases;
	st.history = (st.history ?? []).map((h) => {
		const f = byTag.get((h.version as { tag: string }).tag + '|' + String(h.deployKind ?? ''));
		return f && h.bakeStatus === f.bakeStatus ? { ...f, ...h, timestamp: f.timestamp, bakeStartTime: f.bakeStartTime, bakeEndTime: f.bakeEndTime, ...(f.failedHealthChecks ? { failedHealthChecks: f.failedHealthChecks } : {}), version: f.version } : h;
	});
}

const checksOne = (ns: string, name: string): Obj | undefined => {
	const s = SPECS.find((y) => y.app === name);
	const x = s && failingSite(s);
	return s && x && NS(s, x) === ns ? { healthChecks: [failedCheck(s.app, ns).object] } : undefined;
};
const checksFleet = (): Obj => ({
	rolloutHealthChecks: { items: SPECS.flatMap((s) => { const x = failingSite(s); return x ? [{ metadata: { namespace: NS(s, x), name: s.app, annotations: { [SOURCE_CLUSTER]: 'prod' } }, healthChecks: [failedCheck(s.app, NS(s, x)).object] }] : []; }) },
	clusterErrors: []
});

const GH: Record<string, AppFixture> = Object.fromEntries(SPECS.map((s) => [s.app, curated(OWNER, s.app, Array.from({ length: LAST }, (_, k) => tagOf(s, k + 1)), s.titles, undefined, `Initial ${s.app} release`)]));
const MERGE: Record<string, number> = Object.fromEntries(SPECS.flatMap((s) => Array.from({ length: LAST }, (_, k) => [tagOf(s, k + 1), createdMin(k + 1) + 20] as const)));

/** OPT-IN, called from dev-mock-api.ts before the state is built. `install(false)` takes the apps out. */
export function install(on = true): void {
	for (const s of SPECS) { const x = failingSite(s); if (x) keepFailed(NS(s, x), s.app, on); }
	setExtraHealthChecks(on ? { one: checksOne, fleet: checksFleet } : null);
	setExtraFixtures('wavemark', on ? { environments: () => fixtures().flatMap(({ f }) => environmentsOf(f)), rollouts, restamp } : null);
	if (on) addExtraApps(GH, MERGE); /* ADD to the registry (auto-rollback, film-app, release-switch registered first), never replace it */
}
