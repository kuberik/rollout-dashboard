/**
 * The change page's facts -> the Time to prod model's input. One adapter so the change page, an app's median and Home's fleet median read
 * the same instants (each place's first carrying deploy, first healthy, first finished bake; the release's created; the clocks of places
 * waiting now; the PR's readyAt), never a second derivation.
 */
import { classified, spineOf, type Place, type Ev } from './detail-model';
import type { HomeState, TChange } from '../data';
import { buildTtp, type ReadySource, type TtpHold, type TtpInput, type TtpVM } from '$lib/view-models/time-to-prod';
import { pullJson } from '../github-read.svelte';

export type Ready = { readyAt: string | null; readySource: ReadySource | null };

export function ttpInputOf(o: { mergedAt: string; ready?: Ready | null; places: Place[]; events: Ev[] | null; now: number }): TtpInput {
	const places = o.places.filter((p) => p.ttp?.at).map((p) => ({ tier: p.tier as string, at: p.ttp!.at, healthyAt: p.ttp!.healthyAt, bakedAt: p.ttp!.bakedAt }));
	const holds: TtpHold[] = o.places
		.filter((p) => p.kind === 'waiting' && p.since)
		.map((p) => ({ tier: p.tier as string, kind: p.group === 'approval' ? ('approval' as const) : ('held' as const), since: p.since as string }));
	const released = (o.events ?? []).filter((e) => e.kind === 'released' && e.at).map((e) => e.at as string).sort()[0] ?? null;
	return { mergedAt: o.mergedAt, readyAt: o.ready?.readyAt ?? null, readySource: o.ready?.readySource ?? null, releasedAt: released, places, holds, now: o.now };
}

/** `github.com/<owner>/<repo>/pull/<n>` of a change, or null for a direct commit */
export function prOf(c: Pick<TChange, 'prHref'>): { owner: string; repo: string; n: number } | null {
	const m = /github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/.exec(c.prHref ?? '');
	return m ? { owner: m[1], repo: m[2], n: Number(m[3]) } : null;
}

/**
 * The PR's ready-to-merge instant, from the record GitHub's `pulls/{n}` answers (`readyAt`, `readySource`; the backend reads the issue
 * timeline once per merged PR and keeps it). Through `pullJson`, the browser's persisted GitHub cache. Null while it has not answered,
 * for a direct commit, or from a backend without the field: the card then starts at the merge (no Merge row), never a guess.
 */
export function readyOf(c: Pick<TChange, 'prHref'>, known?: { readyAt?: string | null; readySource?: string | null } | null): Ready | null {
	const src = known && known.readyAt !== undefined ? known : (() => { const pr = prOf(c); return pr ? pullJson<{ readyAt?: string | null; readySource?: string | null }>(pr.owner, pr.repo, pr.n) : null; })();
	if (!src?.readyAt) return null;
	const s = src.readySource;
	return { readyAt: src.readyAt, readySource: s === 'merge_queue' || s === 'auto_merge' || s === 'approval' ? s : null };
}

/** One change's Time to prod as its change page draws it (app median and Home's fleet median read this, so all three agree). */
export function ttpOfChange(c: TChange, scenario: HomeState, now: number): TtpVM | null {
	if (!c.mergedAt) return null;
	const cl = classified(c, scenario);
	return buildTtp(ttpInputOf({ mergedAt: c.mergedAt, ready: readyOf(c), places: cl.places, events: spineOf(c, scenario, cl.places), now }));
}
