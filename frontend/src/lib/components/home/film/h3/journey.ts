/**
 * JOURNEY MODEL (exp/home-h3, lane B). "Where is my latest change, and how long did each hop take?"
 * The viewer's newest change (classifyChanges mineP, newest mergedAt) drawn as stops: Merged, Built, then the tiers of its app.
 *   Merged  the change's mergedAt
 *   Built   the build's own `created` in the release catalogue; no time when the catalogue does not carry it (never invented)
 *   tier    the oldest history entry of that tier's rollout that deploys THIS change (changeBySha on the entry's revision)
 * A hop duration sits on a connector only when both ends have a time. Marks of the tier stops are home-film.ts `trackOf`, unchanged.
 * `journeyOf` is pure (tested); `collectJourney` gathers the plain data from the live source.
 */
import { classifyChanges } from '$lib/components/new/changes-page';
import { TIERS } from '$lib/components/new/change-view';
import { source, historyAt, changeBySha } from '$lib/components/home/sketch/home-data';
import { availableReleases } from '$lib/releases/registry.svelte';
import type { HomeState } from '$lib/components/new/data';
import { trackOf, type Mark, type Track } from '../home-film';
import type { BeadState } from '$lib/view-models/bead';

export type JourneyStop = { id: string; label: string; kind: 'done' | 'here' | 'next'; mark: Mark; at: number | null; tier: string | null };
export type Journey = {
	/** the change's key (the same as its Your changes row's key), so Home can leave it out of that list when both show */
	key: string; app: string; ref: string; title: string; href: string; stops: JourneyStop[];
	/** hops[i] joins stops[i] and stops[i+1]: "+6m" or null when an end has no time */
	hops: (string | null)[]; track: Track;
};
export type JourneyIn = {
	key: string; app: string; ref: string; title: string; href: string; mergedAt: string; builtAt: string | null;
	tiers: string[]; col: string; state: BeadState | string; tierAt: Record<string, string | null>;
};

/** "+45s" · "+6m" · "+1h 5m" · "+2d 3h" */
export function hop(from: number | null, to: number | null): string | null {
	if (from === null || to === null || !(to >= from)) return null;
	const s = Math.round((to - from) / 1000);
	if (s < 1) return null; /* the same second: nothing to say */
	if (s < 60) return `+${s}s`;
	const m = Math.round(s / 60);
	if (m < 60) return `+${m}m`;
	const h = Math.floor(m / 60);
	if (h < 24) return m % 60 ? `+${h}h ${m % 60}m` : `+${h}h`;
	return h % 24 ? `+${Math.floor(h / 24)}d ${h % 24}h` : `+${Math.floor(h / 24)}d`;
}
const ms = (iso: string | null | undefined): number | null => { const t = iso ? Date.parse(iso) : NaN; return Number.isFinite(t) ? t : null; };

/** "14:02" today, "Tue 14:02" on another day; `tz` undefined = the viewer's zone */
export function clockOf(at: number, now: number, tz?: string): string {
	const o = { timeZone: tz } as const;
	const t = new Date(at).toLocaleTimeString('en-GB', { ...o, hour: '2-digit', minute: '2-digit', hour12: false });
	const day = (x: number) => new Date(x).toLocaleDateString('en-GB', { ...o });
	return day(at) === day(now) ? t : `${new Date(at).toLocaleDateString('en-GB', { ...o, weekday: 'short' })} ${t}`;
}

export function journeyOf(i: JourneyIn): Journey {
	const track = trackOf(i.tiers, i.col, i.state);
	const builtAt = ms(i.builtAt);
	const reachedTier = track.stops.some((s) => s.kind !== 'next');
	const built: JourneyStop = { id: 'built', label: 'Built', tier: null, at: builtAt, kind: reachedTier || builtAt !== null ? 'done' : 'next', mark: reachedTier || builtAt !== null ? 'done' : 'notreached' };
	const stops: JourneyStop[] = [
		{ id: 'merged', label: 'Merged', tier: null, at: ms(i.mergedAt), kind: 'done', mark: 'done' },
		built,
		...track.stops.map((s): JourneyStop => ({ id: s.tier, label: s.tier, tier: s.tier, kind: s.kind, mark: s.mark, at: s.kind === 'next' ? null : ms(i.tierAt[s.tier]) }))
	];
	/* a waiting change has not reached the stop its gate guards: that stop is 'next' already (trackOf), so it carries no time */
	const hops = stops.slice(0, -1).map((s, k) => hop(s.at, stops[k + 1].at));
	return { key: i.key, app: i.app, ref: i.ref, title: i.title, href: i.href, stops, hops, track };
}

/** the live gather */
export function collectJourney(hs: HomeState): Journey | null {
	const mine = classifyChanges(hs).mineP.filter((p) => p.authored && Number.isFinite(Date.parse(p.c.mergedAt)));
	if (!mine.length) return null;
	const p = mine.reduce((a, b) => (Date.parse(b.c.mergedAt) > Date.parse(a.c.mergedAt) ? b : a));
	const app = p.c.apps[0] ?? p.c.repo.split('/').pop() ?? p.c.repo;
	const tiers = (p.c.tiers?.length ? p.c.tiers : TIERS) as string[];
	const tierAt: Record<string, string | null> = {};
	const raws = source().rollouts as unknown as { metadata: { name: string; namespace: string } }[];
	let builtAt: string | null = null;
	for (const t of tiers) {
		const mine = historyAt(app, t).filter((h) => changeBySha(app, h.sha)?.ref === p.ref);
		const first = mine.length ? mine.reduce((a, b) => (Date.parse(b.at) < Date.parse(a.at) ? b : a)) : null;
		tierAt[t] = first?.at ?? null;
		const raw = raws.find((r) => r.metadata.name === app && r.metadata.namespace.endsWith(`-${t}`));
		if (first && !builtAt) {
			const rel = ((availableReleases(raw as never) ?? []) as { tag?: string; version?: string; revision?: string; created?: string }[]).find((r) => (r.revision ?? r.tag ?? r.version ?? '').startsWith(first.sha) || first.sha.startsWith((r.revision ?? '').slice(0, 7)) && !!r.revision);
			builtAt = rel?.created ?? null;
		}
	}
	return journeyOf({ key: p.c.key, app, ref: p.ref, title: p.c.title, href: p.c.changeHref ?? p.c.href, mergedAt: p.c.mergedAt, builtAt, tiers, col: p.col, state: p.state, tierAt });
}
