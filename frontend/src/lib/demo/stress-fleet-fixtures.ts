/**
 * STRESS-FLEET, MOCK ONLY (envs-r10, 2026-12-03; FILM-BAR §5c: "every component stays the same size whether a day has 10 deploys or
 * 1,000"). A big estate to check a surface stays calm at scale: 200 services, each in five places (dev, staging, and prod in three
 * waves: eu-west-1, us-east-1, ap-south-1), three releases each 150 minutes apart, so the fleet logs on the order of 1,000 deploys a
 * day. Heads are spread so releases are in flight; a handful of services fail a bake or are mid-deploy. Built with the same helpers as
 * deps-large (release-switch-fixtures `build` / `rolloutsOf` / `environmentsOf`), no dependencies, no people.
 *
 *   OPT-IN: `MOCK_FIXTURES=stress-fleet` (dev-mock-api.ts). Without it nothing here is imported. Run it on its own port.
 */
import { addExtraApps, registerExtraApps, registeredExtraApps, curated, OWNER, type AppFixture } from './github-data';
import { setExtraFixtures } from './extra-fixtures';
import { build, environmentsOf, rolloutsOf } from './release-switch-fixtures';

type Obj = Record<string, unknown>;
const WORDS = ['atlas', 'basket', 'cargo', 'delta', 'ember', 'fable', 'garnet', 'harbor', 'iris', 'juniper', 'kestrel', 'lumen', 'meadow', 'nimbus', 'orchid', 'pebble', 'quartz', 'raven', 'summit', 'tundra'];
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

/** OPT-IN, called from dev-mock-api.ts before the state is built. `install(false)` takes the estate out. */
export function install(on = true): void {
	if (!on) {
		setExtraFixtures('stress-fleet', null);
		/* take out only the stress estate's repos: the apps other fixtures registered (auto-rollback, film-app) stay */
		const { apps, merge } = registeredExtraApps();
		registerExtraApps(Object.fromEntries(Object.entries(apps).filter(([k]) => !(k in GH))), Object.fromEntries(Object.entries(merge).filter(([k]) => !(k in MERGE))));
		return;
	}
	setExtraFixtures('stress-fleet', { environments: () => FIXTURES.flatMap(environmentsOf), rollouts: () => FIXTURES.flatMap((f) => rolloutsOf(f) as Obj[]) });
	/* R4-P1 (changes-list-why r5): ADD to the registered apps. `registerExtraApps` replaced them, so auto-rollback's search-indexer, catalog-sync and
	   payments-gateway lost their merged changes on the stress port: Home (from the rollouts) said 3 Failing while /changes (from the changes) listed none */
	addExtraApps(GH, MERGE);
}
