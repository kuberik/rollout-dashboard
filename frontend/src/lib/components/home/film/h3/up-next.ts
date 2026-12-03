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
import type { Mark, HomeFilm } from '../home-film';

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

type Sched = { metadata?: { name?: string; namespace?: string; annotations?: Record<string, string> }; spec?: { action?: 'Allow' | 'Deny' }; status?: { active?: boolean; nextTransition?: string; managedGates?: string[] } };
export type SchedulesIn = ReadonlyMap<string, { rolloutSchedules?: { items?: Sched[] } | null; clusterRolloutSchedules?: { items?: Sched[] } | null }> | null | undefined;
export type PlaceIn = { app: string; tier: string; href: string; ns: string; gates: { name: string; passing?: boolean }[]; held: number };

const allSchedules = (s: SchedulesIn): Sched[] => [...(s?.values() ?? [])].flatMap((n) => [...(n.rolloutSchedules?.items ?? []), ...(n.clusterRolloutSchedules?.items ?? [])]);
/** a schedule refusing builds right now: an Allow window that is closed, or a Deny window that is active */
const blocking = (s: Sched): boolean => (s.spec?.action === 'Allow' && s.status?.active !== true) || (s.spec?.action === 'Deny' && s.status?.active === true);

/** one event per (app, tier): the soonest upcoming transition of a blocking window that manages a failing gate of that place */
export function windowEvents(schedules: SchedulesIn, places: PlaceIn[], now: number): UpNextItem[] {
	const out = new Map<string, UpNextItem>();
	for (const s of allSchedules(schedules)) {
		const at = s.status?.nextTransition ? Date.parse(s.status.nextTransition) : NaN;
		if (!blocking(s) || !Number.isFinite(at) || at <= now) continue;
		const managed = new Set(s.status?.managedGates ?? []);
		for (const p of places) {
			/* a RolloutSchedule lists gate names and only counts in its own namespace; a ClusterRolloutSchedule lists plain names or `namespace/name` */
			const hit = p.gates.some((g) => g.passing !== true && (managed.has(`${p.ns}/${g.name}`) || (managed.has(g.name) && (!s.metadata?.namespace || s.metadata.namespace === p.ns))));
			if (!hit) continue;
			const key = `window|${p.app}|${p.tier}`, prev = out.get(key);
			if (prev && prev.at <= at) continue;
			out.set(key, { key, kind: 'window', app: p.app, tier: p.tier, href: p.href, word: WORD.window, name: prettyNameOf(s.metadata) ?? s.metadata?.name ?? null, at, dir: 'down', mark: 'held', held: p.held > 0 ? p.held : null, schedule: `${s.metadata?.namespace ?? ''}/${s.metadata?.name ?? ''}|${at}` });
		}
	}
	return [...out.values()];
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

/** soonest first */
export function orderUpNext(items: UpNextItem[]): UpNextItem[] {
	return [...items].sort((a, b) => a.at - b.at);
}
export function capUpNext(items: UpNextItem[], cap: number): { rows: UpNextItem[]; more: number } {
	return { rows: items.slice(0, cap), more: Math.max(0, items.length - cap) };
}

/** the live gather: plain data out of the source, then the pure cores. */
export function collectUpNext(hs: HomeState, F: Pick<HomeFilm, 'needs'>, cap = 4): { rows: UpNextItem[]; more: number } {
	const now = NOW.getTime();
	const raws = source().rollouts as unknown as { metadata: { name: string; namespace: string }; spec?: { bakeTime?: string; minBakeTime?: string }; status?: { history?: never[]; gates?: { name: string; passing?: boolean }[] } }[];
	const rows = rollouts(hs).rows;
	const rawOf = (href: string) => (findRolloutByPath(raws as never, href) ?? null) as (typeof raws)[number] | null;
	const baking = (href: string): number | null => { const r = rawOf(href); const h = r?.status?.history?.[0]; return bakeEnd(h, r?.spec?.bakeTime ?? r?.spec?.minBakeTime, now); };

	const places: PlaceIn[] = rows.filter((r) => r.group === 'held').map((r) => {
		const raw = rawOf(r.href);
		return { app: r.app, tier: r.tier, href: r.href, ns: raw?.metadata.namespace ?? '', gates: raw?.status?.gates ?? [], held: candidateBuilds({ app: r.app, href: r.href }).length };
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
	const all = [...foldWindows(windowEvents(source().schedules, places, now).filter((e) => !asked.has(e.app))), ...waveEv, ...bakeEv].filter((e) => !asked.has(e.app) || e.kind === 'window');
	return capUpNext(orderUpNext(all), cap);
}
