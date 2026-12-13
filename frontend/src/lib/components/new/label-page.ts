/**
 * LABEL PAGE (label-grouping lane B, 2026-12-12): the pure glue between the shared label model (lib/labels/labels.ts) and the pages that have
 * no QueryBar (Home, Apps, Environments). Filter state is the URL `label.*` params; this file turns a ticked value or a removed chip into the
 * next param set, and turns "rollouts + their apps" into the per-app label values a group-by needs. Nothing here duplicates labels.ts: it only
 * composes `parseLabelClauses` / `toggleValue` / `withLabelParams` / `groupByLabel`.
 */
import { removeClause, type Clause } from '$lib/components/filter/filter-model';
import { labelMenu, toggleLabelValue, parseLabelClauses, withLabelParams, tokenKeyOf, groupByLabel, valuesFromLabels, labelKeys, filterByLabels, isToolLabel, paramOf, type Labels, type LabelGroupOf, type LabelKey } from '$lib/labels/labels';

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

/** app -> label key -> values, the union over the app's rollouts (tool-written keys left out) */
function appLabelMap(rollouts: readonly RolloutLike[]): Map<string, Map<string, Set<string>>> {
	const by = new Map<string, Map<string, Set<string>>>();
	for (const r of rollouts) {
		const app = r.metadata?.name;
		if (!app) continue;
		const m = by.get(app) ?? new Map<string, Set<string>>();
		for (const [k, v] of Object.entries(r.metadata?.labels ?? {})) {
			if (isToolLabel(k) || v === '' || v == null) continue;
			const set = m.get(k) ?? new Set<string>();
			set.add(String(v));
			m.set(k, set);
		}
		by.set(app, m);
	}
	return by;
}
/** the Label menu's universe in APPS (label-grouping r2 UX-2): every visible key with its values, each counted once per app, over ALL the rollouts given */
export function appLabelUniverse(rollouts: readonly RolloutLike[], drawn?: ReadonlySet<string> | null): LabelKey[] {
	const by = appLabelMap(rollouts);
	/* R3 s5: `drawn` = the app names the page actually draws (Apps' rows, Home's scope); apps it does not draw never inflate a count the page cannot show */
	return labelKeys([...by.keys()].filter((a) => !drawn || drawn.has(a)), (app, key) => [...(by.get(app)?.get(key) ?? [])], (app) => [...(by.get(app)?.keys() ?? [])]);
}
/** R3-QA-5: every value of `key` on ANY rollout given (drawn app or not): what a "No <key>" link must exclude, so it never lists a rollout that carries a value Home does not draw */
export const knownValues = (rollouts: readonly RolloutLike[], key: string): string[] => (appLabelUniverse(rollouts).find((k) => k.key === key)?.values ?? []).map((v) => v.value);
/** the apps whose label values satisfy the clauses (an app whose rollouts disagree matches on any of its values); no clauses = every app */
export function appsMatching(rollouts: readonly RolloutLike[], clauses: readonly Clause[], applied?: ReadonlySet<string>): Set<string> {
	const by = appLabelMap(rollouts);
	const apps = [...by.keys()];
	if (!clauses.length) return new Set(apps);
	return new Set(filterByLabels(apps, clauses, (app, key) => [...(by.get(app)?.get(key) ?? [])], new Set(), applied));
}
/**
 * The Apps / Home Label menu: the SAME count rule as every other page (labels.ts `labelMenu`): a value's count = the drawn apps kept by every clause
 * EXCEPT the clause of the menu key itself, so the other values of a key already picked stay offered with their own counts. `drawn` = the apps the page draws.
 */
export function appLabelMenu(rollouts: readonly RolloutLike[], clauses: readonly Clause[], drawn?: ReadonlySet<string> | null, applied?: ReadonlySet<string>): LabelKey[] {
	const universe = appLabelUniverse(rollouts, drawn);
	return labelMenu(universe, (tk) => {
		const keep = appsMatching(rollouts, clauses.filter((c) => c.key !== tk), applied);
		return appLabelUniverse(rollouts, new Set([...keep].filter((a) => !drawn || drawn.has(a))));
	});
}
/** a remembered group-by key only counts while some app carries it (QA-4): a renamed or removed key must not group everything under "No <key>", and the control can still say None */
export const liveGroupKey = (key: string, universe: readonly LabelKey[]): string => (key && universe.some((k) => k.key === key) ? key : '');
/** `/rollouts` + the label params of `params` (a "View all" that keeps the page's label scope), optionally with one more `key=value` */
export function rolloutsHref(params: URLSearchParams, extra?: { key: string; value: string; not?: readonly string[] }, state?: string): string {
	const q = new URLSearchParams();
	if (state) q.set('state', state);
	for (const [k, v] of params) if (k.startsWith(paramOf(''))) q.set(k, v);
	/* `not`: the group that has NO value for the key links to "every known value excluded" (R2-UX-8) */
	if (extra?.not) q.set(paramOf(extra.key) + '!', extra.not.join(','));
	else if (extra) q.set(paramOf(extra.key), extra.value);
	const s = q.toString();
	return '/rollouts' + (s ? '?' + s : '');
}
