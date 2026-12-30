import type { components } from './rollout-types';
import type { ManagedResourceStatus as ManagedResourceStatusType } from './managed-resource';

export type { DependencyBreak, RollbackSelection, AutoRollbackStatus, SkippedRollbackTarget } from './rollout-types';

type RolloutSchema = components['schemas']['Rollout'];
/** The old status lists rollout-controller no longer writes: releases come from the ReleaseSlice catalogue (src/lib/releases/catalogue.ts). Absent here so svelte-check refuses any read of them. */
type RetiredReleaseLists = 'availableReleases' | 'releaseCandidates' | 'gatedReleaseCandidates';
/** The schema's one release entry (the catalogue's VersionInfo is built on it). */
export type SchemaRelease = NonNullable<
	NonNullable<RolloutSchema['status']>['availableReleases']
>[number];
type RolloutStatusBase = Omit<NonNullable<RolloutSchema['status']>, RetiredReleaseLists>;
type HistoryBase = NonNullable<RolloutStatusBase['history']>[number];
/**
 * A bake keeps no state on the Rollout: the dashboard judges each HealthCheck from its own status (`$lib/view-models/bake-evaluate`,
 * a mirror of rollout-controller `pkg/bake`). What it needs from the Rollout is the attempt counter (rises on a deploy and a retry; absent = 0
 * before the bake engine), the release a history entry deployed being a patch (`version.patches`), and `spec.patches.bakePercent`.
 * Hand-written: the generated schema (scripts/generate-types.sh) predates them.
 */
export type Rollout = Omit<RolloutSchema, 'status' | 'spec'> & {
	spec?: NonNullable<RolloutSchema['spec']> & {
		/** how patch releases roll out: every bake runs bakePercent % of its time (floored at the check's minTime) */
		patches?: { bakePercent?: number };
	};
	status?: Omit<RolloutStatusBase, 'history'> & {
		history?: (Omit<HistoryBase, 'version'> & {
			attempt?: number;
			version: HistoryBase['version'] & { patches?: string };
		})[];
	};
};
export type RolloutGate = components['schemas']['RolloutGate'];
/** One measurement a health check reports (rollout-controller `status.observations[]`, max 16). Values are decimal strings. */
export type HealthObservation = {
	name: string;
	kind: 'Threshold' | 'Ratio' | 'Count' | 'State';
	value?: string;
	/** Threshold: the budget the value is held against */
	limit?: string;
	/** Ratio: the denominator */
	total?: string;
	/** Threshold: which side of the limit is bad */
	direction?: 'Above' | 'Below';
	unit?: string;
	window?: string;
	healthy?: boolean;
	observedTime?: string;
	/** One line about the thing observed, verbatim from the provider (a resource status message, an alert's identifying labels, a monitor's alerting groups, or the error when the check could not run). Never parsed. Absent on older controllers. */
	message?: string;
};
type HealthCheckBase = components['schemas']['HealthCheck'];
/** `spec.bake`: `time` is how long the check must be healthy (patch scaling shortens it), `timeout` the ABSOLUTE deadline for the whole bake from the attempt's start (greater than `time`; scaling never shortens it) */
export type HealthCheckBakeSpec = { time?: string; minTime?: string; timeout?: string };
/** `spec.sourceRef`: the producer that generated the check (a ResourceHealthCheck, PrometheusAlertCheck ...); unset on a hand-written check */
export type HealthCheckSourceRef = { apiVersion: string; kind: string; name: string };
export type HealthCheck = Omit<HealthCheckBase, 'status' | 'spec'> & {
	spec?: NonNullable<HealthCheckBase['spec']> & { bake?: HealthCheckBakeSpec; sourceRef?: HealthCheckSourceRef };
	status?: NonNullable<HealthCheckBase['status']> & {
		observations?: HealthObservation[];
		/** when the provider last evaluated the check (RFC3339) */
		lastEvaluatedTime?: string;
		/** the check's health history, written by the provider (pkg/bake.Observe); `Evaluate` reads it, see `bake-evaluate.ts`.
		 *  healthySince: since when what the check observes has been healthy (Unhealthy clears it, and so does a change in what is observed;
		 *  a plain Pending leaves it). */
		healthySince?: string;
		/** for which (deploymentId, attempt) of each Rollout that selects the check it was last reset; the Rollout's reading is fresh when its own entry equals its current pair and the status is not the reset */
		observedRollouts?: { namespace: string; name: string; deploymentId: number; attempt: number }[];
		/** the identity of what the check observes; a change restarts healthySince (provider-side, nothing to read here) */
		observed?: { hash: string; count: number; since: string; filledAt?: string; joined?: number; members?: string[] };
	};
};
export type Environment = components['schemas']['Environment'];
export type RolloutTest = components['schemas']['RolloutTest'];
export type Kustomization = components['schemas']['Kustomization'];
export type OCIRepository = components['schemas']['OCIRepository'];
export type KruiseRollout = components['schemas']['KruiseRollout'];
export type ManagedResourceStatus = ManagedResourceStatusType;
/**
 * A Flux HelmRelease (helm.toolkit.fluxcd.io/v2) as `/api/rollouts/:ns/:name` embeds it. Hand-written and loose on purpose: the
 * backend reads HelmReleases unstructured (no typed Flux helm API), and the CRD is not part of the generated schemas.
 */
export type HelmRelease = {
	apiVersion?: string;
	kind?: string;
	metadata?: { name?: string; namespace?: string; generation?: number; annotations?: Record<string, string> };
	spec?: Record<string, any>;
	status?: Record<string, any>;
};

// Auto-generated: Extract array element type from Rollout status schema
type RolloutStatus = Required<Rollout>['status'];
export type HistoryEntry = Required<RolloutStatus>['history'][number];

// RolloutDependency is hand-written, not generated: scripts/generate-types.sh
// builds rollout-types.ts from the CRDs on rollout-controller's main branch, and
// the RolloutDependency CRD is not published there yet.
export type {
	RolloutDependency,
	RolloutDependencyList,
	RolloutDependencySpec,
	RolloutDependencyStatus,
	RolloutDependencyCondition,
	ProviderRolloutReference,
	BlockedRelease,
	ReleaseRequires
} from './rollout-dependency-types';
export {
	releaseRequires,
	releaseMetadataUnresolved,
	dependencyCondition,
	dependencySourceCluster,
	SOURCE_CLUSTER_ANNOTATION,
	SOURCE_DASHBOARD_ANNOTATION
} from './rollout-dependency-types';
