/**
 * STRESS ESTATE, MOCK ONLY (Home h3, lane M, 2026-12-03). Judges Home at fleet size: 200 apps, about 1,000 deploys today.
 *
 *   OPT-IN: `MOCK_FIXTURES=auto-rollback,film-app,stress` (dev-mock-api.ts). Name it AFTER auto-rollback and film-app: it ADDS to the
 *   GitHub registry they filled. Without the flag nothing here is imported.
 *
 * 200 apps (`stress-NN` is never shown: names come from `NAMES`, deterministic), each dev -> staging -> prod. Each app has only
 * four builds, so a history is at most four entries and the whole list stays near 1.5 MB. Aggregates (14 days, per env) come from
 * `GET /api/stats/delivery` (delivery-stats.ts), never from history.
 *
 *   apps      state                                                   counts
 *   0-7       CHECKING in prod wave 1, prod wave 2 waiting on it       8 moving, 8 waves waiting
 *   8-12      DEPLOYING in prod                                        5 moving
 *   13-21     CHECKING in prod                                         9 moving    (22 moving in all)
 *   22-35     FAILING (prod bake Failed; 3 of them in staging)         14 failing
 *   36-49     HELD by a deploy window (6 schedules, nextTransition     14 held, 6 upcoming windows
 *             0.4h .. 7h ahead of the READ; see `stressSchedules`)
 *   50-59     HELD by a failing check (no clock clears it)             10 held (24 in all)
 *   60-71     APPROVAL waiting at prod (waits 15 min .. 5 h)           12 approvals
 *   72-75     failed in prod, rolled back automatically                4 rolled back
 *   76-199    calm (apps 76-95 have two prod sites)
 *
 * TODAY'S VOLUME IS REAL, NOT A LABEL. Every place's history is stamped from the local midnight to now (`msm`, minutes since midnight)
 * as FRACTIONS of it, so the day holds the same number of deploys at 06:00 and at 22:00, and `/api/stats/delivery` (which counts
 * these very entries, the way /activity does) reads about 1,000 with the base fleet's own entries. Build ages: dev `t4 = msm*u`,
 * staging 0.8*t4, prod 0.45*t4 (wave 2 0.35*t4); 30% of apps also deployed their third build today. Moving and failing heads
 * carry fixed small ages (1-4 min, 8-40 min) and are re-stamped on every read (`restamp`), so a moving place keeps moving.
 */
import { addExtraApps, curated, OWNER, type AppFixture } from './github-data';
import { setExtraFixtures, keepFailed } from './extra-fixtures';
import { anchoredBakeStart, anchoredBakeTime } from './anchored-bake';
import { build, environmentsOf, rolloutsOf, type Fixture } from './release-switch-fixtures';

type Obj = Record<string, unknown>;
type Kind = 'checking2' | 'deploying' | 'checking' | 'failing' | 'window' | 'hold' | 'approval' | 'rolledback' | 'calm';

const NOUNS = ['order-intake', 'shipments', 'inventory', 'pricing', 'promotions', 'loyalty', 'returns', 'fulfilment', 'notifications', 'identity', 'sessions', 'profiles', 'reviews', 'recommendations', 'wishlist', 'merchants', 'payouts', 'refunds', 'disputes', 'risk', 'ledger-core', 'statements', 'tax-lookup', 'currency', 'warehouse', 'carriers', 'tracking', 'catalogue', 'media', 'thumbnails', 'search-index', 'autocomplete', 'audit', 'reporting', 'exports', 'imports', 'webhooks', 'mailer', 'sms', 'push'];
const SUFFIX = ['api', 'worker', 'web', 'sync', 'gateway'];
/** 200 distinct, plausible names; the order is a fixed interleave so neighbours differ */
export const NAMES: string[] = Array.from({ length: 200 }, (_, i) => `${NOUNS[(i * 7) % NOUNS.length]}-${SUFFIX[Math.floor(i / NOUNS.length)]}`);

const kindOf = (i: number): Kind => (i < 8 ? 'checking2' : i < 13 ? 'deploying' : i < 22 ? 'checking' : i < 36 ? 'failing' : i < 50 ? 'window' : i < 60 ? 'hold' : i < 72 ? 'approval' : i < 76 ? 'rolledback' : 'calm');
const twoProd = (i: number) => i < 8 || (i >= 76 && i < 96);

/** the six deploy windows (name, hours ahead of the read it next opens) */
const WINDOWS = [['eu-deploy-window', 0.4], ['us-deploy-window', 1.5], ['payments-freeze', 2.8], ['apac-deploy-window', 4], ['weekday-morning', 5.5], ['release-train', 7]] as const;
/* the windows' pretty names, region codes in caps ("EU deploy window", never "Eu deploy window") */
const WINDOW_PRETTY: Record<string, string> = { 'eu-deploy-window': 'EU deploy window', 'us-deploy-window': 'US deploy window', 'payments-freeze': 'Payments freeze', 'apac-deploy-window': 'APAC deploy window', 'weekday-morning': 'Weekday morning', 'release-train': 'Release train' };
const gateOfWindow = (app: string, w: number) => `${WINDOWS[w][0]}-${app}`;

function rng(seed: number) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
const prefixOf = (i: number) => `s${i.toString(36).padStart(2, '0')}`;
const LAST = 4;

function fixtureOf(i: number): Fixture {
	const k = kindOf(i);
	const bakeProd = k === 'failing' && i >= 33 ? 'Succeeded' : k === 'failing' ? 'Failed' : k === 'deploying' ? 'Deploying' : k === 'checking' || k === 'checking2' ? 'InProgress' : 'Succeeded';
	const behind = k === 'window' || k === 'hold' || k === 'approval';
	const sites = [
		{ tier: 'dev', site: 'default', wave: 1, cluster: 'dev', at: LAST, bake: 'Succeeded' },
		{ tier: 'staging', site: 'default', wave: 1, cluster: 'dev', at: LAST, bake: k === 'failing' && i >= 33 ? 'Failed' : 'Succeeded' },
		{ tier: 'prod', site: 'us-east-1', wave: 1, cluster: 'prod', at: behind ? LAST - 1 : LAST, bake: bakeProd }
	];
	if (twoProd(i)) sites.push({ tier: 'prod', site: 'eu-west-1', wave: 2, cluster: 'prod', at: k === 'checking2' ? LAST - 1 : behind ? LAST - 1 : LAST, bake: 'Succeeded' });
	return build(NAMES[i], prefixOf(i), (n) => `1.${n}.0`, 1, LAST, sites);
}

const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const msmNow = () => {
	const d = new Date();
	const s = new Date(d);
	s.setHours(0, 0, 0, 0);
	return Math.max(8, (d.getTime() - s.getTime()) / 60_000);
};

/** minutes since each build was deployed, per tier factor; build 4 is today, build 3 today for 30% of apps, 2 and 1 on earlier days */
function ageOf(i: number, n: number, factor: number, msm: number): number {
	const r = rng(i * 131 + 7);
	const u = 0.3 + 0.65 * r();
	const t4 = msm * u;
	const todayThird = r() < 0.3;
	const t3 = todayThird ? Math.min(msm * 0.98, t4 * 1.5 + 25) : msm + 120 + r() * 600;
	const t2 = Math.max(t3, msm) + 700 + r() * 700;
	const t1 = t2 + 1440 + r() * 600;
	const t = [t1, t2, Math.max(t3, t4 + 20), t4][n - 1];
	return Math.max(1.5, t * (n === 4 ? factor : 1));
}
const FACTOR: Record<string, number> = { dev: 1, staging: 0.8, 'prod:1': 0.45, 'prod:2': 0.35 };
const CHECK = { name: 'error rate', kind: 'Threshold', limit: '1', direction: 'Above', unit: '%', window: '5m', healthy: false };

/** one rollout re-written from the app's kind: its history (real timestamps), the builds' `created`, its gates and candidates */
function shape(i: number, f: Fixture, r: Obj, msm: number): Obj {
	const k = kindOf(i);
	const app = NAMES[i];
	const m = r.metadata as { namespace: string };
	const st = r.status as Obj;
	const place = f.places.find((p) => p.ns === m.namespace)!;
	const fkey = place.tier === 'prod' ? (place.wave === 1 ? 'prod:1' : 'prod:2') : place.tier;
	const at = Number((st.currentVersion as string).slice(-2).replace(/\D/g, '')) || LAST;
	const rel = (n: number) => f.releases[n - 1];
	const created = (n: number) => ago(ageOf(i, n, 1, msm) + 25);
	const availableReleases = f.releases.map((x, j) => ({ ...x, created: created(j + 1) }));
	const rr = rng(i * 17 + place.wave * 3 + (place.tier === 'prod' ? 1 : 0));
	const special = (place.tier === 'prod' && place.wave === 1 && k !== 'calm') || (k === 'failing' && i >= 33 && place.tier === 'staging');
	const history: Obj[] = [];
	let prevAge = 0;
	for (let n = at; n >= 1; n--) {
		let age = Math.max(prevAge + 1, ageOf(i, n, FACTOR[fkey], msm));
		let bakeStatus = 'Succeeded';
		let head: Obj = {};
		if (n === at && special) {
			if (k === 'deploying' || k === 'checking' || k === 'checking2') {
				age = 1 + 3 * rr();
				bakeStatus = k === 'deploying' ? 'Deploying' : 'InProgress';
			} else if (k === 'failing') {
				age = 8 + 32 * rr();
				bakeStatus = 'Failed';
				const o = { ...CHECK, value: (2 + 4 * rr()).toFixed(1), message: `service:${app}, env:${place.tier}`, observedTime: ago(1) };
				head = { bakeEndTime: ago(age - 6), bakeStatusMessage: '1 of 5 monitors alerting', failedHealthChecks: [{ name: `${app}-datadog`, namespace: place.ns, message: '1 of 5 monitors alerting', observations: [o] }] };
			}
		}
		const status = n === at && bakeStatus !== 'Succeeded' ? bakeStatus : 'Succeeded';
		prevAge = age;
		history.push({
			id: n,
			version: { tag: rel(n).tag, version: rel(n).version, revision: rel(n).revision, created: availableReleases[n - 1].created },
			timestamp: ago(age),
			bakeStatus: status,
			...(status === 'Deploying' ? {} : { bakeStartTime: status === 'InProgress' ? anchoredBakeStart(place.ns) : ago(age - 1) }),
			...(status === 'Succeeded' ? { bakeEndTime: ago(Math.max(age - 6, 0.5)) } : {}),
			...(status === 'Deploying' ? { bakeStatusMessage: 'Waiting for health checks to become healthy before starting bake.' } : {}),
			...head,
			deployKind: 'Automatic',
			triggeredBy: { kind: 'System', name: 'System' }
		});
	}
	if (k === 'rolledback' && place.tier === 'prod') {
		/* the failed build 4 and the rollback to 3, newest first */
		const fa = 18 + 20 * rr();
		history.shift(); /* build 4 is re-told below as the failed deploy */
		history.unshift(
			{ id: 6, version: { tag: rel(3).tag, version: rel(3).version, revision: rel(3).revision, created: availableReleases[2].created }, timestamp: ago(fa - 7), bakeStatus: 'Succeeded', bakeStartTime: ago(fa - 7), bakeEndTime: ago(fa - 9), deployKind: 'AutoRollback', rollbackOf: 5, triggeredBy: { kind: 'System', name: 'System' }, message: `Automatic rollback: 1.4.0 failed bake` },
			{ id: 5, version: { tag: rel(4).tag, version: rel(4).version, revision: rel(4).revision, created: availableReleases[3].created }, timestamp: ago(fa + 12), bakeStatus: 'Failed', bakeStartTime: ago(fa + 11), bakeEndTime: ago(fa - 5), bakeStatusMessage: '1 of 5 monitors alerting', deployKind: 'Automatic', triggeredBy: { kind: 'System', name: 'System' } }
		);
	}
	const out: Obj = { ...r, ...(history.some((h) => h.bakeStatus === 'InProgress') ? { spec: { ...(r.spec as Obj), minBakeTime: anchoredBakeTime(place.ns) } } : {}), status: { ...st, availableReleases, history } };
	if (place.tier !== 'prod' || place.wave !== 1) return out;
	const gates = [...((st.gates as Obj[]) ?? [])];
	const newest = rel(LAST).tag;
	const cand = { tag: newest, created: created(LAST) };
	if (k === 'window') {
		const g = gateOfWindow(app, i % WINDOWS.length);
		gates.push({ name: g, kind: 'schedule', displayName: 'Deploy window', passing: false, message: 'Outside the window', rule: { kind: 'ClusterRolloutSchedule', name: WINDOWS[i % WINDOWS.length][0] } });
		(out.status as Obj).releaseCandidates = [{ ...cand, blockedBy: [g] }];
		(out.status as Obj).gatedReleaseCandidates = [];
	} else if (k === 'hold') {
		const g = `${app}-dependency-check`;
		gates.push({ name: g, kind: 'unknown', displayName: 'Dependency check', passing: false, message: 'A required service is not healthy', rule: { kind: 'RolloutGate', name: g } });
		(out.status as Obj).releaseCandidates = [{ ...cand, blockedBy: [g] }];
		(out.status as Obj).gatedReleaseCandidates = [];
	} else if (k === 'approval') {
		/* the wait clock starts when the build reached its gate: 15 min .. 5 h */
		const g = `approval-gate-${prefixOf(i)}`;
		gates.push({ name: g, kind: 'approval', allowedVersions: f.releases.slice(0, LAST - 1).map((x) => x.tag), passing: false, message: 'Gate does not allow any release candidate' });
		(out.status as Obj).releaseCandidates = [{ ...cand, blockedBy: [g] }];
		(out.status as Obj).gatedReleaseCandidates = [];
		const wait = 15 + ((i - 60) * 27) % 285;
		(availableReleases[LAST - 1] as Obj).created = ago(wait + 6);
	}
	(out.status as Obj).gates = gates;
	return out;
}

const apps = (): number[] => Array.from({ length: 200 }, (_, i) => i);
const fixtures = () => apps().map((i) => ({ i, f: fixtureOf(i) }));
const rollouts = (): Obj[] => {
	const msm = msmNow();
	return fixtures().flatMap(({ i, f }) => rolloutsOf(f).map((r) => shape(i, f, r as Obj, msm)));
};

/** the cached rollouts are re-stamped on every read: moving and failing heads keep their small ages, the day stays whole */
function restamp(r: Obj): void {
	const m = r.metadata as { namespace?: string; name?: string } | undefined;
	const i = NAMES.indexOf(m?.name ?? '');
	if (i < 0 || !m?.namespace?.startsWith(`${m.name}-`)) return;
	const f = fixtureOf(i);
	const fresh = rolloutsOf(f).map((x) => shape(i, f, x as Obj, msmNow())).find((x) => (x.metadata as { namespace: string }).namespace === m.namespace);
	if (!fresh) return;
	const fs = fresh.status as { availableReleases: Obj[]; history: Obj[] };
	const st = r.status as { availableReleases?: Obj[]; history?: Obj[] };
	st.availableReleases = fs.availableReleases;
	st.history = fs.history;
}

/**
 * The six deploy windows as ClusterRolloutSchedules, served by the dev mock's `/api/schedules` and per-rollout schedules routes.
 * `nextTransition` is RELATIVE TO THE READ (0.4 h .. 7 h ahead), so "Up next" always has windows that are about to open.
 */
export function stressSchedules(): Obj[] {
	return WINDOWS.map(([name, hours], w) => ({
		apiVersion: 'kuberik.com/v1alpha1',
		kind: 'ClusterRolloutSchedule',
		metadata: { name, annotations: { 'gate.kuberik.com/pretty-name': WINDOW_PRETTY[name] } },
		spec: { action: 'Allow', timezone: 'Europe/Zagreb', rules: [{ name: 'window', timeRange: { start: '09:00', end: '18:00' }, daysOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] }] },
		status: {
			active: false,
			nextTransition: new Date(Date.now() + hours * 3_600_000).toISOString(),
			managedGates: apps().filter((i) => kindOf(i) === 'window' && i % WINDOWS.length === w).map((i) => gateOfWindow(NAMES[i], w)),
			matchingRollouts: apps().filter((i) => kindOf(i) === 'window' && i % WINDOWS.length === w).length
		}
	}));
}
let on = false;
export const stressOn = (): boolean => on;
/** the namespaces `stressSchedules` hold gates in, for the per-rollout route */
export const stressRolloutNamespace = (ns: string): boolean => NAMES.some((n) => ns === `${n}-prod-us-east-1`);

const GH = (): Record<string, AppFixture> =>
	Object.fromEntries(
		apps().map((i) => [NAMES[i], curated(OWNER, NAMES[i], Array.from({ length: LAST }, (_, k) => `${prefixOf(i)}-${String(k + 1).padStart(2, '0')}`), ['Tighten retry limits', 'Batch writes per customer', 'Cache lookups for 30s'], undefined, `Initial ${NAMES[i]} release`)])
	);
const MERGE = (): Record<string, number> => {
	const msm = msmNow();
	return Object.fromEntries(apps().flatMap((i) => Array.from({ length: LAST }, (_, k) => [`${prefixOf(i)}-${String(k + 1).padStart(2, '0')}`, ageOf(i, k + 1, 1, msm) + 45] as const)));
};

/** OPT-IN, called from dev-mock-api.ts before the state is built. `install(false)` takes the estate out. */
export function install(enable = true): void {
	on = enable;
	setExtraFixtures('stress', enable ? { environments: () => fixtures().flatMap(({ f }) => environmentsOf(f)), rollouts, restamp } : null);
	if (!enable) return;
	for (const { i, f } of fixtures()) if (kindOf(i) === 'failing') for (const p of f.places) if (p.bake === 'Failed') keepFailed(p.ns, f.app, true);
	addExtraApps(GH(), MERGE());
}
