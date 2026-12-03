/**
 * HOME ASKS, MOCK ONLY (exp/home-h2). Opt-in apps that give Home's "Needs you" a known number of asks, to judge the card at 3 and at 6.
 *
 *   OPT-IN: `MOCK_FIXTURES=auto-rollback,film-app,home-asks-3` (3 asks) or `...,home-asks-6` (6 asks). Without the flag nothing here is imported.
 *
 * The base mock already carries ONE ask (billing-edge prod: an approval the viewer can give, bypass-demo.ts), so the sets ADD to it:
 *
 *   app               place              ask                                            age     3   6
 *   (billing-edge     prod               approval, the viewer can give it)              base    x   x )
 *   ledger-sync       prod               the viewer's change failing, a monitor alerts  26m     x   x
 *   receipts-web      prod               the viewer's change, failed and recovered      34m     x   x
 *   invoice-renderer  staging            the viewer's change failing, a resource down   41m         x
 *   fx-rates          prod               approval the viewer can give                   20m         x
 *   tax-engine        prod               approval the viewer can give                   3h          x
 *
 * How a row becomes an ask is not patched here, it comes out of the data (roster-data.ts `needsYou`): a FAILED place whose change the viewer wrote
 * (`addViewerAuthored` below, the same ladder-tag rule as every viewer change), and an AWAITING-APPROVAL place (an `approval` gate whose allowedVersions
 * stop short of the newest build, the shape telemetry-indexer prod uses). A failure is "recovered" when its HealthCheck reads Healthy while the head's
 * snapshot still names the check that failed (the catalog-api shape in health-failures-fixtures.ts).
 *
 * Every time is relative to the read (`restamp`), so a capture at any moment reads the same ages.
 */
import { SOURCE_CLUSTER } from './mock-data';
import { registerExtraApps, registeredExtraApps, addViewerAuthored, curated, OWNER, type AppFixture } from './github-data';
import { setExtraFixtures, setExtraHealthChecks, keepFailed } from './extra-fixtures';
import { build, environmentsOf, rolloutsOf, type Fixture } from './release-switch-fixtures';

type Obj = Record<string, unknown>;
const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

type Check = { name: string; cls: string; display: string; status: Obj; /** the snapshot the failed head carries (the observation that failed, as it was) */ snap: Obj[]; snapMessage: string };
type Spec = {
	app: string;
	prefix: string;
	/** the viewer wrote the newest build */
	mine: boolean;
	titles: string[];
	kind: 'fail-prod' | 'fail-staging' | 'recovered-prod' | 'approval';
	/** failures: minutes since the failed deploy; approvals: minutes the build has waited at its gate */
	age: number;
	check?: (app: string) => Check;
};
const LAST = 5;

const obs = (o: Obj, m = 1): Obj => ({ ...o, observedTime: ago(m) });

const SPECS: Spec[] = [
	{
		app: 'ledger-sync', prefix: 'lsd7', mine: true, kind: 'fail-prod', age: 26,
		titles: ['Batch journal postings per account', 'Reject duplicate entries on replay', 'Index entries by posting date', 'Cap ledger export pages at 1,000 rows'],
		check: (app) => {
			const o = { name: 'ledger posting error rate', kind: 'Threshold', value: '3.4', limit: '1', direction: 'Above', unit: '%', window: '5m', healthy: false, message: 'service:ledger, env:prod' };
			return { name: `${app}-datadog`, cls: 'datadog', display: 'Datadog monitors', snap: [obs(o, 9)], snapMessage: '1 of 5 monitors alerting', status: { status: 'Unhealthy', message: '1 of 5 monitors alerting', lastChangeTime: ago(9), lastErrorTime: ago(1), observations: [obs(o)] } };
		}
	},
	{
		app: 'receipts-web', prefix: 'rwc8', mine: true, kind: 'recovered-prod', age: 34,
		titles: ['Group receipts by month', 'Download receipts as PDF', 'Email a receipt on request', 'Show itemised receipts on mobile'],
		check: (app) => {
			const bad = { name: 'HighErrorRate', kind: 'Threshold', value: '4.8', limit: '1', direction: 'Above', unit: '%', window: '5m', healthy: false, message: 'severity=critical, namespace=receipts' };
			const ok = { ...bad, value: '0.3', healthy: true };
			return { name: `${app}-prometheus-alerts`, cls: 'prometheus-alert', display: 'Prometheus alerts', snap: [obs(bad, 20)], snapMessage: 'HighErrorRate fired during the bake', status: { status: 'Healthy', message: 'No alerts firing', lastChangeTime: ago(2), lastErrorTime: ago(2.1), observations: [obs(ok)] } };
		}
	},
	{
		app: 'invoice-renderer', prefix: 'irb9', mine: true, kind: 'fail-staging', age: 41,
		titles: ['Embed fonts in rendered PDFs', 'Stream large invoices page by page', 'Add the PO number to the header', 'Render tax lines before discounts'],
		check: (app) => {
			const o = { name: 'Deployment billing/invoice-renderer', kind: 'Ratio', value: '1', total: '3', unit: 'ready', healthy: false, message: 'Readiness probe failed: HTTP probe failed with statuscode: 503' };
			return { name: `${app}-kustomization-health-check`, cls: 'kustomization', display: 'Flux Deployment', snap: [obs(o, 12)], snapMessage: '1 of 8 resources unhealthy', status: { status: 'Unhealthy', message: '1 of 8 resources unhealthy', lastChangeTime: ago(12), lastErrorTime: ago(1), observations: [obs(o)] } };
		}
	},
	{ app: 'fx-rates', prefix: 'fxc4', mine: false, kind: 'approval', age: 20, titles: ['Cache rate quotes per currency pair', 'Fall back to the previous close on a feed gap', 'Add Swiss franc and Norwegian krone', 'Refresh exchange rates every 5 minutes'] },
	{ app: 'tax-engine', prefix: 'tec5', mine: false, kind: 'approval', age: 180, titles: ['Round tax per line, not per order', 'Add the Ontario HST rate table', 'Look up VAT numbers once per customer', 'Apply the reduced VAT rate to e-books'] }
];

const SET: Record<3 | 6, string[]> = { 3: ['ledger-sync', 'receipts-web'], 6: ['ledger-sync', 'receipts-web', 'invoice-renderer', 'fx-rates', 'tax-engine'] };
let active: Spec[] = [];

const NS = (s: Spec, tier: 'dev' | 'staging' | 'prod') => (tier === 'prod' ? `${s.app}-prod-default` : `${s.app}-${tier}`);
const tagOf = (s: Spec, n: number) => `${s.prefix}-${String(n).padStart(2, '0')}`;
const fixtureOf = (s: Spec): Fixture => {
	const stagingFail = s.kind === 'fail-staging';
	const prodBehind = s.kind === 'approval' || stagingFail; /* prod stays one build behind the newest */
	return build(s.app, s.prefix, (n) => `3.${n}.0`, 1, LAST, [
		{ tier: 'dev', site: 'default', wave: 1, cluster: 'dev', at: LAST, bake: 'Succeeded' },
		{ tier: 'staging', site: 'default', wave: 1, cluster: 'dev', at: LAST, bake: stagingFail ? 'Failed' : 'Succeeded' },
		{ tier: 'prod', site: 'default', wave: 1, cluster: 'prod', at: prodBehind ? LAST - 1 : LAST, bake: s.kind === 'fail-prod' || s.kind === 'recovered-prod' ? 'Failed' : 'Succeeded' }
	]);
};

/** minutes before now the newest build was created: a failure's deploy age + 30; an approval's wait + 6 */
const c0Of = (s: Spec) => (s.kind === 'approval' ? s.age + 6 : s.age + 30);
const createdMin = (s: Spec, n: number) => c0Of(s) + (LAST - n) * 150;

/** rewrite one generated rollout's times (and the failed head, the approval gate) from the spec: every time is `ago(m)` of THIS call */
function shape(s: Spec, f: Fixture, r: Obj): Obj {
	const m = r.metadata as { namespace: string };
	const st = r.status as Obj;
	const tier = m.namespace === NS(s, 'dev') ? 'dev' : m.namespace === NS(s, 'staging') ? 'staging' : 'prod';
	const at = Number((st.currentVersion as string).slice(-2));
	const rel = (n: number) => f.releases[n - 1];
	const availableReleases = f.releases.map((x, i) => ({ ...x, created: ago(createdMin(s, i + 1)) }));
	const failedHere = (s.kind === 'fail-staging' && tier === 'staging') || ((s.kind === 'fail-prod' || s.kind === 'recovered-prod') && tier === 'prod');
	const history = (st.history as Obj[]).map((h, i) => {
		const n = at - i;
		const base = { ...h, version: { tag: rel(n).tag, version: rel(n).version, revision: rel(n).revision, created: availableReleases[n - 1].created }, triggeredBy: { kind: 'System', name: 'System' }, deployKind: 'Automatic' };
		let deployed = createdMin(s, n) - 10;
		/* approval: the lower tiers ran the newest build the moment it reached its gate (the wait clock starts there) */
		if (s.kind === 'approval' && n === LAST) deployed = tier === 'dev' ? s.age : s.age - 4;
		if (i === 0 && failedHere) deployed = s.age;
		const stamped = { ...base, timestamp: ago(deployed), bakeStartTime: ago(deployed - 2), bakeEndTime: ago(deployed - 12) };
		if (i === 0 && failedHere) {
			const c = s.check!(s.app);
			const ended = s.kind === 'recovered-prod' ? 9 : 7;
			return {
				...stamped,
				bakeStatus: 'Failed',
				bakeEndTime: ago(ended),
				bakeStatusMessage: c.snapMessage,
				failedHealthChecks: [{ name: c.name, namespace: m.namespace, message: c.snapMessage, observations: c.snap }]
			};
		}
		return { ...stamped, bakeStatus: 'Succeeded' };
	});
	const out: Obj = { ...r, status: { ...st, availableReleases, history } };
	if (failedHere) (out as { spec: Obj }).spec = { ...(r.spec as Obj), healthCheckSelector: { matchLabels: { app: s.app } } };
	if (s.kind === 'approval' && tier === 'prod') {
		const allowed = f.releases.slice(0, at).map((x) => x.tag);
		(out.status as Obj).gates = [...((st.gates as Obj[]) ?? []), { name: `approval-gate-${s.prefix}`, kind: 'approval', allowedVersions: allowed, passing: false, message: 'Gate does not allow any release candidate' }];
	}
	return out;
}

const fixtures = (): { s: Spec; f: Fixture }[] => active.map((s) => ({ s, f: fixtureOf(s) }));
const rollouts = (): Obj[] => fixtures().flatMap(({ s, f }) => rolloutsOf(f).map((r) => shape(s, f, r as Obj)));
const failingPlace = (s: Spec) => (s.kind === 'fail-staging' ? NS(s, 'staging') : s.kind === 'fail-prod' || s.kind === 'recovered-prod' ? NS(s, 'prod') : null);

/** the cached rollouts re-read their times: history stamps, release `created` and the failed head's snapshot, matched by build tag so an approval applied in memory keeps its gate */
function restamp(r: Obj): void {
	const m = r.metadata as { namespace?: string; name?: string } | undefined;
	const hit = fixtures().find(({ s }) => s.app === m?.name && m.namespace?.startsWith(`${s.app}-`));
	if (!hit) return;
	const fresh = rolloutsOf(hit.f).map((x) => shape(hit.s, hit.f, x as Obj)).find((x) => (x.metadata as { namespace: string }).namespace === m!.namespace);
	if (!fresh) return;
	const fs = fresh.status as { availableReleases: Obj[]; history: Obj[] };
	const st = r.status as { availableReleases?: Obj[]; history?: Obj[] };
	const byTag = new Map(fs.history.map((h) => [(h.version as { tag: string }).tag, h] as const));
	st.availableReleases = fs.availableReleases;
	st.history = (st.history ?? []).map((h) => {
		const f = byTag.get((h.version as { tag: string }).tag);
		return f && h.bakeStatus === f.bakeStatus ? { ...f, ...h, timestamp: f.timestamp, bakeStartTime: f.bakeStartTime, bakeEndTime: f.bakeEndTime, ...(f.failedHealthChecks ? { failedHealthChecks: f.failedHealthChecks } : {}), version: f.version } : h;
	});
}

const checkObj = (s: Spec, ns: string): Obj => {
	const c = s.check!(s.app);
	return { apiVersion: 'kuberik.com/v1alpha1', kind: 'HealthCheck', metadata: { name: c.name, namespace: ns, labels: { app: s.app }, annotations: { 'kuberik.com/display-name': c.display } }, spec: { class: c.cls }, status: c.status };
};
const checksOne = (ns: string, name: string): Obj | undefined => {
	const s = active.find((x) => x.app === name && failingPlace(x) === ns);
	return s ? { healthChecks: [checkObj(s, ns)] } : undefined;
};
const checksFleet = (): Obj => ({
	rolloutHealthChecks: { items: active.filter(failingPlace).map((s) => ({ metadata: { namespace: failingPlace(s), name: s.app, annotations: { [SOURCE_CLUSTER]: s.kind === 'fail-staging' ? 'dev' : 'prod' } }, healthChecks: [checkObj(s, failingPlace(s)!)] })) },
	clusterErrors: []
});

/** the GitHub side: each app's own change titles; the newest build is the viewer's (`mine`) for the failing and recovered apps */
const ghOf = (): Record<string, AppFixture> => Object.fromEntries(active.map((s) => [s.app, curated(OWNER, s.app, Array.from({ length: LAST }, (_, k) => tagOf(s, k + 1)), s.titles, undefined, `Initial ${s.app} release`)]));
const mergeOf = (): Record<string, number> => Object.fromEntries(active.flatMap((s) => Array.from({ length: LAST }, (_, k) => [tagOf(s, k + 1), createdMin(s, k + 1) + 20] as const)));

/** OPT-IN, called from dev-mock-api.ts before the state is built. `install(0)` takes the apps out. */
export function install(n: 3 | 6 | 0 = 3): void {
	if (!n) {
		setExtraFixtures('home-asks', null);
		setExtraHealthChecks(null);
		active = [];
		return;
	}
	active = SET[n].map((app) => SPECS.find((s) => s.app === app)!);
	addViewerAuthored(active.filter((s) => s.mine).map((s) => tagOf(s, LAST)));
	for (const s of active) if (failingPlace(s)) keepFailed(failingPlace(s)!, s.app, true);
	setExtraHealthChecks({ one: checksOne, fleet: checksFleet });
	setExtraFixtures('home-asks', { environments: () => fixtures().flatMap(({ f }) => environmentsOf(f)), rollouts, restamp });
	const had = registeredExtraApps(); /* auto-rollback / film-app registered first: add to them, never replace */
	registerExtraApps({ ...had.apps, ...ghOf() }, { ...had.merge, ...mergeOf() });
}
