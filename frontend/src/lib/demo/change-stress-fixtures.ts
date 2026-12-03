/**
 * CHANGE-STRESS, MOCK ONLY (change-page-why, 2026-12-03; FILM-BAR §5c: the change page must stay the same size whether a change
 * touches 4 apps or 40). ONE merged PR in `github.com/exampleco/fleet-sdk` ("Bump the shared fleet SDK to v5", one commit, merged ~5 h
 * ago) ships as 40 services (named fleet-sdk-<word>-<kind>: the Home changes door matches a rollout to its repo by name prefix), each in five places (dev, staging, prod eu-west-1 wave 1, us-east-1 wave 2, ap-south-1 wave 3), every
 * rollout's `status.source` being the shared repo so the change resolves on every service (same idea as platform-telemetry's TM_REPO).
 *
 * States: 30 fully deployed on the new build; 3 with a prod place Failed on it; 3 held by a blocking approval gate (staging, staging,
 * prod); 4 checking (InProgress). Places downstream of a Failed/held/checking place still run the old build. Times are relative to now.
 *
 *   OPT-IN: `MOCK_FIXTURES=change-stress` (dev-mock-api.ts). Additive: it rides beside auto-rollback and film-app. Page:
 *   /changes/github.com/exampleco/fleet-sdk/pull/<n> (n is derived from the repo name; `CHANGE_STRESS_REPO`/the changes feed shows it).
 */
import { addExtraApps, curated, OWNER, type AppFixture } from './github-data';
import { setExtraFixtures, keepFailed } from './extra-fixtures';
import { environmentsOf, rolloutsOf, type Fixture } from './release-switch-fixtures';
import { expandSha, hcAgo } from './mock-data';

type Obj = Record<string, unknown>;
export const CHANGE_STRESS_REPO = 'github.com/exampleco/fleet-sdk';
const REPO_NAME = 'fleet-sdk';
const OLD = 'c1d5a90';
const NEW = '5e7b3f2';
const WORDS = ['atlas', 'basket', 'cargo', 'delta', 'ember', 'fable', 'garnet', 'harbor', 'iris', 'juniper', 'kestrel', 'lumen', 'meadow', 'nimbus', 'orchid', 'pebble', 'quartz', 'raven', 'summit', 'tundra'];
const KINDS = ['edge', 'relay'];
export const CHANGE_STRESS_SERVICES: readonly string[] = Array.from({ length: 40 }, (_, i) => `fleet-sdk-${WORDS[i % 20]}-${KINDS[Math.floor(i / 20)]}`);

const FAILED: Record<number, number> = { 4: 2, 17: 3, 31: 4 }; // service -> place index (prod) that failed on the new build
const HELD: Record<number, number> = { 9: 1, 22: 1, 36: 3 }; // service -> place index blocked by an approval gate
const CHECKING: Record<number, number> = { 2: 0, 14: 1, 26: 2, 38: 0 }; // service -> place index still checking

const SITES = [
	{ tier: 'dev', site: 'default', wave: 1, cluster: 'dev' },
	{ tier: 'staging', site: 'default', wave: 1, cluster: 'staging' },
	{ tier: 'prod', site: 'eu-west-1', wave: 1, cluster: 'prod' },
	{ tier: 'prod', site: 'us-east-1', wave: 2, cluster: 'prod' },
	{ tier: 'prod', site: 'ap-south-1', wave: 3, cluster: 'prod' }
];
const RELEASES = () => [
	{ tag: OLD, version: OLD, revision: expandSha(OLD), created: hcAgo(24 * 60) },
	{ tag: NEW, version: NEW, revision: expandSha(NEW), created: hcAgo(290) }
];

function fixtureOf(app: string, i: number): Fixture {
	const stop = FAILED[i] ?? HELD[i] ?? CHECKING[i]; // first place that is not simply done
	const places = SITES.map((s, k) => {
		const key = s.tier === 'prod' ? `prod-${s.site}` : s.tier;
		const onNew = stop === undefined || k < stop || (k === stop && !(i in HELD));
		const bake = k === stop && i in FAILED ? 'Failed' : k === stop && i in CHECKING ? 'InProgress' : 'Succeeded';
		const msg = bake === 'Failed' ? 'HighErrorRate firing' : bake === 'InProgress' ? 'checking' : undefined;
		return { ns: `${app}-${key}`, ...s, key, tag: onNew ? NEW : OLD, bake, msg, head: undefined, spec: undefined };
	});
	return { app, releases: RELEASES(), places };
}

const FIXTURES = CHANGE_STRESS_SERVICES.map(fixtureOf);

/** rolloutsOf names the repo after the app; here every service shares one repo, and held places get a blocking approval gate. */
function rollouts(f: Fixture, i: number): Obj[] {
	return (rolloutsOf(f) as Obj[]).map((r, k) => {
		const st = r.status as Obj;
		st.source = CHANGE_STRESS_REPO;
		if (HELD[i] === k) st.gates = [{ name: `${f.app}-manual-approval`, kind: 'approval', allowedVersions: [OLD], passing: false }];
		return r;
	});
}

const GH: Record<string, AppFixture> = {
	[REPO_NAME]: { ...curated(OWNER, REPO_NAME, [OLD, NEW], ['Bump the shared fleet SDK to v5'], undefined, 'Initial fleet-sdk release'), allPr: true }
};
const MERGE: Record<string, number> = { [NEW]: 300 };

/** OPT-IN, called from dev-mock-api.ts before the state is built. `install(false)` takes the estate out. */
export function install(on = true): void {
	setExtraFixtures('change-stress', on ? { environments: () => FIXTURES.flatMap(environmentsOf), rollouts: () => FIXTURES.flatMap((f, i) => rollouts(f, i)) } : null);
	if (on) addExtraApps(GH, MERGE);
	/* the mock's calm healer turns every head `Failed` into `Succeeded` unless the fixture keeps it: the three prod failures ARE this fixture's story */
	for (const [i, k] of Object.entries(FAILED)) { const f = FIXTURES[Number(i)]; keepFailed(f.places[k].ns, f.app, on); }
}
