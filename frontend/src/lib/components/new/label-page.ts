/**
 * LABEL PAGE (label-grouping lane B, 2026-12-12): the pure glue between the shared label model (lib/labels/labels.ts) and the pages that have
 * no QueryBar (Home, Apps, Environments). Filter state is the URL `label.*` params; this file turns a ticked value or a removed chip into the
 * next param set, and turns "rollouts + their apps" into the per-app label values a group-by needs. Nothing here duplicates labels.ts: it only
 * composes `parseLabelClauses` / `toggleValue` / `withLabelParams` / `groupByLabel`.
 */
import { removeClause, type Clause } from '$lib/components/filter/filter-model';
import { toggleLabelValue, parseLabelClauses, withLabelParams, tokenKeyOf, groupByLabel, valuesFromLabels, type Labels, type LabelGroupOf } from '$lib/labels/labels';

const NONE: ReadonlySet<string> = new Set();
/** these pages own no facet keys, so a clause key IS the label key */
export const clausesOfParams = (params: URLSearchParams): Clause[] => parseLabelClauses(params, NONE);

/** `params` with `key=value` ticked or unticked (any-of within a key); other params are kept */
export function toggleLabelParam(params: URLSearchParams, key: string, value: string): URLSearchParams {
	const q = { q: '', clauses: clausesOfParams(params) };
	return withLabelParams(params, toggleLabelValue(q, tokenKeyOf(key, NONE), value), NONE);
}
/** `params` without the label clause `key` (a chip's x) */
export function clearLabelParam(params: URLSearchParams, key: string): URLSearchParams {
	const q = { q: '', clauses: clausesOfParams(params) };
	return withLabelParams(params, removeClause(q, key), NONE);
}

type RolloutLike = { metadata?: { name?: string; labels?: Labels } };
/** an app's values of one label key: the union over its rollouts (an app whose rollouts disagree has several); app = rollout name */
export function appLabelValues(rollouts: readonly RolloutLike[], key: string): Map<string, string[]> {
	const read = valuesFromLabels<RolloutLike>((r) => r.metadata?.labels);
	const by = new Map<string, Set<string>>();
	for (const r of rollouts) {
		const app = r.metadata?.name;
		if (!app) continue;
		const set = by.get(app) ?? new Set<string>();
		for (const v of read(r, key)) set.add(v);
		by.set(app, set);
	}
	return new Map([...by].map(([app, set]) => [app, [...set]]));
}
/** apps grouped by a label key (labels.ts `groupByLabel`: size desc then name, "No <key>" last, an app with several values sits in each) */
export function groupApps<T>(apps: readonly T[], appOf: (t: T) => string, rollouts: readonly RolloutLike[], key: string): LabelGroupOf<T>[] {
	const values = appLabelValues(rollouts, key);
	return groupByLabel(apps, key, (t) => values.get(appOf(t)) ?? []);
}

export type LookCounts = { failing: number; held: number; moving: number; healthy: number; total: number };
/** per label group, how many of its apps are on each state (every app once, on its worst state: `looks` is app -> state) */
export function lookCountsByGroup(looks: ReadonlyMap<string, keyof Omit<LookCounts, 'total'>>, groups: readonly { apps: readonly string[] }[]): LookCounts[] {
	return groups.map((g) => {
		const c: LookCounts = { failing: 0, held: 0, moving: 0, healthy: 0, total: 0 };
		for (const app of new Set(g.apps)) { const l = looks.get(app); if (!l) continue; c[l]++; c.total++; }
		return c;
	});
}
