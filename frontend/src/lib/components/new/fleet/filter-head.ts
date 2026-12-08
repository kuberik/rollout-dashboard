/**
 * FILTER HEAD MODEL (exp/fleet, coordinator ruling 2026-12-04): what the slim strip above /rollouts says when the URL names ONE environment
 * (`?env=prod`) or ONE cluster (`?cluster=edge-use1`). Pure; the strips (EnvFilterHeader, ClusterFilterHeader) only draw it.
 * Counts come from fleet-model, i.e. the same `entries()` the list below filters, so the strip and the list cannot disagree.
 */
import type { FilterQuery } from '$lib/components/filter/filter-model';
import type { FleetCounts } from './fleet-model';
import type { MarkSiteState } from '$lib/view-models/wave-mark';

/** the one value of an `is` clause on `key`, or null (two values, a `not`, or none: no strip) */
export const soleValue = (f: FilterQuery, key: string): string | null => {
	const c = f.clauses.find((x) => x.key === key && x.op === 'is');
	return c && c.values.length === 1 ? c.values[0]! : null;
};
/** the worst state of a set of places, as one dot and one word (the canvas node's grammar) */
export function worstWord(c: FleetCounts): { state: MarkSiteState; word: string } {
	if (c.failing) return { state: 'failed', word: `${c.failing} failing` };
	if (c.held) return { state: 'held', word: `${c.held} held` };
	if (c.moving) return { state: 'deploying', word: `${c.moving} deploying` };
	if (c.waiting) return { state: 'held', word: `${c.waiting} waiting` };
	return { state: 'done', word: 'At rest' };
}
/** "2h", "45m", "3d": the time to an instant, for "opens in 2h" */
export function inWords(iso: string | null, now: number): string | null {
	if (!iso) return null;
	const m = Math.round((Date.parse(iso) - now) / 60000);
	if (!Number.isFinite(m) || m <= 0) return null;
	return m < 60 ? `${m}m` : m < 48 * 60 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}
/** "3s ago", "47m ago" */
export function agoWords(iso: string | null, now: number): string | null {
	if (!iso) return null;
	const s = Math.max(1, Math.round((now - Date.parse(iso)) / 1000));
	return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 172800 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
}

/**
 * THE ONE SPELLING of "this env / this cluster, as the rollouts list". Fleet nodes, lane tags, the strips and the /envs + /fleet/clusters
 * redirects all build their link here. VIEW is the /rollouts view the filter opens in: '' (the default page, where the strips render today);
 * becomes 'r6' once the rollouts lane's header slot in RolloutsR6 lands (coordinator 2026-12-04), a one-line switch.
 */
export const ROLLOUTS_VIEW: string = ''; /* 2026-12-07 (R4-UX-06): the default /rollouts page IS the search list, so a filter link carries no opt= (an ?opt=r6 left behind switched views) */ // /* r6 is THE rollouts page (coordinator 2026-12-04): its query bar shows env: / cluster: as tokens, the strip sits in its header slot */
export const rolloutsFilterHref = (key: 'env' | 'cluster', value: string, keep?: URLSearchParams): string => {
	const sp = new URLSearchParams(keep);
	sp.delete('opt');
	if (ROLLOUTS_VIEW) sp.set('opt', ROLLOUTS_VIEW);
	sp.set(key, value);
	return `/rollouts?${sp.toString()}`;
};
