import type { QueryKey, QueryObserverOptions } from '@tanstack/svelte-query';
import { apiJson } from './errors';
import { apiPath } from './urls';
import { SOURCE_CLUSTER_ANNOTATION } from '../source-dashboard';
import type { ReleaseSliceObject, ReleaseSourceObject } from '../releases/catalogue';
import type {
    Rollout,
    Kustomization,
    OCIRepository,
    RolloutGate,
    Environment,
    RolloutTest,
    KruiseRollout,
    HelmRelease,
    RolloutDependency
} from '../../types';

export type RolloutResponse = {
    rollout: Rollout | null;
    kustomizations?: { items: Kustomization[] };
    /** The rollout's HelmReleases (annotation, chartRef or Kustomization-inventory association); `items` is empty on a cluster without the CRD. */
    helmReleases?: { items: HelmRelease[] };
    ociRepositories?: { items: OCIRepository[] };
    rolloutGates?: { items: RolloutGate[] };
    environment?: Environment;
    kruiseRollout?: KruiseRollout | null;
    rolloutTests?: { items: RolloutTest[] };
    /**
     * RFC 3339 instant of the bound ImageRepository's last scan, or `''` when
     * there is none (main.go's rollout GET handler). Rollout detail's
     * "Check for new versions" compares it before/after a reconcile request
     * to know the scan really ran.
     */
    imageRepoScanTime?: string;
};

export type ClusterInfo = {
    url: string;
    name: string;
};

export type ClusterError = {
    url: string;
    name: string;
    error: string;
    /** true: the hub still merged this cluster's LAST-KNOWN items (not current); absent: its items are missing entirely. */
    stale?: boolean;
    /** when the stale items were last fetched OK (RFC3339) */
    lastSeen?: string;
    /** why the cluster's data is stale or missing: 'slow' = it is up but did not answer in time (cached data shown); 'unreachable' = fetch error / breaker open. Absent on older hubs: read as unreachable. */
    reason?: 'slow' | 'unreachable';
    /** how the read failed, typed: timeout (no answer in time), unreachable (could not connect), rejected (HTTP error, see `status`), bad_answer (not a dashboard response). Absent on older hubs. `error` stays for compatibility and is never printed. */
    kind?: 'timeout' | 'unreachable' | 'rejected' | 'bad_answer';
    /** the HTTP status when kind is 'rejected' */
    status?: number;
    /** what was wrong with a 'bad_answer': 'not_json' | 'wrong_shape' */
    detail?: string;
};

export type RolloutsListResponse = {
    rollouts: { items: Rollout[] };
    environments?: { items: Environment[] };
    kustomizations?: { items: Kustomization[] };
    // Lightweight KruiseRollout list across queried namespaces. Frontend
    // correlates each kuberik Rollout to its KruiseRollouts via the linked
    // Kustomization's inventory entries (group: rollouts.kruise.io).
    kruiseRollouts?: { items: KruiseRollout[] };
    // RolloutTests across the queried namespaces (main.go's list handler): a canary step a test owns waits on the test, not a person (`stepPausedOf`).
    rolloutTests?: { items: RolloutTest[] } | null;
    // RolloutDependency objects across the queried namespaces and clusters. Each
    // item carries the same source-cluster annotation as `rollouts`; a consumer,
    // its provider and the dependency always share one namespace on one cluster.
    // Null/absent when the source cluster has no RolloutDependency CRD installed —
    // that is not an error and is not reported in clusterErrors.
    rolloutDependencies?: { items: RolloutDependency[] } | null;
    // release-controller catalogue. Same source-cluster annotation as
    // `rollouts`; null/absent when the CRDs are not installed. Ingested into
    // the registry by `installReleaseCatalogueFeed`, never read directly.
    releaseSources?: { items: ReleaseSourceObject[] } | null;
    releaseSlices?: { items: ReleaseSliceObject[] } | null;
    // Multi-cluster: discovered spoke clusters (absent when single-cluster).
    clusters?: ClusterInfo[];
    // Multi-cluster: spokes that could not be reached.
    clusterErrors?: ClusterError[];
    /**
     * ⭐ SUPPORTING LISTS THIS RESPONSE COULD NOT READ, BY NAME.
     *
     * `kustomizations` / `environments` / `kruiseRollouts` are each fetched in
     * their own goroutine server-side, and a failure there logs and leaves the
     * list nil — which arrives here as an EMPTY list, indistinguishable from
     * "this cluster has none". Consumers that read emptiness as a FACT about a
     * rollout must check this first: `derivePipeline` treats an empty
     * `kruiseRollouts` as "no canary pipeline" and collapses a 14-stage card to
     * its 3-stage fallback, so one failed read redraws the page and the next
     * poll redraws it back.
     *
     * Absent or empty means every list was read. `rolloutDependencies` is never
     * listed here — a nil there is the ordinary answer on a cluster without the
     * CRD, not a failure.
     */
    partialReads?: string[];
};

type QueryOverrides<TData> = Omit<
    QueryObserverOptions<TData, Error, TData, TData, QueryKey>,
    'queryKey' | 'queryFn'
>;

export const rolloutQueryKey = (namespace: string, name: string, cluster?: string) =>
    ['rollout', namespace, name, cluster] as const;

export const rolloutsListQueryKey = ['rollouts', 'all'] as const;

/**
 * ⛔ A 404 IS NO LONGER SWALLOWED INTO `{ rollout: null }`.
 *
 * It used to be, and the result was a page that could not tell "this rollout
 * has no history yet" from "this rollout does not exist". It also never fired
 * on the live cluster, because the backend answers **500** for a missing
 * rollout (verified: `500` + `details: '... "does-not-exist" not found'`), so
 * the branch that existed to handle absence was dead code while the real case
 * fell through to `throw new Error('Failed to load rollout')` — a string that
 * threw the server's sentence away and left the query retrying forever.
 *
 * Both now become an `ApiError` carrying `status` and the server's `details`,
 * and `ApiError.isMissing` is the single place that knows both shapes.
 */
export async function fetchRollout(
    namespace: string,
    name: string,
    cluster?: string
): Promise<RolloutResponse> {
    const res = await apiJson<RolloutResponse>(apiPath(cluster, `/rollouts/${namespace}/${name}`));
    return withSourceCluster(res, cluster);
}

/**
 * The list stamps every item with the cluster it came from; a response that
 * lacks the stamp (an older backend) gets the cluster the request named, so the
 * rollout finds its release catalogue (keyed by cluster) either way.
 */
export function withSourceCluster<R extends { rollout?: Rollout | null }>(res: R, cluster?: string): R {
    const r = res?.rollout;
    if (!r || !cluster || r.metadata?.annotations?.[SOURCE_CLUSTER_ANNOTATION]) return res;
    return {
        ...res,
        rollout: { ...r, metadata: { ...r.metadata, annotations: { ...r.metadata?.annotations, [SOURCE_CLUSTER_ANNOTATION]: cluster } } }
    } as R;
}

export async function fetchRolloutsList(): Promise<RolloutsListResponse> {
    return apiJson<RolloutsListResponse>('/api/rollouts');
}

export async function fetchRolloutsInNamespace(namespace: string): Promise<RolloutsListResponse> {
    return apiJson<RolloutsListResponse>(`/api/rollouts?namespace=${encodeURIComponent(namespace)}`);
}

export const rolloutsInNamespaceQueryKey = (namespace: string) =>
    ['rollouts', 'namespace', namespace] as const;

export function rolloutsInNamespaceQueryOptions({
    namespace,
    options
}: {
    namespace: string;
    options?: QueryOverrides<RolloutsListResponse>;
}) {
    return {
        queryKey: rolloutsInNamespaceQueryKey(namespace),
        queryFn: () => fetchRolloutsInNamespace(namespace),
        ...options
    };
}

export function rolloutQueryOptions({
    namespace,
    name,
    cluster,
    options
}: {
    namespace: string;
    name: string;
    cluster?: string;
    options?: QueryOverrides<RolloutResponse>;
}) {
    return {
        queryKey: rolloutQueryKey(namespace, name, cluster),
        queryFn: () => fetchRollout(namespace, name, cluster),
        ...options
    };
}

export function rolloutsListQueryOptions({
    options
}: {
    options?: QueryOverrides<RolloutsListResponse>;
} = {}) {
    return {
        queryKey: rolloutsListQueryKey,
        queryFn: () => fetchRolloutsList(),
        ...options
    };
}

export async function fetchClusterInfo(): Promise<ClusterInfo> {
    return apiJson<ClusterInfo>('/api/cluster');
}

export const clusterInfoQueryKey = ['cluster-info'] as const;

export function clusterInfoQueryOptions(options?: QueryOverrides<ClusterInfo>) {
    return {
        queryKey: clusterInfoQueryKey,
        queryFn: fetchClusterInfo,
        staleTime: 60000,
        ...options
    };
}

export type PermissionsResponse = {
    permissions: {
        update: boolean;
        patch: boolean;
        /** may create rolloutapprovals in the rollout's namespace; absent from an older backend (then: allowed, the server still decides) */
        approve?: boolean;
    };
    resource: {
        apiGroup: string;
        kind: string;
        name: string;
        namespace: string;
    };
};

export async function fetchRolloutPermissions(
    namespace: string,
    name: string,
    cluster?: string
): Promise<PermissionsResponse> {
    return apiJson<PermissionsResponse>(
        apiPath(cluster, `/rollouts/${namespace}/${name}/permissions/all`)
    );
}

export const rolloutPermissionsQueryKey = (namespace: string, name: string, cluster?: string) =>
    ['rollout-permissions', namespace, name, cluster] as const;

export function rolloutPermissionsQueryOptions({
    namespace,
    name,
    cluster,
    options
}: {
    namespace: string;
    name: string;
    cluster?: string;
    options?: QueryOverrides<PermissionsResponse>;
}) {
    return {
        queryKey: rolloutPermissionsQueryKey(namespace, name, cluster),
        queryFn: () => fetchRolloutPermissions(namespace, name, cluster),
        ...options
    };
}

export type RolloutTestsResponse = {
    rolloutTests: { items: RolloutTest[] };
    kruiseRollout?: KruiseRollout | null;
};

export async function fetchRolloutTests(
    namespace: string,
    name: string,
    cluster?: string
): Promise<RolloutTestsResponse> {
    return apiJson<RolloutTestsResponse>(
        apiPath(cluster, `/rollouts/${namespace}/${name}/rollout-tests`)
    );
}

// `cluster` rides the key (matching `rolloutQueryKey`'s own shape) so a
// RolloutTest event's `applyChangeEvents` predicate — namespace AND cluster —
// can't invalidate the wrong cluster's same-named entry, and so a rollout
// detail visit on one cluster doesn't serve another cluster's cached tests.
export const rolloutTestsQueryKey = (namespace: string, name: string, cluster?: string) =>
    ['rollout-tests', namespace, name, cluster] as const;

export function rolloutTestsQueryOptions({
    namespace,
    name,
    cluster,
    options
}: {
    namespace: string;
    name: string;
    cluster?: string;
    options?: QueryOverrides<RolloutTestsResponse>;
}) {
    return {
        queryKey: rolloutTestsQueryKey(namespace, name, cluster),
        queryFn: () => fetchRolloutTests(namespace, name, cluster),
        ...options
    };
}

/**
 * ⭐ PERF-2026-09-04 — DEPLOYMENT CHILDREN, PUSH NOT POLL.
 *
 * `ResourcesCard.svelte` used to run its own `setInterval(refresh, 5000)`
 * per expanded deployment, with a hand-rolled `Record<key, {replicaSets,
 * loading, error}>` cache — its own `fetch`, outside TanStack Query, so it
 * ignored the SSE change stream entirely and never slowed down even when the
 * stream was healthy. This is that lookup as a real query, so it gets the
 * same push-not-poll treatment (`applyChangeEvents`' `Deployment`/
 * `ReplicaSet` handling in `./events`) and the same stream-aware cadence
 * every other rollout-scoped query has.
 */
export type ReplicaSetPod = {
    name: string;
    phase: string;
    ready: boolean;
    terminating?: boolean;
    message?: string;
    restarts?: number;
    age?: string;
};

export type DeploymentReplicaSet = {
    name: string;
    desiredReplicas: number;
    readyReplicas: number;
    // ⭐ PERF-2026-09-04 §C.7 churn follow-up — `main.go`'s children handler
    // has always put `replicas` (the RS's OWN `status.replicas`, distinct
    // from `desiredReplicas`/`spec.replicas`) on the wire; this type just
    // never declared it. Optional because it's genuinely new to callers that
    // built a `DeploymentReplicaSet` by hand before this field existed (none
    // currently do, but nothing should require it either).
    replicas?: number;
    isCurrentRS?: boolean;
    pods?: ReplicaSetPod[];
};

export type DeploymentChildrenResponse = {
    replicaSets: DeploymentReplicaSet[];
};

export async function fetchDeploymentChildren(
    namespace: string,
    name: string,
    cluster?: string
): Promise<DeploymentChildrenResponse> {
    return apiJson<DeploymentChildrenResponse>(
        apiPath(cluster, `/namespaces/${namespace}/deployments/${name}/children`)
    );
}

// ⭐ `cluster` sits BEFORE namespace/name (unlike `rolloutQueryKey` and its
// siblings, which put it last) so it lines up with `applyChangeEvents`'
// `deployment-children` predicate in `./events` — see that predicate's own
// comment for why the position matters there. Normalised to `''` here (not
// left `undefined`) so the key is stable for TanStack's own equality check
// and so the invalidation predicate's `key[1] ?? ''` always finds a real
// string to compare against `ev.cluster`.
export const deploymentChildrenQueryKey = (namespace: string, name: string, cluster?: string) =>
    ['deployment-children', cluster ?? '', namespace, name] as const;

export function deploymentChildrenQueryOptions({
    namespace,
    name,
    cluster,
    enabled,
    options
}: {
    namespace: string;
    name: string;
    cluster?: string;
    /** Only fetch/poll while the deployment's children are actually shown. */
    enabled?: boolean;
    options?: QueryOverrides<DeploymentChildrenResponse>;
}) {
    return {
        queryKey: deploymentChildrenQueryKey(namespace, name, cluster),
        queryFn: () => fetchDeploymentChildren(namespace, name, cluster),
        enabled,
        ...options
    };
}
