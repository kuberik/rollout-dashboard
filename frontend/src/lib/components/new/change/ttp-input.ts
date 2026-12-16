/**
 * The change page's facts -> the Time to prod model's input. One adapter so the change page and an app's median read the same instants
 * (the places' first deploys, the release's created, the clocks of waiting places), never a second derivation.
 */
import type { Place, Unit, Ev } from './detail-model';
import type { TtpInput, TtpHold } from '$lib/view-models/time-to-prod';

export function ttpInputOf(o: {
	mergedAt: string;
	openedAt?: string | null;
	places: Place[];
	all: Unit[];
	events: Ev[] | null;
	prodAt?: string | null;
	now: number;
}): TtpInput {
	const landed = o.places.filter((p) => (p.kind === 'running' || p.kind === 'failed') && p.since);
	const tiers = landed.map((p) => ({ tier: p.tier as string, at: p.since as string }));
	const holds: TtpHold[] = o.places
		.filter((p) => p.kind === 'waiting' && p.since)
		.map((p) => ({ tier: p.tier as string, kind: p.group === 'approval' ? ('approval' as const) : ('held' as const), since: p.since as string }));
	const released = (o.events ?? []).filter((e) => e.kind === 'released' && e.at).map((e) => e.at as string).sort()[0] ?? null;
	const prodTotal = o.all.filter((u) => u.tier === 'prod').length;
	const prodDone = o.places.filter((p) => p.tier === 'prod' && p.kind === 'running').length;
	return { mergedAt: o.mergedAt, openedAt: o.openedAt ?? null, releasedAt: released, tiers, holds, prodAt: o.prodAt ?? null, prod: prodTotal > 0 ? { done: prodDone, of: prodTotal } : null, now: o.now };
}
