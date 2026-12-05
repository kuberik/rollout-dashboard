/**
 * /rollouts r5 "Views": ONE filtered set (dirPage(...).shown), three ways to see it. Pure helpers, no UI.
 *   parseView   ?view= -> 'list' | 'envs' | 'cards' (anything else = list)
 *   envGroups   the shown set split by environment, film pipeline order (dev, test, staging, prod, then unknown names A-Z)
 *   rollup      "12 rollouts · 1 failing" (a count is the rows the card lists)
 *   cap         first N + the number the fold hides; a fold never hides a single row (N+1 shows)
 */
import { tierRank, type DirItem } from './dir-model';

export type View = 'list' | 'envs' | 'cards';
export const VIEWS: { value: View; label: string }[] = [
	{ value: 'list', label: 'List' },
	{ value: 'envs', label: 'Environments' },
	{ value: 'cards', label: 'Cards' }
];
export const parseView = (sp: URLSearchParams): View => { const v = sp.get('view'); return v === 'envs' || v === 'cards' ? v : 'list'; };
export const CARDS_CAP = 60;
export const ENV_CAP = 50;

export type EnvGroup = { tier: string; items: DirItem[]; failing: number };
export function envGroups(items: DirItem[]): EnvGroup[] {
	const by = new Map<string, DirItem[]>();
	for (const i of items) (by.get(i.tier) ?? by.set(i.tier, []).get(i.tier)!).push(i);
	return [...by].map(([tier, its]) => ({ tier, items: its, failing: its.filter((i) => i.state === 'failing').length }))
		.sort((a, b) => tierRank(a.tier) - tierRank(b.tier) || a.tier.localeCompare(b.tier));
}
export const rollup = (n: number, failing: number): string => `${n} rollout${n === 1 ? '' : 's'}${failing ? ` · ${failing} failing` : ''}`;
export function cap<T>(items: T[], n: number, all: boolean): { shown: T[]; more: number } {
	if (all || items.length <= n + 1) return { shown: items, more: 0 };
	return { shown: items.slice(0, n), more: items.length - n };
}
