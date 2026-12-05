/**
 * STRESS-FLEET, MOCK ONLY (envs-r10, 2026-12-03; FILM-BAR §5c: "every component stays the same size whether a day has 10 deploys or
 * 1,000"). A big estate to check a surface stays calm at scale: 200 services, each in five places (dev, staging, and prod in three
 * waves: eu-west-1, us-east-1, ap-south-1), three releases each 150 minutes apart, so the fleet logs on the order of 1,000 deploys a
 * day. Heads are spread so releases are in flight; a handful of services fail a bake or are mid-deploy. Built with the same helpers as
 * deps-large (release-switch-fixtures `build` / `rolloutsOf` / `environmentsOf`), no dependencies, no people.
 *
 *   OPT-IN: `MOCK_FIXTURES=stress-fleet` (dev-mock-api.ts). Without it nothing here is imported. Run it on its own port.
 *
 * ADDED (exp/app-page-film): `atlas-deep`, ONE deep app for the app page's volume check (the 200 services above are shallow: three releases, five
 * places). 40 releases (5.1.0 .. 5.40.0, one every 35 minutes) and 11 places: dev, staging and prod in three waves of three regions
 *
 *   dev 5.40.0 InProgress | staging 5.39.0 | w1 us-east-1, us-east-2, us-west-2 on 5.38.0
 *   w2 eu-west-1 5.37.0, eu-west-2 5.37.0 FAILED, eu-central-1 5.36.0
 *   w3 ap-south-1 5.34.0, ap-southeast-1 5.34.0, ap-southeast-2 5.33.0 with the newer builds HELD by an approval gate
 *
 * Seven different heads. Every place's history holds one entry per build up to its head, so the app logs about 400 deploys inside the past 24 h.
 * Times are relative to the read (`restamp`). It rides the same flag: `MOCK_FIXTURES=stress-fleet` (the 200 services plus atlas-deep).
 * The stress-fleet registration is now additive (it used to replace the GitHub registry), so it can ride beside film-app.
 */
import { addExtraApps, registeredExtraApps, registerExtraApps, curated, OWNER, type AppFixture } from './github-data';
import { ckAllowedFrom, upstreamPlaces } from './mock-data';
import { setExtraFixtures, keepFailed } from './extra-fixtures';
import { anchoredBakeStart, anchoredBakeTime } from './anchored-bake';
import { build, environmentsOf, rolloutsOf } from './release-switch-fixtures';

type Obj = Record<string, unknown>;
const WORDS = ['atlas', 'bracket', 'cargo', 'delta', 'ember', 'fable', 'garnet', 'harbor', 'iris', 'juniper', 'kestrel', 'lumen', 'meadow', 'nimbus', 'orchid', 'pebble', 'quartz', 'raven', 'summit', 'tundra'];
const KINDS = ['api', 'svc', 'web', 'worker', 'sync', 'index', 'gateway', 'core', 'feed', 'hub'];
export const STRESS_SERVICES: readonly string[] = Array.from({ length: 200 }, (_, i) => `${WORDS[i % 20]}-${KINDS[Math.floor(i / 20)]}`);
const LAST = 3;

const FIXTURES = STRESS_SERVICES.map((app, i) => {
	/* heads per place: dev, staging, prod w1, w2, w3. Most are settled on the newest; every 4th is one release behind past staging, every 9th two */
	const lag = i % 9 === 0 ? 2 : i % 4 === 0 ? 1 : 0;
	const at = [LAST, LAST, Math.max(1, LAST - Math.min(lag, 1)), Math.max(1, LAST - lag), Math.max(1, LAST - lag)];
	const bake = (e: number) => (e === 2 && i % 47 === 5 ? 'Failed' : e === 0 && i % 13 === 2 ? 'InProgress' : e === 3 && i % 29 === 7 ? 'Deploying' : 'Succeeded');
	return build(app, `s${String(i + 1).padStart(3, '0')}`, (n) => `${1 + (i % 5)}.${n}.0`, 1, LAST, [
		{ tier: 'dev', site: 'default', wave: 1, cluster: 'dev', at: at[0], bake: bake(0) },
		{ tier: 'staging', site: 'default', wave: 1, cluster: 'staging', at: at[1], bake: bake(1) },
		{ tier: 'prod', site: 'eu-west-1', wave: 1, cluster: 'prod', at: at[2], bake: bake(2) },
		{ tier: 'prod', site: 'us-east-1', wave: 2, cluster: 'prod', at: at[3], bake: bake(3) },
		{ tier: 'prod', site: 'ap-south-1', wave: 3, cluster: 'prod', at: at[4], bake: bake(4) }
	]);
});

const GH: Record<string, AppFixture> = Object.fromEntries(
	FIXTURES.map((f) => [f.app, curated(OWNER, f.app, f.releases.map((r) => r.tag), ['Tune connection pool sizes', 'Add retry budget to outbound calls', 'Cache lookups for 30 seconds'], undefined, `Initial ${f.app} release`)])
);
const MERGE: Record<string, number> = Object.fromEntries(FIXTURES.flatMap((f) => f.releases.map((r, k) => [r.tag, (f.releases.length - k) * 150 + 20] as const)));

/* ---------- atlas-deep ---------- */
export const DEEP_APP = 'atlas-deep';
const DEEP_LAST = 40;
const EVERY = 35; /* minutes between builds */
const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const DEEP = build(DEEP_APP, 'ax', (n) => `5.${n}.0`, 1, DEEP_LAST, [
	{ tier: 'dev', site: 'default', wave: 1, cluster: 'dev', at: 40, bake: 'InProgress', msg: 'checking' },
	{ tier: 'staging', site: 'default', wave: 1, cluster: 'staging', at: 39, bake: 'Succeeded' },
	{ tier: 'prod', site: 'us-east-1', wave: 1, cluster: 'prod', at: 38, bake: 'Succeeded' },
	{ tier: 'prod', site: 'us-east-2', wave: 1, cluster: 'prod', at: 38, bake: 'Succeeded' },
	{ tier: 'prod', site: 'us-west-2', wave: 1, cluster: 'prod', at: 38, bake: 'Succeeded' },
	{ tier: 'prod', site: 'eu-west-1', wave: 2, cluster: 'prod', at: 37, bake: 'Succeeded' },
	{ tier: 'prod', site: 'eu-west-2', wave: 2, cluster: 'prod', at: 37, bake: 'Failed' },
	{ tier: 'prod', site: 'eu-central-1', wave: 2, cluster: 'prod', at: 36, bake: 'Succeeded' },
	{ tier: 'prod', site: 'ap-south-1', wave: 3, cluster: 'prod', at: 34, bake: 'Succeeded' },
	{ tier: 'prod', site: 'ap-southeast-1', wave: 3, cluster: 'prod', at: 34, bake: 'Succeeded' },
	{ tier: 'prod', site: 'ap-southeast-2', wave: 3, cluster: 'prod', at: 33, bake: 'Succeeded' }
]);
/** minutes before the read build n was created: build 40 is 30 minutes old, build 1 about 23 hours */
const createdAgo = (n: number) => (DEEP_LAST - n) * EVERY + 30;
/** minutes after a build is created that each wave deploys it */
const DELAY: Record<string, number> = { dev: 5, staging: 20, '1': 45, '2': 75, '3': 105 };
const delayOf = (p: { tier: string; wave: number }) => (p.tier === 'prod' ? DELAY[String(p.wave)] : DELAY[p.tier]);
const HELD_NS = `${DEEP_APP}-prod-ap-southeast-2`;
const FAILED_NS = `${DEEP_APP}-prod-eu-west-2`;
const SYSTEM = { kind: 'System', name: 'rollout-controller' };

function deepHistory(p: (typeof DEEP.places)[number]): Obj[] {
	const head = Number(p.tag.slice(3));
	const rows: Obj[] = [];
	for (let n = 1; n <= head; n++) {
		const r = DEEP.releases[n - 1];
		const m = Math.max(1, createdAgo(n) - delayOf(p)); /* minutes ago it deployed (a delay past "now" lands now) */
		const isHead = n === head;
		const row: Obj = { id: n, version: { tag: r.tag, version: r.version, revision: r.revision, created: ago(createdAgo(n)) }, timestamp: ago(m), deployKind: 'Automatic', triggeredBy: SYSTEM, bakeStatus: isHead ? p.bake : 'Succeeded' };
		if (!isHead || p.bake === 'Succeeded') Object.assign(row, { bakeStartTime: ago(Math.max(0, m - 2)), bakeEndTime: ago(Math.max(0, m - 8)) });
		if (isHead && p.bake === 'InProgress') Object.assign(row, { bakeStartTime: anchoredBakeStart(p.ns), bakeStatusMessage: 'checking' });
		if (isHead && p.bake === 'Failed') Object.assign(row, { bakeStartTime: ago(m - 2), bakeEndTime: ago(m - 8), bakeStatusMessage: '2 of 9 resources unhealthy', failedHealthChecks: [{ name: `${DEEP_APP}-kustomization-health-check`, namespace: p.ns, message: '2 of 9 resources unhealthy' }] });
		rows.push(row);
	}
	return rows.reverse();
}

function deepRollouts(): Obj[] {
	const envs = environmentsOf(DEEP);
	return rolloutsOf(DEEP).map((r0) => {
		const r = r0 as Obj;
		const ns = (r.metadata as { namespace: string }).namespace;
		const p = DEEP.places.find((x) => x.ns === ns)!;
		const hist = deepHistory(p);
		const succeeded = (key: string) => deepHistory(DEEP.places.find((x) => x.key === key)!).filter((h) => h.bakeStatus === 'Succeeded').map((h) => (h.version as { tag: string }).tag);
		const ups = upstreamPlaces(envs, DEEP_APP, p.key);
		const allowed = ckAllowedFrom(p.tag, ups, succeeded);
		const newer = DEEP.releases.slice(Number(p.tag.slice(3))).map((x) => x.tag);
		const gates: Obj[] = ups.length ? [{ name: `promotion-${p.key}`, kind: 'promotion', allowedVersions: allowed, passing: newer.every((t) => allowed.includes(t)) }] : [];
		if (ns === HELD_NS) gates.push({ name: `approval-gate-${DEEP_APP}`, kind: 'approval', displayName: 'Release approval', allowedVersions: DEEP.releases.slice(0, 33).map((x) => x.tag), passing: false, message: 'Gate does not allow any release candidate', rule: { kind: 'ApprovalPolicy', name: 'prod-needs-approval', namespace: ns } });
		const st = r.status as Obj;
		return { ...r, spec: { ...(r.spec as Obj), versionHistoryLimit: 50, bakeTime: anchoredBakeTime(ns), healthCheckSelector: { matchLabels: { app: DEEP_APP } } }, status: { ...st, availableReleases: DEEP.releases.map((x, i) => ({ ...x, created: ago(createdAgo(i + 1)) })), history: hist, gates, ...(ns === HELD_NS ? { candidates: [{ tag: DEEP.releases[33].tag, created: ago(createdAgo(34)), gated: false, blockedBy: [`approval-gate-${DEEP_APP}`] }] } : {}) } };
	});
}

/** cached rollouts re-read their times: same entries, ages relative to THIS read */
function deepRestamp(r: Obj): void {
	const m = r.metadata as { namespace?: string; name?: string } | undefined;
	const p = m?.name === DEEP_APP ? DEEP.places.find((x) => x.ns === m.namespace) : undefined;
	if (!p) return;
	const fresh = deepHistory(p);
	const st = r.status as { history?: Obj[]; availableReleases?: Obj[] };
	st.availableReleases = DEEP.releases.map((x, i) => ({ ...x, created: ago(createdAgo(i + 1)) }));
	if (!st.history || st.history.length !== fresh.length) return;
	st.history.forEach((h, i) => {
		for (const k of ['timestamp', 'bakeStartTime', 'bakeEndTime']) {
			if (fresh[i][k]) h[k] = fresh[i][k];
			else delete h[k];
		}
		(h.version as Obj).created = (fresh[i].version as Obj).created;
	});
}

/* distinct titles, no numbered repeats: a verb x an object, so 39 builds read as 39 different changes */
const DEEP_VERBS = ['Tune', 'Cache', 'Index', 'Stream', 'Batch'];
const DEEP_OBJECTS = ['the tile cache', 'geocoder lookups', 'layer exports', 'label placement', 'projection fields', 'map-tile fetches', 'style sheets', 'region bounds'];
const DEEP_TITLES = Array.from({ length: DEEP_LAST - 1 }, (_, k) => `${DEEP_VERBS[Math.floor(k / 8) % 5]} ${DEEP_OBJECTS[k % 8]}`);
GH[DEEP_APP] = curated(OWNER, DEEP_APP, DEEP.releases.map((r) => r.tag), DEEP_TITLES, undefined, `Initial ${DEEP_APP} release`);
for (const r of DEEP.releases) MERGE[r.tag] = createdAgo(Number(r.tag.slice(3))) + 20;

/**
 * STAGGER (exp/fleet, coordinator 2026-12-04: "vary the sparkline shapes"): the 200 services share one timing template, so every per-cluster
 * 24h line had the same shape. Each service's SETTLED history rows (Succeeded / Failed) move back by a stable per-service offset (0..222 min,
 * inside the day); in-flight heads (InProgress / Deploying) keep their anchored instants, so live states, counts and versions do not change.
 */
function staggered(r: Obj, i: number): Obj {
	const off = ((i * 37) % 7) * 37 * 60_000;
	if (!off) return r;
	const st = r.status as { history?: Obj[] } | undefined;
	if (!st?.history) return r;
	const shift = (v: unknown) => (typeof v === 'string' ? new Date(Date.parse(v) - off).toISOString() : v);
	const history = st.history.map((h) => (h.bakeStatus === 'InProgress' || h.bakeStatus === 'Deploying' ? h : { ...h, timestamp: shift(h.timestamp), ...(h.bakeStartTime ? { bakeStartTime: shift(h.bakeStartTime) } : {}), ...(h.bakeEndTime ? { bakeEndTime: shift(h.bakeEndTime) } : {}) }));
	return { ...r, status: { ...st, history } };
}

/** OPT-IN, called from dev-mock-api.ts before the state is built. `install(false)` takes the estate out. */
export function install(on = true): void {
	if (!on) {
		setExtraFixtures('stress-fleet', null);
		keepFailed(FAILED_NS, DEEP_APP, false);
		/* take out only the stress estate's repos: the apps other fixtures registered (auto-rollback, film-app) stay */
		const { apps, merge } = registeredExtraApps();
		registerExtraApps(Object.fromEntries(Object.entries(apps).filter(([k]) => !(k in GH))), Object.fromEntries(Object.entries(merge).filter(([k]) => !(k in MERGE))));
		return;
	}
	keepFailed(FAILED_NS, DEEP_APP, true);
	setExtraFixtures('stress-fleet', {
		environments: () => [...FIXTURES.flatMap(environmentsOf), ...environmentsOf(DEEP)],
		rollouts: () => [...FIXTURES.flatMap((f, i) => (rolloutsOf(f) as Obj[]).map((r) => staggered(r, i))), ...deepRollouts()],
		restamp: deepRestamp
	});
	/* ADD to the registered apps (R4-P1, changes-list-why r5): replacing them dropped auto-rollback's failing changes on the stress port */
	addExtraApps(GH, MERGE);
}
