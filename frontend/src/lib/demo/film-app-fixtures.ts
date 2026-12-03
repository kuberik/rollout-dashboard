/**
 * FILM APP, MOCK ONLY (overview-film builds lane, 2026-11-29). One app, `checkout-web`, in the state the landing film's App page opens on
 * (film5 buildsPanel at 1.5 s): every place healthy on 4.45.0, and 4.46.0 built but deployed nowhere yet. The base mock's checkout-api is an
 * incident (held staging, a check running in us-east-2, a dependency hold), so the film's calm Overview has no like-for-like page without it.
 * Places: dev, staging, prod us-east-1 (wave 1), eu-west-1 + us-east-2 (wave 2), ap-southeast-2 + eu-central-1 (wave 3), as the film draws them.
 *
 *   OPT-IN: `MOCK_FIXTURES=film-app` (dev-mock-api.ts). Without it nothing here is imported.
 */
import { addExtraApps, curated, OWNER, type AppFixture } from './github-data';
import { setExtraFixtures } from './extra-fixtures';
import { install as installShipping } from './shipping-api-fixtures';
import { build, environmentsOf, rolloutsOf, install as installReleaseSwitch } from './release-switch-fixtures';

const AT = 45;
const FILM = build('checkout-web', 'fw', (n) => `4.${n}.0`, 40, 46, [
	{ tier: 'dev', site: 'default', wave: 1, cluster: 'dev', at: AT, bake: 'Succeeded' },
	{ tier: 'staging', site: 'default', wave: 1, cluster: 'dev', at: AT, bake: 'Succeeded' },
	{ tier: 'prod', site: 'us-east-1', wave: 1, cluster: 'prod', at: AT, bake: 'Succeeded' },
	{ tier: 'prod', site: 'eu-west-1', wave: 2, cluster: 'prod', at: AT, bake: 'Succeeded' },
	{ tier: 'prod', site: 'us-east-2', wave: 2, cluster: 'prod', at: AT, bake: 'Succeeded' },
	{ tier: 'prod', site: 'ap-southeast-2', wave: 3, cluster: 'prod', at: AT, bake: 'Succeeded' },
	{ tier: 'prod', site: 'eu-central-1', wave: 3, cluster: 'prod', at: AT, bake: 'Succeeded' }
]);
export const FILM_APP = FILM.app;

const GH: Record<string, AppFixture> = {
	[FILM.app]: curated(OWNER, FILM.app, FILM.releases.map((r) => r.tag), ['Retry declined cards once', 'Split tax lines per region', 'Cache shipping quotes', 'Remember the last address', 'Show saved cards first', 'Add Apple Pay to checkout'], undefined, 'Initial checkout-web release')
};
const MERGE: Record<string, number> = Object.fromEntries(FILM.releases.map((r, k) => [r.tag, (FILM.releases.length - k) * 150 + 20] as const));

/**
 * OPT-IN, called from dev-mock-api.ts before the state is built. `install(false)` takes the app out of the fleet.
 * Round 5 (item 8): checkout-web is calm (one release in flight, so its Progress page has no release picker), so the preview also carries
 * ledger-api (three releases in flight: 4.46 checking, 4.45 at rest, 4.44 deploying) and search-web (seventeen), the apps whose Progress
 * page opens the picker. Both come from release-switch-fixtures.ts; `MOCK_FIXTURES=release-switch` alone does the same without checkout-web.
 */
export function install(on = true): void {
	installReleaseSwitch(on);
	setExtraFixtures('film-app', on ? { environments: () => environmentsOf(FILM), rollouts: () => rolloutsOf(FILM) } : null);
	if (on) addExtraApps(GH, MERGE);
	installShipping(on); /* exp/app-page-film: shipping-api, the app page's rich app (shipping-api-fixtures.ts) */
}
