/**
 * LABELS: the one pure model behind "group and filter by a Rollout's Kubernetes labels" (owner 2026-12-12; no fixed groups, ALL labels).
 * ROLE: every list page draws its rows from `Rollout.metadata.labels`; this file decides which label keys a picker offers (tool-written keys
 * are hidden), which rows a `label.<key>` filter keeps, how rows fall into groups, how a count is spelt and what the page remembers.
 * The UI (LabelControl, LabelGroup) only draws and reports; pages never copy this.
 *
 * Generic over the row: a page gives `labelsOf(row)` (one rollout's labels) or, for a row that carries several values of one key (an app whose
 * rollouts disagree, a change touching several apps), `valuesOf(row, key)` -> string[]. Nothing here assumes one value per row.
 *
 * URL: `?label.team=payments,search` (is any of), `?label.team!=payments` (is none of). A label key that equals a page's own facet key
 * (`env`, `ns`, ...) spells its QueryBar token `label.<key>` (`label.env:prod`); otherwise the token is the key (`team:payments`).
 */
import { clauseOf, setValues, toggleValue, type Clause, type FacetDef, type FilterQuery } from '$lib/components/filter/filter-model';

export type Labels = Record<string, string>;
export type LabelsOf<E> = (e: E) => Labels | null | undefined;
export type ValuesOf<E> = (e: E, key: string) => string[];

/* ---------------------------------------------------------------- hidden keys */

/** keys the tools write (Helm, Flux, the cluster itself): never offered in a picker. `app.kubernetes.io/*` stays visible except `managed-by`. */
export function isToolLabel(key: string): boolean {
	if (key === 'app.kubernetes.io/managed-by') return true;
	const slash = key.indexOf('/');
	if (slash < 0) return false;
	const prefix = key.slice(0, slash).toLowerCase();
	if (prefix === 'app.kubernetes.io') return false;
	if (prefix === 'helm.sh') return true;
	if (prefix === 'kubernetes.io' || prefix === 'k8s.io' || prefix.endsWith('.kubernetes.io') || prefix.endsWith('.k8s.io')) return true;
	if (prefix === 'fluxcd.io' || prefix.endsWith('.fluxcd.io')) return true;
	return false;
}
/** the labels a picker may offer */
export function visibleLabels(labels: Labels | null | undefined): Labels {
	const out: Labels = {};
	for (const [k, v] of Object.entries(labels ?? {})) if (!isToolLabel(k)) out[k] = v;
	return out;
}

/** the one-value reading of `labelsOf` */
export const valuesFromLabels = <E,>(labelsOf: LabelsOf<E>): ValuesOf<E> => (e, key) => {
	const v = labelsOf(e)?.[key];
	return v === undefined || v === null || v === '' ? [] : [String(v)];
};

/* ---------------------------------------------------------------- universe */

export type LabelKey = { key: string; /** rows carrying the key */ rows: number; values: { value: string; rows: number }[] };
/** every visible key the rows carry, busiest first then name, each with its values (busiest first then name) */
export function labelKeys<E>(rows: readonly E[], valuesOf: ValuesOf<E>, allKeys: (e: E) => string[]): LabelKey[] {
	const byKey = new Map<string, { rows: number; vals: Map<string, number> }>();
	for (const e of rows) {
		for (const key of allKeys(e)) {
			if (isToolLabel(key)) continue;
			const vs = [...new Set(valuesOf(e, key))];
			if (!vs.length) continue;
			let k = byKey.get(key);
			if (!k) byKey.set(key, (k = { rows: 0, vals: new Map() }));
			k.rows++;
			for (const v of vs) k.vals.set(v, (k.vals.get(v) ?? 0) + 1);
		}
	}
	const rank = (a: [string, number], b: [string, number]) => b[1] - a[1] || a[0].localeCompare(b[0]);
	return [...byKey]
		.map(([key, k]) => ({ key, rows: k.rows, values: [...k.vals].sort(rank).map(([value, n]) => ({ value, rows: n })) }))
		.sort((a, b) => b.rows - a.rows || a.key.localeCompare(b.key));
}
/** `labelKeys` for rows that carry a plain labels map */
export const labelUniverse = <E,>(rows: readonly E[], labelsOf: LabelsOf<E>): LabelKey[] =>
	labelKeys(rows, valuesFromLabels(labelsOf), (e) => Object.keys(labelsOf(e) ?? {}));

/**
 * R3 s5 (R2-UX-1/3): the universe in the objects a PAGE DRAWS when those are not the rollouts themselves (Apps draw apps, Fleet draws clusters, Changes draw changes). Each
 * drawn `row` carries the labels of the `items` (rollouts) that belong to it: a value is counted once per ROW that has it among its items, so a menu count is exactly
 * the number of cards/rows the page shows after picking it. Rows the page does not draw are simply not passed.
 */
export function labelUniverseOver<R, I>(rows: readonly R[], itemsOf: (row: R) => readonly I[], labelsOf: LabelsOf<I>): LabelKey[] {
	const read = valuesFromLabels(labelsOf);
	const keysOf = (row: R) => [...new Set(itemsOf(row).flatMap((i) => Object.keys(labelsOf(i) ?? {})))];
	return labelKeys(rows, (row, key) => [...new Set(itemsOf(row).flatMap((i) => read(i, key)))], keysOf);
}

/**
 * R5-QA-1 / R5-QA-2: THE ONE menu rule, for every page's Label (and Group) menu. Keys and values come from the UNFILTERED `universe` (a menu never shrinks or vanishes
 * because other filters leave no rows) and keep its order (busiest first, then name: the bar's suggestions sort the same way, R5-UX-4). Each COUNT is what picking the
 * value would draw: `countsWithout(tokenKey)` returns the keys of the rows kept by every clause EXCEPT the clause of that key (the autocomplete's rule), so the other values
 * of a key already picked are still offered. A value no kept row carries counts 0.
 */
export function labelMenu(universe: readonly LabelKey[], countsWithout: (tokenKey: string) => readonly LabelKey[], taken: ReadonlySet<string> = new Set()): LabelKey[] {
	return universe.map((k) => {
		const c = countsWithout(tokenKeyOf(k.key, taken)).find((x) => x.key === k.key);
		const by = new Map((c?.values ?? []).map((v) => [v.value, v.rows]));
		return { key: k.key, rows: c?.rows ?? 0, values: k.values.map((v) => ({ value: v.value, rows: by.get(v.value) ?? 0 })) };
	});
}

/**
 * R3-DES-3: ONE key order for every Group and Label menu. Each page counts coverage in its own rows (apps, changes, clusters, deploys), so sorting by
 * those counts gave a different order per page. The order is the fleet's: keys by the number of ROLLOUTS carrying them, then name. The always-mounted
 * layout FleetGate calls `rememberKeyOrder` with the rollout universe; `orderKeys` sorts any page's keys by it (a key the rollouts do not know sorts after,
 * by the page's own coverage, then name).
 */
let keyRank = new Map<string, number>();
export function rememberKeyOrder(rolloutUniverse: readonly LabelKey[]): void {
	keyRank = new Map([...rolloutUniverse].sort((a, b) => b.rows - a.rows || a.key.localeCompare(b.key)).map((k, i) => [k.key, i]));
}
export function orderKeys<K extends { key: string; rows: number }>(keys: readonly K[]): K[] {
	const r = (k: string) => keyRank.get(k) ?? Infinity;
	return [...keys].sort((a, b) => (r(a.key) === r(b.key) ? b.rows - a.rows || a.key.localeCompare(b.key) : r(a.key) < r(b.key) ? -1 : 1));
}

/* ---------------------------------------------------------------- filter */

const PREFIX = 'label.';
/** the QueryBar token / clause key of a label key: its own name, or `label.<key>` when the page already has a facet of that name */
export const tokenKeyOf = (key: string, taken: ReadonlySet<string>): string => (taken.has(key.toLowerCase()) || key.startsWith(PREFIX) ? PREFIX + key : key);
/** the label key behind a clause key (the inverse of tokenKeyOf, given the same `taken`) */
export const labelKeyOf = (tokenKey: string, taken: ReadonlySet<string>): string => (tokenKey.startsWith(PREFIX) && (taken.has(tokenKey.slice(PREFIX.length).toLowerCase()) || tokenKey.slice(PREFIX.length).startsWith(PREFIX)) ? tokenKey.slice(PREFIX.length) : tokenKey);
/** the URL param name of a label key */
export const paramOf = (key: string): string => PREFIX + key;

/** the label keys a URL names (`label.team=`, `label.team!=`) */
export function urlLabelKeys(params: URLSearchParams): string[] {
	const out = new Set<string>();
	for (const name of params.keys()) {
		if (!name.startsWith(PREFIX)) continue;
		const k = name.slice(PREFIX.length).replace(/!$/, '');
		if (k) out.add(k);
	}
	return [...out];
}
const listOf = (v: string | null): string[] => [...new Set((v ?? '').split(',').map((x) => x.trim()).filter(Boolean))];
/** the label clauses a URL spells, clause key = token key (`taken` = the page's own facet keys) */
export function parseLabelClauses(params: URLSearchParams, taken: ReadonlySet<string>): Clause[] {
	const out: Clause[] = [];
	for (const key of urlLabelKeys(params)) {
		const isV = listOf(params.get(paramOf(key)));
		const notV = listOf(params.get(paramOf(key) + '!'));
		const tk = tokenKeyOf(key, taken);
		if (isV.length) out.push({ key: tk, op: 'is', values: isV });
		else if (notV.length) out.push({ key: tk, op: 'not', values: notV });
	}
	return out;
}
/** is this clause a label clause of the page (not one of its own facets, `owned`) */
export const isLabelClause = (c: Clause, owned: ReadonlySet<string>): boolean => !owned.has(c.key);
/** `params` with every `label.*` replaced by the query's label clauses (clauses whose key is not in `owned`); other params are kept */
export function withLabelParams(params: URLSearchParams, query: FilterQuery, owned: ReadonlySet<string>, taken: ReadonlySet<string> = owned): URLSearchParams {
	const out = new URLSearchParams(params);
	for (const name of [...out.keys()]) if (name.startsWith(PREFIX)) out.delete(name);
	for (const c of query.clauses) {
		if (!isLabelClause(c, owned) || !c.values.length) continue;
		out.set(paramOf(labelKeyOf(c.key, taken)) + (c.op === 'not' ? '!' : ''), c.values.join(','));
	}
	return out;
}
/** the query without its label clauses / only with them */
export const withoutLabelClauses = (q: FilterQuery, owned: ReadonlySet<string>): FilterQuery => ({ ...q, clauses: q.clauses.filter((c) => owned.has(c.key)) });
export const labelClausesOf = (q: FilterQuery, owned: ReadonlySet<string>): Clause[] => q.clauses.filter((c) => isLabelClause(c, owned) && c.values.length);

/**
 * A tick in the Label menu (R1-QA-6). A key filtered with `is` toggles the value in or out. A key under a `not` clause (`-team:search`) shows its
 * values as EXCLUDED: pressing an excluded value takes it out of the list (an emptied clause goes away); pressing any other value means "show me that
 * one", so the clause becomes `is <value>`: a tick never silently adds to a NOT list.
 */
export function toggleLabelValue(query: FilterQuery, tokenKey: string, value: string): FilterQuery {
	const c = clauseOf(query, tokenKey);
	if (c?.op !== 'not') return toggleValue(query, tokenKey, value);
	return c.values.includes(value) ? setValues(query, tokenKey, c.values.filter((v) => v !== value)) : setValues(query, tokenKey, [value], 'is');
}

/** does a row pass a label clause (`labelKey` = the label key, not the token key) */
export function matchesLabel<E>(e: E, labelKey: string, c: Pick<Clause, 'op' | 'values'>, valuesOf: ValuesOf<E>): boolean {
	if (!c.values.length) return true;
	const have = valuesOf(e, labelKey);
	const hit = have.some((v) => c.values.includes(v));
	return c.op === 'is' ? hit : !hit;
}
/**
 * THE ONE "APPLIED" RULE (R4-QA-1 / R4-QA-2): a label clause is applied iff its label key is in `applied`, the visible (non-tool) keys carried by at least one
 * rollout of the UNFILTERED fleet (`fleet-labels.svelte.ts` publishes it; pages pass `appliedKeys()`). Unapplied clauses never filter and every page marks them
 * "not applied" with `unappliedClauses`. Without `applied` (pure callers, tests) the keys the given rows carry stand in, tool keys excluded.
 */
export function appliedClauses(clauses: readonly Clause[], applied: ReadonlySet<string>, taken: ReadonlySet<string> = new Set()): Clause[] {
	return clauses.filter((c) => c.values.length && applied.has(labelKeyOf(c.key, taken)));
}
/** the rows that pass every label clause (AND across keys, OR within a key); pages with a QueryBar filter through the bar instead */
export function filterByLabels<E>(rows: readonly E[], clauses: readonly Clause[], valuesOf: ValuesOf<E>, taken: ReadonlySet<string> = new Set(), applied?: ReadonlySet<string>): E[] {
	const live = applied
		? appliedClauses(clauses, applied, taken)
		: clauses.filter((c) => c.values.length && !isToolLabel(labelKeyOf(c.key, taken)) && rows.some((e) => valuesOf(e, labelKeyOf(c.key, taken)).length));
	if (!live.length) return rows as E[];
	return rows.filter((e) => live.every((c) => matchesLabel(e, labelKeyOf(c.key, taken), c, valuesOf)));
}
/**
 * The clauses the rule above does NOT apply (a typo, a stale shared link, a tool key). Every page draws them the same way, marked "not applied" with an x.
 * `ready` false (the fleet is still loading) = none, so a real key never flashes as unapplied.
 */
export function unappliedClauses(clauses: readonly Clause[], applied: ReadonlySet<string>, taken: ReadonlySet<string> = new Set(), ready = true): Clause[] {
	if (!ready) return [];
	return clauses.filter((c) => c.values.length && !applied.has(labelKeyOf(c.key, taken)));
}
/** `filterByLabels` straight from the URL */
export const filterByLabelParams = <E,>(rows: readonly E[], params: URLSearchParams, valuesOf: ValuesOf<E>, taken: ReadonlySet<string> = new Set(), applied?: ReadonlySet<string>): E[] =>
	filterByLabels(rows, parseLabelClauses(params, taken), valuesOf, taken, applied);

/** QueryBar facets for label keys (`many`: a row carries several values of a key, e.g. a change touching several apps): token `team:payments`, URL `label.team` (honoured through FacetDef.param) */
export function labelFacetDefs<E>(keys: readonly string[], valuesOf: ValuesOf<E>, taken: ReadonlySet<string>, many = false): FacetDef<E>[] {
	return [...new Set(keys)].filter((k) => !isToolLabel(k)).map((key) => ({
		key: tokenKeyOf(key, taken),
		param: paramOf(key),
		label: key,
		of: (e: E) => valuesOf(e, key)[0] ?? '',
		...(many ? { many: (e: E) => valuesOf(e, key) } : {})
	}));
}

/* ---------------------------------------------------------------- group */

export type LabelGroupOf<E> = { key: string; /** the label value; '' for the "No <key>" group */ value: string; /** "payments" or "No team" */ title: string; rows: E[] };
/** rows grouped by one label key: value groups by size (desc) then name, the "No <key>" group last; a row with several values sits in each */
export function groupByLabel<E>(rows: readonly E[], key: string, valuesOf: ValuesOf<E>): LabelGroupOf<E>[] {
	const by = new Map<string, E[]>();
	const none: E[] = [];
	for (const e of rows) {
		const vs = [...new Set(valuesOf(e, key))];
		if (!vs.length) { none.push(e); continue; }
		for (const v of vs) { const g = by.get(v); if (g) g.push(e); else by.set(v, [e]); }
	}
	const groups: LabelGroupOf<E>[] = [...by].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).map(([value, rs]) => ({ key, value, title: value, rows: rs }));
	if (none.length) groups.push({ key, value: '', title: noWord(key), rows: none });
	return groups;
}
/** the title of the group that has no value: "No team" (a key's last path part: `app.kubernetes.io/part-of` -> "No part-of") */
export const noWord = (key: string): string => `No ${shortKey(key)}`;
/** a key as a person says it: the name after the last slash */
export const shortKey = (key: string): string => key.slice(key.lastIndexOf('/') + 1);
/** R5-UX-3: the empty state's button names what it clears: the one label key ("Clear team filter"), "Clear label filters" for several, "Clear filters" when other filters or words are on too (then it clears them all) */
export const clearWord = (labelKeys: readonly string[], mixed: boolean): string => (mixed ? 'Clear filters' : labelKeys.length === 1 ? `Clear ${shortKey(labelKeys[0]!)} filter` : 'Clear label filters');

/* ---------------------------------------------------------------- words */

/** "1 rollout", "12 rollouts" (thousands with a comma); `plural` for an irregular noun */
export function countWord(n: number, noun: string, plural: string = noun + 's'): string {
	return `${n.toLocaleString('en-US')} ${n === 1 ? noun : plural}`;
}

/* ---------------------------------------------------------------- group rollup */

export type RollupState = 'failing' | 'held' | 'moving' | 'waiting';
export type RollupPart = { /** the state, or 'total' for the closing count */ state: RollupState | 'total'; n: number; /** "2 failing", "25 rollouts" */ text: string };
const ROLLUP_ORDER: readonly RollupState[] = ['failing', 'held', 'moving', 'waiting'];
/**
 * The ONE header rollup of a label group on every page (R2-DECISIONS section 1): the group's adverse states in words, non-zero only, then the
 * spelled-out total: `groupRollup({ failing: 2, held: 1 }, 25, 'rollout')` -> "2 failing", "1 held", "25 rollouts". Pages join the parts with " · "
 * and may draw their state mark before a part (never colour on the words).
 */
export function groupRollup(counts: Partial<Record<RollupState, number>>, total: number, noun: string, plural: string = noun + 's'): RollupPart[] {
	const parts: RollupPart[] = [];
	for (const state of ROLLUP_ORDER) {
		const n = counts[state] ?? 0;
		if (n > 0) parts.push({ state, n, text: `${n.toLocaleString('en-US')} ${state}` });
	}
	parts.push({ state: 'total', n: total, text: countWord(total, noun, plural) });
	return parts;
}
/** the parts as one line: "2 failing · 1 held · 25 rollouts" */
export const rollupText = (parts: readonly RollupPart[]): string => parts.map((p) => p.text).join(' · ');

/* ---------------------------------------------------------------- remembered group-by */

const GB = 'kuberik.groupBy.';
/** the page's remembered group-by key ('' = none); storage may be absent or throw (private window, blocked site data) */
export function loadGroupBy(page: string): string {
	try { return globalThis.localStorage?.getItem(GB + page) ?? ''; } catch { return ''; }
}
export function saveGroupBy(page: string, key: string): void {
	try {
		if (key) globalThis.localStorage?.setItem(GB + page, key);
		else globalThis.localStorage?.removeItem(GB + page);
	} catch { /* remembered grouping is a convenience */ }
}
