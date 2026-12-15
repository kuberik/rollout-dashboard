/**
 * LIVE DATA (r39, 2026-11-08) — the ONE place the five list pages' data comes from.
 * Role: the pages used to read the pinned incident fixture through data.ts. They now read the same API answers every other page reads
 * (rollouts list + environments + kustomizations + kruiseRollouts + dependencies, the fleet health checks, GitHub changes, the viewer's
 * GitHub login); a provider component (`FleetSource.svelte`) assembles those into a `FleetSource` and installs it here. data.ts / home-data.ts
 * read `liveSource()` first. With nothing installed (unit tests, truth expectations) they fall back to the pinned fixture, which is never a
 * page's data source. The mock API (MOCK_API=1) serves the incident fixture over the same routes, so mock mode draws the same pictures.
 * Reactive ($state.raw): everything that derives from `homeModel()` re-runs when a poll or a stream event swaps the source.
 */
import type { Change } from '$lib/api/changes';
import type { RolloutHealthChecks } from '$lib/api/health-checks';
import type { Environment, KruiseRollout, Kustomization, Rollout, RolloutDependency, RolloutTest } from '../../../../types';

import type { NetworkSchedules } from '$lib/api/schedules';

export type GithubFacts = { configured: boolean | null; connected: boolean; login?: string; avatarUrl?: string };
export type FleetSource = {
	rollouts: Rollout[];
	/** FleetGate `labels` only: every visible label key (+ values, counts) over ALL rollouts, before the URL `label.*` filter narrowed `rollouts`, so a menu never shrinks to the filtered set */
	/** `rollouts` is narrowed by a URL label filter (label-grouping): app-wide counts must not read it */
	labelFiltered?: boolean;
	/** present with `labelFiltered`: the SAME source over ALL rollouts (before the URL filter), for app-wide counts (the nav's Home badge reads it, so it is never frozen or missing on a filtered deep link) */
	unfiltered?: Omit<FleetSource, 'unfiltered'>;
	labelUniverse?: readonly import('$lib/labels/labels').LabelKey[];
	environments: Environment[];
	rolloutDependencies: { items: RolloutDependency[] } | null;
	kustomizations: Kustomization[];
	kruiseRollouts: KruiseRollout[];
	changes: Change[];
	/** why `changes` is empty when it is: GitHub not connected / not configured / the read failed. `ok` = the list is the answer. */
	changesState: 'ok' | 'not_connected' | 'not_configured' | 'error' | 'loading';
	/** the schedules are still on their way (FleetGate): Home draws a skeleton, never "Nothing scheduled". Absent = not a live source. */
	schedulesState?: 'loading' | 'ok';
	healthChecks: readonly RolloutHealthChecks[] | null;
	/** the RolloutTest objects of the fleet (spec.rolloutName = the KruiseRollout, spec.stepIndex = the canary step, status.phase). Optional: a source that omits it draws no Tests row. */
	rolloutTests?: readonly RolloutTest[] | null;
	github: GithubFacts;
	/** lower-cased GitHub login of the signed-in viewer ('' when GitHub is not connected) */
	me: string;
	now: Date;
	/** the source's `now` is the wall clock (the app's own gate): ages count from the instant they are asked, as the banners' live clock does, never from the last 60s tick */
	liveClock?: boolean;
	/** the RolloutSchedule / ClusterRolloutSchedule objects per cluster (`GET /api/schedules?namespace=all`, `''` = the hub): the join that lets a closed deploy window read as a window, not as a gate or a check. Optional: absent = not asked. */
	schedules?: ReadonlyMap<string, NetworkSchedules> | null;
};

let installed = $state.raw<FleetSource | null>(null);
export const liveSource = (): FleetSource | null => installed;
export const installLiveSource = (s: FleetSource | null): void => { installed = s; };
