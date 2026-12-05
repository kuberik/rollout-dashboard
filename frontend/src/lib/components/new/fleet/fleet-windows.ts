/**
 * FLEET WINDOWS: the deploy windows (RolloutSchedule / ClusterRolloutSchedule) a Fleet detail surface names, from the SAME `schedules` map the
 * live source carries (`GET /api/schedules`, key '' = the hub). Pure. open/closed is the product's own predicate (api/schedules.ts isBlocking):
 * an Allow window is closed while inactive, a Deny window is closed while active.
 * An environment is knowable only through a schedule's `rolloutSelector.matchLabels.environment`; a schedule with no such label is cluster-wide
 * and is never attributed to an environment (the header omits it rather than guess).
 */
import type { NetworkSchedules, NetworkScheduleObject } from '$lib/api/schedules';

export type FleetWindow = { name: string; open: boolean; env: string | null; cluster: string; /** ISO instant the window next opens or closes, when the schedule publishes it */ next: string | null };
type Sel = NetworkScheduleObject & { spec?: { action?: 'Allow' | 'Deny'; rolloutSelector?: { matchLabels?: Record<string, string> } } };

const nameOf = (o: NetworkScheduleObject) => o.metadata?.annotations?.['gate.kuberik.com/pretty-name'] || o.metadata?.name || 'Window';
const closed = (o: NetworkScheduleObject) => { const a = o.status?.active === true; const act = o.spec?.action; return (act === 'Allow' && !a) || (act === 'Deny' && a); };

/** the windows of one cluster ('' key = the hub), deduped by name */
export function windowsOf(schedules: ReadonlyMap<string, NetworkSchedules> | null | undefined, key: string, cluster: string): FleetWindow[] {
	const s = schedules?.get(key);
	if (!s) return [];
	const all = [...(s.rolloutSchedules?.items ?? []), ...(s.clusterRolloutSchedules?.items ?? [])] as Sel[];
	const seen = new Set<string>();
	const out: FleetWindow[] = [];
	for (const o of all) {
		const name = nameOf(o);
		const env = o.spec?.rolloutSelector?.matchLabels?.environment ?? null;
		const k = `${name}/${env ?? ''}`;
		if (seen.has(k)) continue;
		seen.add(k);
		out.push({ name, open: !closed(o), env, cluster, next: o.status?.nextTransition ?? null });
	}
	return out;
}

/** the schedules key of a cluster: the hub is '' */
export const scheduleKey = (c: { name: string; role: 'hub' | 'spoke' }) => (c.role === 'hub' ? '' : c.name);

/** the windows that name `env` through their selector, over the clusters it runs on, deduped by name */
export function windowsOfEnv(schedules: ReadonlyMap<string, NetworkSchedules> | null | undefined, clusters: { name: string; role: 'hub' | 'spoke' }[], env: string): FleetWindow[] {
	const seen = new Set<string>();
	return clusters.flatMap((c) => windowsOf(schedules, scheduleKey(c), c.name)).filter((w) => w.env === env && !seen.has(w.name) && !!seen.add(w.name));
}
