/**
 * SHIPPING-API, MOCK ONLY (exp/app-page-film). One rich app for the app page (/apps/shipping-api): every state the page draws, true on every
 * page (Apps list, Rollouts, rollout Overview / History / Gates, Progress, Activity). Releases 3.20.0 .. 3.28.0, one PR title each.
 *
 *   OPT-IN: installed by the `film-app` flag (film-app-fixtures.ts install()). Without it nothing here is imported.
 *
 *   place                  build   state
 *   dev (default)          3.28.0  InProgress: checking, 2m into the 5m bake
 *   staging (default)      3.27.0  Failed 12m ago: Prometheus alert HighErrorRate (1 of 3 checks). Staging has no spec.autoRollback: nothing rolled back
 *   prod us-east-1 (w1)    3.26.0  Succeeded 3h ago. Yesterday (~20h ago) 3.25.0 failed its bake (HighErrorRate) and was AUTOMATICALLY rolled back to 3.24.0
 *   prod eu-west-1 (w2)    3.26.0  Deploying now
 *   prod us-east-2 (w2)    3.26.0  Succeeded
 *   prod ap-southeast-2    3.24.0  3.26.0 HELD (wave 3: an approval nobody has given, and wave 2 not finished)
 *   prod eu-central-1      3.24.0  wave-3 follower: waits for its leader ap-southeast-2 (the approval holds the leader; held.ts: a chain upstream is a wait, not a hold)
 *
 * Every place has three HealthChecks (a Kustomization, HighLatency, HighErrorRate); Resources come from the generic managed-resources route.
 * Every time is relative to the read (`restamp`): a capture at any moment reads the same ages. Deploys run 3.20 .. 3.28 over ~6 days, so the
 * app's 7-day Summary and Recent activity have content.
 */
import { ckAllowedFrom, upstreamPlaces } from './mock-data';
import { registeredExtraApps, registerExtraApps, curated, OWNER, type AppFixture } from './github-data';
import { setExtraFixtures, setExtraOverview, getExtraOverview, keepFailed } from './extra-fixtures';
import { anchoredBakeStart, anchoredBakeTime } from './anchored-bake';
import { build, environmentsOf, rolloutsOf } from './release-switch-fixtures';

type Obj = Record<string, unknown>;
export const SHIPPING_APP = 'shipping-api';
const APP = SHIPPING_APP;
const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

/**
 * The review example (app-page-film, 2026-12-03): wave 2 is done (eu-west-1 Succeeded on 3.26.0), so wave 3 reads HELD by its approval.
 * `SHIPPING_WAVE2=deploying` (restart) puts eu-west-1 mid-deploy instead: wave 3 then "waits for eu-west-1" (a wave wait is not a hold: view-models/held.ts).
 */
const WAVE2_DONE = typeof process !== 'undefined' && process.env?.SHIPPING_WAVE2 !== 'deploying';
export const SHIPPING = build(APP, 'sa', (n) => `3.${n}.0`, 20, 28, [
	{ tier: 'dev', site: 'default', wave: 1, cluster: 'dev', at: 28, bake: 'InProgress', msg: 'checking' },
	{ tier: 'staging', site: 'default', wave: 1, cluster: 'dev', at: 27, bake: 'Failed' },
	{ tier: 'prod', site: 'us-east-1', wave: 1, cluster: 'prod', at: 26, bake: 'Succeeded' },
	{ tier: 'prod', site: 'eu-west-1', wave: 2, cluster: 'prod', at: 26, bake: WAVE2_DONE ? 'Succeeded' : 'Deploying', ...(WAVE2_DONE ? {} : { msg: 'Waiting for health checks to become healthy before starting bake.' }) },
	{ tier: 'prod', site: 'us-east-2', wave: 2, cluster: 'prod', at: 26, bake: 'Succeeded' },
	{ tier: 'prod', site: 'ap-southeast-2', wave: 3, cluster: 'prod', at: 24, bake: 'Succeeded' },
	{ tier: 'prod', site: 'eu-central-1', wave: 3, cluster: 'prod', at: 24, bake: 'Succeeded' }
]);

/** minutes before the read each build was created (3.20 .. 3.28) */
const CREATED = [9000, 7600, 6100, 4600, 3300, 2000, 600, 75, 25];
const TITLES = [
	'Add parcel weight limits per carrier',
	'Print return labels from the order page',
	'Retry carrier label requests once',
	'Show delivery estimates by postcode',
	'Batch tracking updates per carrier',
	'Quote rates from two carriers in parallel',
	'Split multi-parcel orders by warehouse',
	'Add tracking links to dispatch emails'
];
const SYSTEM = { kind: 'System', name: 'rollout-controller' };
const NS = (key: string) => `${APP}-${key}`;
const KEYS = ['dev', 'staging', 'prod-us-east-1', 'prod-eu-west-1', 'prod-us-east-2', 'prod-ap-southeast-2', 'prod-eu-central-1'];
const OURS = new Set(KEYS.map(NS));
const ver = (n: number) => {
	const r = SHIPPING.releases[n - 20];
	return { tag: r.tag, version: r.version, revision: r.revision, created: ago(CREATED[n - 20]) };
};
const tag = (n: number) => SHIPPING.releases[n - 20].tag;

type Spec = { n: number; at: number; status: string; extra?: Obj };
const ok = (n: number, at: number): Spec => ({ n, at, status: 'Succeeded' });
/** the older builds each place ran, minutes-ago of the deploy (3.20 .. 3.24); 2026-12-05: staging and the prod waves follow dev by a
 *  different lag per build (hours, not a fixed 40 minutes), so the week's 6-hour windows vary as a real pipeline's do */
const older = (a: number[]): Spec[] => a.map((at, i) => ok(20 + i, at));

const FAIL_CHECK = (ns: string) => ({
	name: `${APP}-high-error-rate`,
	namespace: ns,
	class: 'prometheus-alert',
	message: 'HighErrorRate firing',
	failures: [{ source: `HealthCheck ${ns}/${APP}-high-error-rate`, kind: 'Alert', reason: 'AlertFiring', message: 'HighErrorRate: 4.6% of requests failed over 5m (limit 1%)', severity: 'Critical', rollsBack: true, why: 'AtOrAboveThreshold' }]
});

/** oldest first, per place */
function plan(key: string): Spec[] {
	switch (key) {
		case 'dev':
			return [...older([8990, 7585, 6080, 4570, 3270]), ok(25, 1990), ok(26, 590), ok(27, 65), { n: 28, at: 7, status: 'InProgress' }];
		case 'staging':
			return [...older([8890, 7180, 5930, 4380, 3105]), ok(25, 1950), ok(26, 540), { n: 27, at: 22, status: 'Failed' }];
		case 'prod-us-east-1':
			return [...older([8520, 6820, 5560, 3920, 2780]), { n: 25, at: 1230, status: 'Failed' }, { n: 24, at: 1221, status: 'Succeeded', extra: { rollback: true } }, ok(26, 180)];
		case 'prod-eu-west-1':
			return [...older([8505, 6700, 5540, 3700, 2760]), WAVE2_DONE ? ok(26, 20) : { n: 26, at: 4, status: 'Deploying' }];
		case 'prod-us-east-2':
			return [...older([8498, 6690, 5535, 3690, 2700]), ok(26, 25)];
		default:
			return [...older([8340, 6400, 5300, 3500, 2560])];
	}
}

function historyOf(key: string): Obj[] {
	const ns = NS(key);
	const specs = plan(key);
	const rows = specs.map((s, i): Obj => {
		const id = i + 1;
		const base: Obj = { id, version: ver(s.n), timestamp: ago(s.at), deployKind: 'Automatic', triggeredBy: SYSTEM, bakeStatus: s.status };
		/* 2026-12-05 (Luka: realistic demo data): time to healthy varies by build and place (3-22m), not a flat 8m */
		const dur = Math.min(s.at - 2, 3 + ((s.n * 7 + KEYS.indexOf(key) * 5) % 20));
		if (s.status === 'Succeeded') Object.assign(base, { bakeStartTime: ago(s.at - 2), bakeEndTime: ago(s.at - dur) });
		if (s.status === 'InProgress') Object.assign(base, { bakeStartTime: anchoredBakeStart(ns), bakeStatusMessage: 'checking' });
		if (s.status === 'Deploying') Object.assign(base, { bakeStatus: 'Deploying', bakeStatusMessage: 'Waiting for health checks to become healthy before starting bake.' });
		if (s.status === 'Failed') {
			const staging = key === 'staging';
			Object.assign(base, { bakeStartTime: ago(s.at - 2), bakeEndTime: ago(staging ? 12 : s.at - 8), bakeStatusMessage: '1 of 3 health checks failed', failedHealthChecks: [FAIL_CHECK(ns)] });
		}
		if (s.extra?.rollback) Object.assign(base, { deployKind: 'AutoRollback', rollbackOf: id - 1, message: `Automatic rollback: 3.25.0 failed bake (HealthCheck ${ns}/${APP}-high-error-rate)` });
		return base;
	});
	return rows.reverse();
}

const placeOf = (key: string) => SHIPPING.places.find((p) => p.key === key)!;

function shape(r: Obj, envs: unknown[]): Obj {
	const m = r.metadata as { namespace: string };
	const key = KEYS.find((k) => NS(k) === m.namespace)!;
	const p = placeOf(key);
	const hist = historyOf(key);
	const spec: Obj = { ...(r.spec as Obj), bakeTime: anchoredBakeTime((r.metadata as { namespace: string }).namespace), healthCheckSelector: { matchLabels: { app: APP } }, ...(p.tier === 'prod' ? { autoRollback: { minSeverity: 'Critical' } } : {}) };
	const st = r.status as Obj;
	const availableReleases = SHIPPING.releases.map((x, i) => ({ ...x, created: ago(CREATED[i]) }));
	const succeeded = (k: string) => historyOf(k).filter((h) => h.bakeStatus === 'Succeeded').map((h) => (h.version as { tag: string }).tag);
	const ups = upstreamPlaces(envs, APP, key);
	const running = (hist[0].version as { tag: string }).tag;
	const allowed = ckAllowedFrom(running, ups, succeeded);
	const newer = SHIPPING.releases.slice(SHIPPING.releases.findIndex((x) => x.tag === running) + 1).map((x) => x.tag);
	const gates: Obj[] = ups.length ? [{ name: `promotion-${key}`, kind: 'promotion', allowedVersions: allowed, passing: newer.every((t) => allowed.includes(t)) }] : [];
	const held = p.wave === 3 && p.tier === 'prod';
	if (held) gates.push({ name: `approval-gate-${APP}`, kind: 'approval', displayName: 'Release approval', allowedVersions: SHIPPING.releases.slice(0, 5).map((x) => x.tag), passing: false, message: 'Gate does not allow any release candidate', rule: { kind: 'ApprovalPolicy', name: 'prod-needs-approval', namespace: m.namespace } });
	/* the held build: 3.26.0 waits on the approval (the shape billing-edge prod uses: a candidate with blockedBy) */
	const candidates = held ? [{ tag: tag(26), created: ago(CREATED[6]), gated: false, blockedBy: [`approval-gate-${APP}`] }] : undefined;
	return { ...r, spec, status: { ...st, availableReleases, history: hist, gates, ...(candidates ? { candidates } : {}) } };
}

const rollouts = (): Obj[] => {
	const envs = environmentsOf(SHIPPING);
	return rolloutsOf(SHIPPING).map((r) => shape(r as Obj, envs));
};

/** the cached rollouts re-read their times: same entries, ages relative to THIS read */
function restamp(r: Obj): void {
	const m = r.metadata as { namespace?: string; name?: string } | undefined;
	if (m?.name !== APP || !m.namespace || !OURS.has(m.namespace)) return;
	const key = KEYS.find((k) => NS(k) === m.namespace)!;
	const fresh = historyOf(key);
	const st = r.status as { history?: Obj[]; availableReleases?: Obj[] };
	st.availableReleases = SHIPPING.releases.map((x, i) => ({ ...x, created: ago(CREATED[i]) }));
	(r.status as { candidates?: Obj[] }).candidates?.forEach((c) => (c.created = ago(CREATED[6])));
	if (!st.history || st.history.length !== fresh.length) return;
	st.history.forEach((h, i) => {
		for (const k of ['timestamp', 'bakeStartTime', 'bakeEndTime']) {
			if (fresh[i][k]) h[k] = fresh[i][k];
			else delete h[k];
		}
		(h.version as Obj).created = (fresh[i].version as Obj).created;
		if (h.failedHealthChecks) h.failedHealthChecks = fresh[i].failedHealthChecks;
	});
}

/** three checks per place: the Kustomization, HighLatency, HighErrorRate */
function healthChecks(ns: string): Obj | undefined {
	if (!OURS.has(ns)) return undefined;
	const key = KEYS.find((k) => NS(k) === ns)!;
	const hc = (name: string, display: string, cls: string, status: Obj): Obj => ({
		apiVersion: 'kuberik.com/v1alpha1',
		kind: 'HealthCheck',
		metadata: { name, namespace: ns, labels: { app: APP }, annotations: { 'kuberik.com/display-name': display } },
		spec: { class: cls },
		status
	});
	const okS = (msg: string, m: number) => ({ status: 'Healthy', message: msg, lastChangeTime: ago(m) });
	const pend = (msg: string, m: number) => ({ status: 'Pending', message: msg, lastChangeTime: ago(m) });
	const bad = { name: 'HighErrorRate', kind: 'Threshold', value: '4.6', limit: '1', direction: 'Above', unit: '%', window: '5m', healthy: false, message: 'severity=critical, service=shipping-api', observedTime: ago(1) };
	const kust = `${APP}-kustomization`;
	const lat = `${APP}-high-latency`;
	const err = `${APP}-high-error-rate`;
	if (key === 'dev') return { healthChecks: [hc(kust, APP, 'kustomization', okS('Kustomization is reconciled', 5)), hc(lat, 'HighLatency', 'prometheus-alert', okS('Alert is not firing', 2)), hc(err, 'HighErrorRate', 'prometheus-alert', pend('Waiting for 5m of samples', 2))] };
	if (key === 'staging') return { healthChecks: [hc(kust, APP, 'kustomization', okS('Kustomization is reconciled', 20)), hc(lat, 'HighLatency', 'prometheus-alert', okS('Alert is not firing', 20)), hc(err, 'HighErrorRate', 'prometheus-alert', { status: 'Unhealthy', message: '1 alert firing', lastChangeTime: ago(12), lastErrorTime: ago(1), observations: [bad] })] };
	if (key === 'prod-eu-west-1' && !WAVE2_DONE) return { healthChecks: [hc(kust, APP, 'kustomization', pend('Waiting for the deploy to become ready', 4)), hc(lat, 'HighLatency', 'prometheus-alert', pend('Waiting for the deploy to become ready', 4)), hc(err, 'HighErrorRate', 'prometheus-alert', pend('Waiting for the deploy to become ready', 4))] };
	return { healthChecks: [hc(kust, APP, 'kustomization', okS('Kustomization is reconciled', 30)), hc(lat, 'HighLatency', 'prometheus-alert', okS('Alert is not firing', 30)), hc(err, 'HighErrorRate', 'prometheus-alert', okS('Alert is not firing', 30))] };
}

const GH: Record<string, AppFixture> = {
	[APP]: curated(OWNER, APP, SHIPPING.releases.map((r) => r.tag), TITLES, undefined, `Initial ${APP} release`)
};
const MERGE: Record<string, number> = Object.fromEntries(SHIPPING.releases.map((r, k) => [r.tag, CREATED[k] + 20] as const));

/** OPT-IN, called by film-app's install() AFTER auto-rollback / overview-film (it chains to their overview hooks). `install(false)` takes the app out. */
export function install(on = true): void {
	if (!on) {
		setExtraFixtures('shipping-api', null);
		keepFailed(NS('staging'), APP, false);
		return;
	}
	keepFailed(NS('staging'), APP, true);
	setExtraFixtures('shipping-api', { environments: () => environmentsOf(SHIPPING), rollouts, restamp });
	const prev = getExtraOverview();
	setExtraOverview({
		managed: (ns) => prev?.managed(ns),
		healthChecks: (ns) => healthChecks(ns) ?? prev?.healthChecks(ns),
		list: () => prev?.list?.() ?? { kustomizations: [], kruiseRollouts: [] }
	});
	const had = registeredExtraApps();
	registerExtraApps({ ...had.apps, ...GH }, { ...had.merge, ...MERGE });
}
