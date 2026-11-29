/**
 * DEPS-CALM, MOCK ONLY (overview film, dependency map lane, 2026-11-29). The landing film's dependency map at 42.7 s (film5.js depMap():
 * N_ALL, EDGES_ALL, VER), served as real objects so /dependencies draws the film's calm estate: 17 services in four layers, 19 contracts,
 * payments-svc has just shipped 6.0.0 so checkout-api's `^6.0.0` is satisfied, and ONE contract holds: orders-api 3.9.0 asks shipping
 * `^1.12.0` and shipping-svc serves 1.11.4.
 *
 *   OPT-IN and EXCLUSIVE: `MOCK_FIXTURES=deps-calm` (dev-mock-api.ts). The list endpoint then serves only this estate (setExtraExclusive),
 *   because the base mock already runs services with these names (checkout-api, payments-svc, ledger-core, ...) and its own ten-held
 *   deps story; a map that folds by service name would merge the two. Run it on its own preview port; deps-large stays the stress case.
 *
 * Each service runs in one place (prod, eu-west-1), so no promotion gate holds anything and the one held rollout is the film's. A
 * satisfied contract's range rides where the product reads it: the consumer's deployed release, `status.history[0].version.requires`
 * (and `availableReleases[].requires`), exactly as the controller stamps it from the `com.kuberik.rollout.requires.<contract>` annotation.
 * No person appears in this data; GitHub authors come from `curated` (the shared mock).
 */
import { registerExtraApps, curated, OWNER, type AppFixture } from './github-data';
import { setExtraFixtures, setExtraExclusive } from './extra-fixtures';
import { build, environmentsOf, rolloutsOf, type Fixture } from './release-switch-fixtures';
import { SOURCE_CLUSTER } from './mock-data';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** service -> its deployed version (film VER at 42.7 s: payments-svc has shipped 6.0.0) */
const VER: [string, string][] = [
	['storefront', '12.4.0'],
	['mobile-bff', '3.2.1'],
	['admin-portal', '1.8.0'],
	['search-api', '2.4.1'],
	['recommender', '0.9.3'],
	['checkout-api', '4.45.0'],
	['orders-api', '3.8.0'],
	['payments-svc', '6.0.0'],
	['cart-service', '2.1.0'],
	['identity-svc', '7.2.0'],
	['shipping-svc', '1.11.4'],
	['ledger-core', '3.0.2'],
	['fraud-check', '2.2.0'],
	['pricing-svc', '4.1.0'],
	['session-store', '1.4.2'],
	['inventory-svc', '6.3.0'],
	['tax-svc', '2.0.1']
];
/** [consumer, provider, the range the consumer's deployed release declares (film pill), held] */
const EDGES: [string, string, string | null, boolean?][] = [
	['storefront', 'search-api', null],
	['storefront', 'recommender', null],
	['storefront', 'checkout-api', null],
	['mobile-bff', 'checkout-api', null],
	['mobile-bff', 'orders-api', null],
	['admin-portal', 'orders-api', null],
	['recommender', 'cart-service', null],
	['checkout-api', 'payments-svc', '^6.0.0'],
	['checkout-api', 'cart-service', '^2.1.0'],
	['checkout-api', 'identity-svc', '^7.0.0'],
	['orders-api', 'payments-svc', null],
	['orders-api', 'shipping-svc', '^1.12.0', true],
	['payments-svc', 'ledger-core', '^3.0.0'],
	['payments-svc', 'fraud-check', null],
	['cart-service', 'pricing-svc', null],
	['identity-svc', 'session-store', null],
	['cart-service', 'inventory-svc', null],
	['shipping-svc', 'inventory-svc', null],
	['shipping-svc', 'tax-svc', null]
];
export const DEPS_CALM_SERVICES: readonly string[] = VER.map(([n]) => n);
export const DEPS_CALM_EDGES: readonly { consumer: string; provider: string; range: string | null; held: boolean }[] = EDGES.map(([consumer, provider, range, held]) => ({ consumer, provider, range, held: !!held }));

const contractOf = (provider: string) => provider.replace(/-(core|svc|api|service|check)$/, '');
const bump = (v: string, d: number) => {
	const [a, b] = v.split('.').map(Number);
	return `${a}.${Math.max(0, b + d)}.0`;
};
/** releases oldest first: two before the deployed one; orders-api also has the held 3.9.0 */
const HELD_VERSION = '3.9.0';
const FIX: Record<string, Fixture> = Object.fromEntries(
	VER.map(([app, v], i) => {
		const ladder = [bump(v, -2), bump(v, -1), v, ...(app === 'orders-api' ? [HELD_VERSION] : [])];
		return [app, build(app, `c${String(i + 1).padStart(2, '0')}`, (n) => ladder[n - 1], 1, ladder.length, [{ tier: 'prod', site: 'eu-west-1', wave: 1, cluster: 'prod', at: 3, bake: 'Succeeded' }])];
	})
);
const FIXTURES = Object.values(FIX);

/** the ranges each consumer's DEPLOYED release declares (`requires`), keyed by contract; the held build asks its own */
function requiresOf(app: string, held: boolean): Record<string, string> | undefined {
	const out: Record<string, string> = {};
	for (const e of DEPS_CALM_EDGES) if (e.consumer === app && e.range && e.held === held) out[contractOf(e.provider)] = e.range;
	return Object.keys(out).length ? out : undefined;
}
function rollouts(): Obj[] {
	return FIXTURES.flatMap((f) =>
		(rolloutsOf(f) as Obj[]).map((r) => {
			const deployed = f.releases[2].tag;
			const req = requiresOf(f.app, false);
			const heldReq = requiresOf(f.app, true);
			const stamp = (rel: Obj) => (rel.tag === deployed && req ? { ...rel, requires: req } : rel.version === HELD_VERSION && heldReq ? { ...rel, requires: heldReq } : rel);
			r.status.availableReleases = r.status.availableReleases.map(stamp);
			r.status.history = r.status.history.map((h: Obj) => ({ ...h, version: stamp(h.version) }));
			return r;
		})
	);
}

const NS = (app: string) => `${app}-prod-eu-west-1`;
const dependencies = (): Obj[] =>
	DEPS_CALM_EDGES.map((e) => {
		const contract = contractOf(e.provider);
		const pf = FIX[e.provider];
		const provided = pf.releases[2];
		const cf = FIX[e.consumer];
		const heldTag = e.held ? cf.releases[cf.releases.length - 1].tag : null;
		return {
			apiVersion: 'kuberik.com/v1alpha1',
			kind: 'RolloutDependency',
			metadata: { name: `${e.consumer}-needs-${contract}`, namespace: NS(e.consumer), annotations: { [SOURCE_CLUSTER]: 'prod' } },
			spec: { contract, providerRef: { name: e.provider, namespace: NS(e.provider) }, rolloutRef: { name: e.consumer } },
			status: {
				providedVersion: provided.version,
				providedTag: provided.tag,
				admittedVersions: cf.releases.filter((r) => r.tag !== heldTag).map((r) => r.tag),
				blockedReleases: heldTag ? [{ tag: heldTag, requiredVersion: e.range, reason: 'ConstraintNotSatisfied' }] : [],
				gateName: `dependency-${e.consumer}-needs-${contract}`,
				conditions: [
					{ type: 'Ready', status: 'True', reason: 'GateSynced', message: 'Gate synced' },
					heldTag
						? { type: 'Satisfied', status: 'False', reason: 'ReleasesBlocked', message: `1 release(s) waiting on contract "${contract}"` }
						: { type: 'Satisfied', status: 'True', reason: 'DependencySatisfied', message: `No release is waiting on contract "${contract}"` }
				]
			}
		};
	});

const GH: Record<string, AppFixture> = Object.fromEntries(
	FIXTURES.map((f) => [f.app, curated(OWNER, f.app, f.releases.map((r) => r.tag), ['Tune connection pool sizes', 'Add retry budget to outbound calls', 'Cache lookups for 30 seconds'], undefined, `Initial ${f.app} release`)])
);
const MERGE: Record<string, number> = Object.fromEntries(FIXTURES.flatMap((f) => f.releases.map((r, k) => [r.tag, (f.releases.length - k) * 150 + 20] as const)));

/** OPT-IN, called from dev-mock-api.ts before the state is built. `install(false)` takes the estate out and ends exclusive mode. */
export function install(on = true): void {
	if (!on) {
		setExtraFixtures('deps-calm', null);
		setExtraExclusive(false);
		return;
	}
	setExtraFixtures('deps-calm', { environments: () => FIXTURES.flatMap(environmentsOf), rollouts, dependencies });
	setExtraExclusive(true);
	registerExtraApps(GH, MERGE);
}
