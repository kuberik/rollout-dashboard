/**
 * r4 "Directory" view logic (pure, tested in r4-view.test.ts): URL-held Group / Sort, grouping into sections, the 50-row cap, quick-filter toggles.
 * Shared by r5's List view. Chips write the SAME state:/env: tokens the QueryBar writes (filter-model toggleValue), so bar and chips never disagree.
 */
import { toggleValue, clauseOf, type FilterQuery } from '$lib/components/filter/filter-model';
import { STATE_WORD, type StateKey } from '../rollouts-filter';
import { tierRank, SORTS, type DirItem, type SortKey } from './dir-model';

export type GroupBy = 'none' | 'env' | 'ns';
export const GROUPS: { value: GroupBy; label: string }[] = [{ value: 'none', label: 'None' }, { value: 'env', label: 'Environment' }, { value: 'ns', label: 'Namespace' }];
export const SORT_OPTS: { value: SortKey; label: string }[] = [{ value: 'state', label: 'Status' }, { value: 'name', label: 'Name' }, { value: 'recent', label: 'Recent' }];
export const CAP = 50;

export const parseGroup = (p: URLSearchParams): GroupBy => { const g = p.get('group'); return g === 'env' || g === 'ns' ? g : 'none'; };
export const parseSort = (p: URLSearchParams): SortKey => { const s = p.get('sort'); return s === 'name' || s === 'recent' ? s : 'state'; };
/** `?group=&sort=` written onto params; defaults (none / state) are left out so the plain URL stays plain */
export function viewParams(p: URLSearchParams, group: GroupBy, sort: SortKey): URLSearchParams {
	const out = new URLSearchParams(p);
	if (group === 'none') out.delete('group'); else out.set('group', group);
	if (sort === 'state') out.delete('sort'); else out.set('sort', sort);
	return out;
}

export const toggleState = (f: FilterQuery, k: StateKey): FilterQuery => toggleValue(f, 'state', k);
export const toggleEnv = (f: FilterQuery, tier: string): FilterQuery => toggleValue(f, 'env', tier.toLowerCase());
export const isOn = (f: FilterQuery, key: 'state' | 'env', v: string): boolean => !!clauseOf(f, key)?.values.includes(v.toLowerCase());
export const stateWord = (k: StateKey) => STATE_WORD[k];

export type Section = { key: string; kind: GroupBy; label: string; items: DirItem[] };
/** the capped list as sections: `none` is one section with no header; env in pipeline order; namespaces A-Z. Cap applies to the list order, then sections are cut from it. */
export function sections(items: DirItem[], group: GroupBy, sort: SortKey, cap = CAP): { sections: Section[]; shown: number } {
	const sorted = [...items].sort(SORTS[sort]);
	if (group === 'none') { const s = sorted.slice(0, cap); return { sections: [{ key: 'all', kind: 'none', label: '', items: s }], shown: s.length }; }
	const by = new Map<string, DirItem[]>();
	for (const i of sorted) { const k = group === 'env' ? i.tier : i.ns || 'default'; (by.get(k) ?? by.set(k, []).get(k)!).push(i); }
	const keys = [...by.keys()].sort((a, b) => (group === 'env' ? tierRank(a) - tierRank(b) : 0) || a.localeCompare(b));
	let left = cap;
	const out: Section[] = [];
	for (const k of keys) { if (left <= 0) break; const its = by.get(k)!.slice(0, left); left -= its.length; out.push({ key: k, kind: group, label: k, items: its }); }
	return { sections: out, shown: cap - left };
}
/** the section's size BEFORE the cap (its header count must agree with the list it labels when nothing is folded) */
export const sectionTotals = (items: DirItem[], group: GroupBy): Map<string, number> => { const m = new Map<string, number>(); for (const i of items) { const k = group === 'env' ? i.tier : i.ns || 'default'; m.set(k, (m.get(k) ?? 0) + 1); } return m; };
