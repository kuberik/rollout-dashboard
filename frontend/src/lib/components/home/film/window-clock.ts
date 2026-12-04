/**
 * WINDOW CLOCK (exp/home-h3, SPEC-R2 D1). ONE source for "when does the deploy window that holds this place open?", read by both
 * Up next (h3/up-next.ts `windowEvents`) and the Needs-you Spotlight (home-film.ts `opensAt`), so the two never print two clocks.
 * Rule: a blocking RolloutSchedule / ClusterRolloutSchedule (an Allow window that is closed, or a Deny window that is active) whose
 * managedGates include a non-passing gate of the place; the soonest `status.nextTransition` after `now`. Pure core + one live gather.
 */
import { NOW, source } from '$lib/components/home/sketch/home-data';
import { findRolloutByPath } from '$lib/rollout-identity';

export type Sched = { metadata?: { name?: string; namespace?: string; annotations?: Record<string, string> }; spec?: { action?: 'Allow' | 'Deny' }; status?: { active?: boolean; nextTransition?: string; managedGates?: string[] } };
export type SchedulesIn = ReadonlyMap<string, { rolloutSchedules?: { items?: Sched[] } | null; clusterRolloutSchedules?: { items?: Sched[] } | null }> | null | undefined;
export type WindowPlace = { ns: string; gates: { name: string; passing?: boolean }[] };

export const allSchedules = (s: SchedulesIn): Sched[] => [...(s?.values() ?? [])].flatMap((n) => [...(n.rolloutSchedules?.items ?? []), ...(n.clusterRolloutSchedules?.items ?? [])]);
/** a schedule refusing builds right now: an Allow window that is closed, or a Deny window that is active */
export const blocking = (s: Sched): boolean => (s.spec?.action === 'Allow' && s.status?.active !== true) || (s.spec?.action === 'Deny' && s.status?.active === true);

/** a RolloutSchedule lists gate names and only counts in its own namespace; a ClusterRolloutSchedule lists plain names or `namespace/name` */
export function managesFailingGate(s: Sched, p: WindowPlace): boolean {
	const managed = new Set(s.status?.managedGates ?? []);
	return p.gates.some((g) => g.passing !== true && (managed.has(`${p.ns}/${g.name}`) || (managed.has(g.name) && (!s.metadata?.namespace || s.metadata.namespace === p.ns))));
}

/** the soonest blocking window that holds this place, with the instant it opens; null when none */
export function windowFor(schedules: SchedulesIn, p: WindowPlace, now: number): { at: number; schedule: Sched } | null {
	let best: { at: number; schedule: Sched } | null = null;
	for (const s of allSchedules(schedules)) {
		const at = s.status?.nextTransition ? Date.parse(s.status.nextTransition) : NaN;
		if (!blocking(s) || !Number.isFinite(at) || at <= now || !managesFailingGate(s, p)) continue;
		if (!best || at < best.at) best = { at, schedule: s };
	}
	return best;
}

/** the instant the blocking window of a place opens (ms), or null */
export const windowOpensAt = (schedules: SchedulesIn, p: WindowPlace, now: number): number | null => windowFor(schedules, p, now)?.at ?? null;

/** live gather: the place a `/rollouts/...` href names, read from the live source */
export function placeOfHref(href: string): WindowPlace | null {
	const raws = source().rollouts as unknown as { metadata: { name: string; namespace: string }; status?: { gates?: { name: string; passing?: boolean }[] } }[];
	const raw = findRolloutByPath(raws as never, href) as (typeof raws)[number] | null;
	return raw ? { ns: raw.metadata.namespace, gates: raw.status?.gates ?? [] } : null;
}
export function opensAtForHref(href: string): number | null {
	const p = placeOfHref(href);
	return p ? windowOpensAt(source().schedules, p, NOW.getTime()) : null;
}
