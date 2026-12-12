import { loadGroupBy, saveGroupBy } from '$lib/labels/labels';
/** one page's remembered group-by as reactive state (localStorage `kuberik.groupBy.<page>`, labels.ts load/save: try/catch inside) */
export function groupByState(page: string) {
	let key = $state(loadGroupBy(page));
	return { get key() { return key; }, set(k: string) { key = k; saveGroupBy(page, k); } };
}
