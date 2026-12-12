/**
 * CHANGES x LABELS (label-grouping, 2026-12-12). ROLE: the pure side of "filter and group the Changes page by the Kubernetes labels of the
 * apps a change touches". A change touches SEVERAL apps (`ChangeEntry.apps`) and an app is a rollout NAME that runs in several environments, so a
 * change has a SET of values per label key: the union over its apps' rollouts. A change matches `team:payments` when ANY of its apps carries the
 * value (filter-model `FacetDef.many`), and sits in every group it touches (labels.ts `groupByLabel`).
 * The page (ChangesTeamList) draws; the one filter source is its QueryBar (tokens `team:payments`, URL `?label.team=payments`).
 */
import type { Rollout } from '../../../types';
import { labelKeys, labelFacetDefs, groupByLabel, isToolLabel, type Labels, type ValuesOf, type LabelKey, type LabelGroupOf } from '$lib/labels/labels';
import type { FacetDef } from '../filter/filter-model';
import type { ChangeEntry } from './changes-filter';

/** the page's own facet keys: a label key equal to one is spelt `label.<key>` */
export const CHANGE_KEYS: ReadonlySet<string> = new Set(['repo', 'author', 'state', 'env', 'landed']);

/** every app (rollout name) -> the labels of each rollout that runs it (one per environment/cluster) */
export type AppLabels = ReadonlyMap<string, readonly Labels[]>;
export function appLabelIndex(rollouts: readonly Pick<Rollout, 'metadata'>[]): AppLabels {
	const m = new Map<string, Labels[]>();
	for (const r of rollouts) {
		const name = r.metadata?.name, labels = r.metadata?.labels as Labels | undefined;
		if (!name || !labels) continue;
		const l = m.get(name);
		if (l) l.push(labels); else m.set(name, [labels]);
	}
	return m;
}

/** the values a change carries for a label key: the union over every app it touches */
export const changeValuesOf = (index: AppLabels): ValuesOf<Pick<ChangeEntry, 'apps'>> => (e, key) => {
	const out = new Set<string>();
	for (const app of e.apps ?? []) for (const l of index.get(app) ?? []) { const v = l[key]; if (v !== undefined && v !== null && v !== '') out.add(String(v)); }
	return [...out];
};
/** every label key any app of the change carries (visible ones only are kept by labelKeys) */
export const changeKeysOf = (index: AppLabels) => (e: Pick<ChangeEntry, 'apps'>): string[] => [...new Set((e.apps ?? []).flatMap((a) => (index.get(a) ?? []).flatMap((l) => Object.keys(l))))].filter((k) => !isToolLabel(k));

/** the QueryBar facets for the label keys: multi-valued, token `team:payments`, URL `label.team` */
export const changeLabelDefs = (keys: readonly string[], index: AppLabels): FacetDef<ChangeEntry>[] => labelFacetDefs<ChangeEntry>(keys, changeValuesOf(index), CHANGE_KEYS, true);
/** the keys and values (counts = changes) of the given entries */
export const changeLabelKeys = (entries: readonly ChangeEntry[], index: AppLabels): LabelKey[] => labelKeys(entries, changeValuesOf(index), changeKeysOf(index));

export type ScopeGroup<R, L> = { group: LabelGroupOf<ChangeEntry>; stops: { col: string; rows: R[] }[]; /** in-flight changes in the group */ total: number; landed: L[] };
/**
 * The in-flight stops (and landed rows) fallen into groups of one label's values: ordered like groupByLabel (size, then name, "No <key>" last),
 * a change sits in EVERY group it touches, each group keeps the stop order (the plumb-line reading). Groups with no in-flight change and no landed
 * one are not drawn.
 */
export function groupScope<R extends { col: string }, L>(stops: readonly { col: string; rows: R[] }[], landed: readonly L[], key: string, entryOf: (r: R) => ChangeEntry, landedEntryOf: (l: L) => ChangeEntry, valuesOf: ValuesOf<ChangeEntry>): ScopeGroup<R, L>[] {
	const flat = [...stops.flatMap((s) => s.rows.map(entryOf)), ...landed.map(landedEntryOf)];
	const inGroup = (e: ChangeEntry, value: string) => { const vs = valuesOf(e, key); return value ? vs.includes(value) : !vs.length; };
	return groupByLabel(flat, key, valuesOf).map((group) => {
		const st = stops.map((s) => ({ col: s.col, rows: s.rows.filter((r) => inGroup(entryOf(r), group.value)) }));
		return { group, stops: st, total: st.reduce((n, s) => n + s.rows.length, 0), landed: landed.filter((l) => inGroup(landedEntryOf(l), group.value)) };
	});
}
