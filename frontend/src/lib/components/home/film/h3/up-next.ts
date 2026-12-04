/**
 * UP NEXT MODEL (exp/home-h3, lane B). "What is about to happen without me touching anything?" Four event kinds, each read from the
 * data the product already holds; nothing is invented and a kind with no data simply yields no rows.
 *   window    a RolloutSchedule's status.nextTransition (source().schedules) for a place whose gate it manages and that holds builds
 *   wave      a place whose predecessor wave is baking: it starts when that bake ends
 *   bake      a place checking its build: the bake ends at bakeStartTime + bakeTime (+ time the clock was held)
 * Time-driven only: approvals are the queue's job (Needs you), and any app that has an ask is left out (say each fact once).
 * The pure cores (`windowEvents`, `waveEvents`, `bakeEnd`, `orderUpNext`, `capUpNext`) take plain data and are unit-tested; `collectUpNext`
 * only gathers the plain data from the live source. "Now" is NOW (home-data.ts), the clock every Home age counts from.
 */
import { NOW, source } from '$lib/components/home/sketch/home-data';
import { rollouts, candidateBuilds, placeHolds, type HomeState } from '$lib/components/new/data';
import { findRolloutByPath } from '$lib/rollout-identity';
import { parseGoDuration } from '$lib/utils';
import { bakeHeldMs, bakePaused } from '$lib/bake-hold';
import { prettyNameOf } from '$lib/view-models/gate-name';
import { askUrgency, type Mark, type HomeFilm } from '../home-film';
import { windowFor, type SchedulesIn } from '../window-clock';

export type UpNextKind = 'window' | 'wave' | 'bake';
export type UpNextItem = {
	key: string; kind: UpNextKind; app: string; tier: string; href: string;
	/** the event word (13 muted) */ word: string;
	/** a window's name (title only) */ name: string | null;
	/** ms: when it happens (down) or since when it waits (up) */ at: number; dir: 'down';
	mark: Mark;
	/** window: builds held behind it, only when counted */ held: number | null;
	/** window only: the schedule (identity + transition) that opens, the fold key */ schedule?: string;
	/** folded window: how many places it opens */ places?: number;
};
export const WORD: Record<UpNextKind, string> = { window: 'Window opens', wave: 'Next wave', bake: 'Bake ends' };

export type { SchedulesIn };
export type PlaceIn = { app: string; tier: string; href: string; ns: string; gates: { name: string; passing?: boolean }[]; held: number };

/** one event per (app, tier): the soonest upcoming transition of a blocking window that manages a failing gate of that place */
export function windowEvents(schedules: SchedulesIn, places: PlaceIn[], now: number): UpNextItem[] {
	const out: UpNextItem[] = [];
	for (const p of places) {
		const w = windowFor(schedules, p, now);
		if (!w) continue;
		const s = w.schedule, at = w.at;
		out.push({ key: `window|${p.app}|${p.tier}`, kind: 'window', app: p.app, tier: p.tier, href: p.href, word: WORD.window, name: prettyNameOf(s.metadata) ?? s.metadata?.name ?? null, at, dir: 'down', mark: 'held', held: p.held > 0 ? p.held : null, schedule: `${s.metadata?.namespace ?? ''}/${s.metadata?.name ?? ''}|${at}` });
	}
	return out;
}

/**
 * ONE ROW PER CAUSE (lib/CLAUDE.md): window events of one schedule (identity + transition) fold into one row named by the window.
 * The tier tag survives only when every place shares it; "held" is the builds held behind it, summed. Other kinds pass through.
 */
export function foldWindows(items: UpNextItem[]): UpNextItem[] {
	const by = new Map<string, UpNextItem[]>();
	const rest: UpNextItem[] = [];
	for (const e of items) { if (e.kind === 'window' && e.schedule) by.set(e.schedule, [...(by.get(e.schedule) ?? []), e]); else rest.push(e); }
	const folded = [...by.entries()].map(([k, g]): UpNextItem => {
		const tiers = new Set(g.map((x) => x.tier)), held = g.reduce((n, x) => n + (x.held ?? 0), 0);
		return { key: `window|${k}`, kind: 'window', app: g[0].name ?? 'Deploy window', tier: tiers.size === 1 ? g[0].tier : '', href: '/rollouts?state=held', word: 'Opens', name: g[0].name, at: g[0].at, dir: 'down', mark: 'held', held: held > 0 ? held : null, schedule: k, places: g.length };
	});
	return [...rest, ...folded];
}

/** the instant a running bake ends, or null (no bake, no bake time, paused, or already past) */
export function bakeEnd(e: { bakeStartTime?: string; bakeHoldStartTime?: string; bakeHeldDuration?: string; bakeEndTime?: string } | undefined, bakeTime: string | undefined, now: number): number | null {
	if (!e?.bakeStartTime || !bakeTime || e.bakeEndTime) return null;
	const start = Date.parse(e.bakeStartTime), total = parseGoDuration(bakeTime);
	if (!Number.isFinite(start) || !total || total <= 0 || bakePaused(e as never)) return null;
	const end = start + total + bakeHeldMs(e as never, new Date(now));
	return end > now ? end : null;
}

export type BakeIn = { app: string; tier: string; href: string; end: number | null };
export function bakeEvents(places: BakeIn[]): UpNextItem[] {
	return places.filter((p) => p.end !== null).map((p) => ({ key: `bake|${p.href}`, kind: 'bake' as const, app: p.app, tier: p.tier, href: p.href, word: WORD.bake, name: null, at: p.end!, dir: 'down' as const, mark: 'checking' as const, held: null }));
}

export type WaveIn = { app: string; tier: string; href: string; wave: number | null; /** the place has not started this build */ waiting: boolean; /** its bake ends at (ms) when baking */ bakeEnd: number | null };
/** a waiting place of wave N starts when the bake of a wave N-1 place of the same app and tier ends (the latest such end) */
export function waveEvents(places: WaveIn[]): UpNextItem[] {
	const out: UpNextItem[] = [];
	const seen = new Set<string>();
	for (const p of places) {
		if (!p.waiting || p.wave === null || p.wave < 2) continue;
		const key = `wave|${p.app}|${p.tier}`;
		if (seen.has(key)) continue;
		const ends = places.filter((q) => q.app === p.app && q.tier === p.tier && q.wave === p.wave! - 1 && q.bakeEnd !== null).map((q) => q.bakeEnd!);
		if (!ends.length) continue;
		seen.add(key);
		out.push({ key, kind: 'wave', app: p.app, tier: p.tier, href: p.href, word: WORD.wave, name: null, at: Math.max(...ends), dir: 'down', mark: 'notreached', held: null });
	}
	return out;
}

/** an event under a minute away is happening now: it leaves the list (no churning seconds); the caller counts what is left */
export const IMMINENT_MS = 60_000;
export function upcoming(items: UpNextItem[], now: number): UpNextItem[] {
	return items.filter((e) => e.at - now >= IMMINENT_MS);
}

/** soonest first */
export function orderUpNext(items: UpNextItem[]): UpNextItem[] {
	return [...items].sort((a, b) => a.at - b.at);
}
export function capUpNext(items: UpNextItem[], cap: number): { rows: UpNextItem[]; more: number } {
	return { rows: items.slice(0, cap), more: Math.max(0, items.length - cap) };
}

/** the live gather: plain data out of the source, then the pure cores. */
/** `only: 'window'` (?next=windows, Luka 18:27 "up next: not sure what it does"): the deploy windows alone, one row per window, the lead ask's
 *  window kept (the card's question is "which window opens next and what it releases", the Spotlight only names its own ask's clock) */
export function collectUpNext(hs: HomeState, F: Pick<HomeFilm, 'needs'>, cap = 4, only: UpNextKind | null = null): { rows: UpNextItem[]; more: number } {
	const now = NOW.getTime();
	const raws = source().rollouts as unknown as { metadata: { name: string; namespace: string }; spec?: { bakeTime?: string; minBakeTime?: string }; status?: { history?: never[]; gates?: { name: string; passing?: boolean }[] } }[];
	const rows = rollouts(hs).rows;
	const rawOf = (href: string) => (findRolloutByPath(raws as never, href) ?? null) as (typeof raws)[number] | null;
	const baking = (href: string): number | null => { const r = rawOf(href); const h = r?.status?.history?.[0]; return bakeEnd(h, r?.spec?.bakeTime ?? r?.spec?.minBakeTime, now); };

	/* every place with a failing gate (a window may hold an approval's place too: one clock with the Spotlight, window-clock.ts) */
	const places: PlaceIn[] = rows.flatMap((r) => {
		const raw = rawOf(r.href);
		const gates = raw?.status?.gates ?? [];
		if (r.group !== 'held' && !gates.some((g) => g.passing !== true)) return [];
		return [{ app: r.app, tier: r.tier, href: r.href, ns: raw?.metadata.namespace ?? '', gates, held: r.group === 'held' ? candidateBuilds({ app: r.app, href: r.href }).length : 0 }];
	});
	const checking = rows.filter((r) => r.state === 'checking');
	const bakes: BakeIn[] = checking.map((r) => ({ app: r.app, tier: r.tier, href: r.href, end: baking(r.href) }));
	/* a waiting wave place is not a roster row (it rests on an older build behind a promotion gate), so it comes from the app's own places: placeHolds */
	const waves: WaveIn[] = [...new Set(checking.map((r) => r.app))].flatMap((app) => placeHolds(app, hs).map((p) => ({
		app, tier: p.tier, href: p.href, wave: p.wave?.wave ?? null, waiting: p.holdReason !== null || p.heldBuilds.length > 0, bakeEnd: p.state === 'checking' ? baking(p.href) : null
	})));

	const asked = new Set(F.needs.map((n) => n.app));
	const waveEv = waveEvents(waves);
	/* a bake whose end is exactly when the next wave starts is that wave's row (one fact once) */
	const bakeEv = bakeEvents(bakes).filter((b) => !waveEv.some((w) => w.app === b.app && w.at === b.at));
	const all = [...foldWindows(windowEvents(source().schedules, places, now)), ...waveEv, ...bakeEv].filter((e) => !asked.has(e.app) || e.kind === 'window');
	/* say each fact once: the Spotlight already states the lead ask's window with its countdown */
	const leadOpens = askUrgency(F.needs)[0]?.opensAt ?? null;
	if (only) return capUpNext(orderUpNext(all.filter((e) => e.kind === only)), cap);
	return capUpNext(orderUpNext(all.filter((e) => !(e.kind === 'window' && leadOpens !== null && e.at === leadOpens))), cap);
}
