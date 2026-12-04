// The hub annotates every item it returns with the cluster it came from, so the
// frontend can tell apart identically-named resources that live on different
// clusters. Without this, an Environment from one cluster can match a Rollout of
// the same name/namespace on another cluster.
//
// Two annotations are stamped: the cluster NAME (used for name-based routing) and
// the dashboard URL (legacy; kept for compatibility).
import { href } from './paths';
export const SOURCE_CLUSTER_ANNOTATION = 'rollout-dashboard.kuberik.com/source-cluster';
export const SOURCE_DASHBOARD_ANNOTATION = 'rollout-dashboard.kuberik.com/source-dashboard';

type Annotated = { metadata?: { annotations?: Record<string, string> | null } } | null | undefined;

// The cluster NAME an item came from (empty for un-annotated items, e.g. a
// single-rollout detail fetch — those get their cluster from the route instead).
export function sourceClusterName(obj: Annotated): string {
	return obj?.metadata?.annotations?.[SOURCE_CLUSTER_ANNOTATION] ?? '';
}

export function sourceDashboardURL(obj: Annotated): string {
	return obj?.metadata?.annotations?.[SOURCE_DASHBOARD_ANNOTATION] ?? '';
}

type RolloutLike = {
	metadata?: { name?: string; namespace?: string; annotations?: Record<string, string> | null };
};
type EnvironmentLike = {
	metadata?: { namespace?: string; annotations?: Record<string, string> | null };
	spec?: { rolloutRef?: { name?: string } };
};

// True when the rollout is the one the environment points at AND both come from
// the same cluster. The source-cluster check is what stops a prod-cluster rollout
// from matching a dev-cluster environment of the same name/namespace once the hub
// has merged both clusters' resources into one list.
export function rolloutMatchesEnvironment(rollout: RolloutLike, env: EnvironmentLike): boolean {
	return (
		sourceClusterName(rollout) === sourceClusterName(env) &&
		rollout.metadata?.namespace === env.metadata?.namespace &&
		env.spec?.rolloutRef?.name === rollout.metadata?.name
	);
}

/* changes-why perf: `rollouts.find((r) => rolloutMatchesEnvironment(r, env))` and its mirror ran once per environment / rollout over the whole other list (O(E x R),
   a second of the first derivation on the stress fleet). The same match (cluster, namespace, name; the FIRST in list order wins) through an index built once per list. */
const keyOf = (cluster: string, ns: string | undefined, name: string | undefined) => `${cluster}\u0000${ns ?? '\u0001'}\u0000${name ?? '\u0001'}`;
const rolloutIdx = new WeakMap<object, Map<string, RolloutLike>>();
const envIdx = new WeakMap<object, Map<string, EnvironmentLike>>();
/** the first rollout of `rollouts` that `rolloutMatchesEnvironment(r, env)` is true for */
export function rolloutOfEnvironment<R extends RolloutLike>(rollouts: readonly R[], env: EnvironmentLike): R | undefined {
	let idx = rolloutIdx.get(rollouts);
	if (!idx) {
		idx = new Map();
		for (const r of rollouts) { const k = keyOf(sourceClusterName(r), r.metadata?.namespace, r.metadata?.name); if (!idx.has(k)) idx.set(k, r); }
		rolloutIdx.set(rollouts, idx);
	}
	return idx.get(keyOf(sourceClusterName(env), env.metadata?.namespace, env.spec?.rolloutRef?.name)) as R | undefined;
}
/** the first environment of `environments` that `rolloutMatchesEnvironment(rollout, e)` is true for */
export function environmentOfRollout<E extends EnvironmentLike>(environments: readonly E[], rollout: RolloutLike): E | undefined {
	let idx = envIdx.get(environments);
	if (!idx) {
		idx = new Map();
		for (const e of environments) { const k = keyOf(sourceClusterName(e), e.metadata?.namespace, e.spec?.rolloutRef?.name); if (!idx.has(k)) idx.set(k, e); }
		envIdx.set(environments, idx);
	}
	return idx.get(keyOf(sourceClusterName(rollout), rollout.metadata?.namespace, rollout.metadata?.name)) as E | undefined;
}

// Build a rollout detail route with the cluster name embedded in the path, e.g.
// /rollouts/prod/checkout-prod/checkout-app[/history]. The cluster name is
// resolved to a URL server-side by the proxy, so no ?dashboard=<url> is needed.
export function rolloutPath(
	cluster: string,
	namespace: string,
	name: string,
	sub?: string
): string {
	const base = `/rollouts/${encodeURIComponent(cluster)}/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`;
	return href(sub ? `${base}/${sub}` : base);
}
