/**
 * REGISTRATION HOOKS for opt-in mock fixtures (today: the release-switch apps). state.ts and deps-story.ts read them when they build
 * the fleet; the defaults return nothing, so the demo build and the normal bundle never reference a fixture's name. A fixture module
 * calls `setExtraFixtures` from its `install()`, which only the dev mock server's dynamic import ever runs (dev-mock-api.ts).
 */
type Obj = Record<string, unknown>;
type Hook = { environments: () => Obj[]; rollouts: () => Obj[]; /** RolloutDependency objects the fixture set adds to the hub's `rolloutDependencies` (rollback-deps) */ dependencies?: () => Obj[]; /** re-stamp a cached rollout's times to the moment of THIS read (health-failures: every time is relative to the request) */ restamp?: (r: Obj) => void };
/** one slot per opt-in fixture set (`release-switch`, `health-failures`), so both can be on together */
const hooks = new Map<string, Hook>();
export const setExtraFixtures = (key: string, h: Hook | null): void => {
	if (h) hooks.set(key, h);
	else hooks.delete(key);
};
export const extraEnvironments = (): Obj[] => [...hooks.values()].flatMap((h) => h.environments());
export const restampExtra = (r: Obj): void => void hooks.forEach((h) => h.restamp?.(r));
export const extraDependencies = (): Obj[] => [...hooks.values()].flatMap((h) => h.dependencies?.() ?? []);
export const extraRollouts = (): Obj[] => [...hooks.values()].flatMap((h) => h.rollouts());
/**
 * EXCLUSIVE mode (deps-calm, MOCK ONLY): the list endpoint serves only the opted-in fixtures' rollouts, environments and dependencies,
 * so an estate whose service names the base mock also uses (checkout-api, payments-svc, ...) is not merged with the base fleet. Off by
 * default; only a fixture's `install()` (dev-mock-api.ts, dynamic import) turns it on.
 */
let exclusive = false;
export const setExtraExclusive = (on: boolean): void => void (exclusive = on);
export const extraExclusive = (): boolean => exclusive;

/** rollouts whose `Failed` head must survive the scenario heal (`healRolloutFailures`): the health-failures cases ARE the failure */
const kept = new Set<string>();
export const keepFailed = (ns: string, name: string, on: boolean): void => void (on ? kept.add(`${ns}/${name}`) : kept.delete(`${ns}/${name}`));
export const isKeptFailed = (ns?: string, name?: string): boolean => kept.has(`${ns}/${name}`);

/** opt-in HealthCheck answers (health-failures): per rollout, and the fleet the fleet health-check list endpoint; both undefined unless a fixture set installs them */
type HcHooks = { one: (ns: string, name: string) => Obj | undefined; fleet: () => Obj };
let hcHooks: HcHooks | null = null;
export const setExtraHealthChecks = (h: HcHooks | null): void => void (hcHooks = h);
export const extraHealthChecks = (ns: string, name: string): Obj | undefined => hcHooks?.one(ns, name);
export const extraFleetHealthChecks = (): Obj | undefined => hcHooks?.fleet();

/** opt-in answer to GET /api/rollouts/:ns/:name/rollback-check?tag=: the dependencies a rollback to `tag` would break (rollback-deps); undefined unless a fixture set installs it */
type RollbackCheck = (ns: string, name: string, tag: string) => { breaks: Obj[]; hiddenConsumers?: number } | undefined;
let rollbackCheck: RollbackCheck | null = null;
export const setExtraRollbackCheck = (f: RollbackCheck | null): void => void (rollbackCheck = f);
export const extraRollbackCheck = (ns: string, name: string, tag: string): { breaks: Obj[]; hiddenConsumers?: number } | undefined => rollbackCheck?.(ns, name, tag);
/**
 * opt-in HelmRelease answers (`MOCK_FIXTURES=helm`, helm-fixtures.ts): the rollout detail's `helmReleases`, a HelmRelease's
 * managed-resources response, a Deployment's children and the rollout's health checks. Each returns undefined for a rollout the
 * fixture does not own, so every other route answers as before.
 */
type HelmHooks = {
	detail: (ns: string, name: string) => Obj | undefined;
	resources: (ns: string, name: string) => Obj | undefined;
	children: (ns: string, name: string) => Obj | undefined;
	healthChecks: (ns: string, name: string) => Obj | undefined;
};
let helmHooks: HelmHooks | null = null;
export const setExtraHelm = (h: HelmHooks | null): void => void (helmHooks = h);
export const extraHelmDetail = (ns: string, name: string): Obj | undefined => helmHooks?.detail(ns, name);
export const extraHelmResources = (ns: string, name: string): Obj | undefined => helmHooks?.resources(ns, name);
export const extraHelmChildren = (ns: string, name: string): Obj | undefined => helmHooks?.children(ns, name);
export const extraHelmHealthChecks = (ns: string, name: string): Obj | undefined => helmHooks?.healthChecks(ns, name);
/**
 * opt-in rollout Overview answers (`MOCK_FIXTURES=auto-rollback`, overview-film-fixtures.ts): a Kustomization's managed resources
 * (the KruiseRollout and RolloutTests the Deployment pipeline draws) and the rollout's health checks, keyed by the rollout's
 * namespace. Each returns undefined for a namespace the fixture does not own, so every other route answers as before.
 */
type OverviewHooks = { managed: (ns: string) => Obj[] | undefined; healthChecks: (ns: string) => Obj | undefined; /** the fleet list's `kustomizations` + `kruiseRollouts` for the namespaces the fixture owns (what the hub serves, so /apps, /rollouts and the rollout page read one KruiseRollout) */ list?: () => { kustomizations: Obj[]; kruiseRollouts: Obj[] } };
let overviewHooks: OverviewHooks | null = null;
export const setExtraOverview = (h: OverviewHooks | null): void => void (overviewHooks = h);
export const extraListKustomizations = (): Obj[] => overviewHooks?.list?.().kustomizations ?? [];
export const extraListKruise = (): Obj[] => overviewHooks?.list?.().kruiseRollouts ?? [];
export const extraManaged = (ns: string): Obj[] | undefined => overviewHooks?.managed(ns);
export const extraOverviewHealthChecks = (ns: string): Obj | undefined => overviewHooks?.healthChecks(ns);
/** the installed overview hooks, so a later fixture set (shipping-api) can answer its own namespaces and fall through to the earlier set (basket-api) for the rest */
export const getExtraOverview = (): OverviewHooks | null => overviewHooks;

/**
 * Which in-flight check the overview-film places draw (mock only; overview-film-fixtures.ts). Lives here, not there, because
 * respond.ts must read it synchronously and this module is already in the demo bundle. Off (null) unless the dev server or
 * GET /api/demo/running-check?mode=test|test-unknown|bake turns it on.
 */
export type RunningCheck = 'test' | 'test-unknown' | 'bake' | null;
let runningMode: RunningCheck = null;
export const setRunningCheck = (m: string | null): RunningCheck => (runningMode = m === 'test' || m === 'test-unknown' || m === 'bake' ? m : null);
export const runningCheck = (): RunningCheck => runningMode;

/**
 * Mock only: builds that have "just been published" for basket-api's prod eu-west-1 rollout (overview-film-fixtures.ts shape()),
 * one more per GET /api/demo/arrive. Lets the rollout Overview's live-arrival sweep be seen on a poll. 0 = none.
 */
let arrivedBuilds = 0;
export const arriveBuild = (): number => ++arrivedBuilds;
export const resetArrivals = (): void => { arrivedBuilds = 0; };
export const arrivedBuildCount = (): number => arrivedBuilds;
