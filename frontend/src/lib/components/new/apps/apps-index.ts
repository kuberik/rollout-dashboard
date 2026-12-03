/**
 * THE APPS INDEX ORDER (ship lane "apps-v2", 2026-11-30; owner: "too dense ... too bland": 23 equal cards, nothing leads).
 * Every app sits in ONE of three bands, decided by its ONE state word (`app-state-word.ts`, never a private table):
 *   failing  Failing / Failed / Stuck            -> wide lead cards; the most urgent one carries the page's only primary Roll back
 *   active   Waiting, Held, Paused, Deploying,   -> normal cards with one content line (the build moving, and what holds it)
 *            Checking, Rolled back
 *   rest     Deployed / Not deployed / No releases -> one quiet single-column list
 * Within `active` the order is app-state-word's own precedence (STATE_WORD's key order); ties keep the caller's order.
 */
import { STATE_WORD, type StateKey } from '$lib/view-models/app-state-word';

export type Band = 'failing' | 'active' | 'rest';

/** STATE_WORD's keys in its declared (precedence) order: failed, stuck, approval, held, paused, deploying, checking, rolledBack */
const ORDER = Object.keys(STATE_WORD) as Exclude<StateKey, 'rest'>[];
const KEY_OF = new Map<string, Exclude<StateKey, 'rest'>>(ORDER.map((k) => [STATE_WORD[k], k]));

/** the state key a card word stands for; "Failed" (a failure whose checks recovered) is still the failed key; any calm word is `rest` */
export const keyOfWord = (word: string): StateKey => (word === 'Failed' ? 'failed' : (KEY_OF.get(word) ?? 'rest'));
/** the precedence of a card word (0 = most urgent); calm words sort last */
export const rankOfWord = (word: string): number => {
	const k = keyOfWord(word);
	return k === 'rest' ? ORDER.length : ORDER.indexOf(k);
};
export const bandOf = (word: string): Band => {
	const k = keyOfWord(word);
	return k === 'failed' || k === 'stuck' ? 'failing' : k === 'rest' ? 'rest' : 'active';
};

/** split and order: failing keeps the caller's urgency order (the attention order), active by state precedence (stable), rest by name */
export function bandApps<T extends { app: string }>(items: readonly T[], wordOf: (t: T) => string): Record<Band, T[]> {
	const out: Record<Band, T[]> = { failing: [], active: [], rest: [] };
	for (const t of items) out[bandOf(wordOf(t))].push(t);
	out.failing = out.failing.map((t, i) => [t, i] as const).sort((a, b) => Number(wordOf(a[0]) === 'Failed') - Number(wordOf(b[0]) === 'Failed') || a[1] - b[1]).map(([t]) => t);
	out.active = out.active.map((t, i) => [t, i] as const).sort((a, b) => rankOfWord(wordOf(a[0])) - rankOfWord(wordOf(b[0])) || a[1] - b[1]).map(([t]) => t);
	out.rest = [...out.rest].sort((a, b) => a.app.localeCompare(b.app));
	return out;
}

/** the ONE primary Roll back on the page: the first failing app (most urgent) that carries a Roll back; every other Roll back is quiet. -1 = none. */
export const primaryRollbackIndex = (failing: readonly { action: object | null }[]): number => failing.findIndex((f) => !!f.action);

/** "Held by Business hours in production" -> "Held by Business hours" when the card's line already names the place */
export function dropWhere<P>(parts: readonly P[], where: string | null | undefined): P[] {
	if (!where || !parts.length) return [...parts];
	const last = parts[parts.length - 1];
	if (typeof last !== 'string') return [...parts];
	const tail = ' in ' + where;
	return last.endsWith(tail) ? [...parts.slice(0, -1), last.slice(0, -tail.length) as P].filter((p) => p !== '') : [...parts];
}

/**
 * r5-envs-apps (review leftover: "by payments-svc" and "by Business hours" read alike, one a dependency, one a rule). The KIND of what holds a
 * card, from `heldCauses()` (the Rollouts page's grouping; nothing here keeps its own table): a deploy window is `schedule`, a provider the app
 * waits on is `dependency`, a health check is `check`. The tile draws the kind's own GateRecord mark (`gateMark`) before the cause; the words
 * stay the one hold phrase ("by <cause>" after the card's Held). null = no mark (approval, promotion: those causes are drawn already).
 */
export type HoldKind = 'schedule' | 'dependency' | 'check';
export function holdKindIndex(causes: readonly { reason?: string; window?: unknown; rows: readonly { href: string; hrefs?: readonly string[] }[] }[]): Map<string, HoldKind> {
	const m = new Map<string, HoldKind>();
	for (const h of causes) {
		const k: HoldKind | null = h.window ? 'schedule' : h.reason === 'dependency' ? 'dependency' : h.reason === 'check' ? 'check' : null;
		if (k) for (const r of h.rows) for (const x of [r.href, ...(r.hrefs ?? [])]) m.set(x, k);
	}
	return m;
}

/**
 * APPS ROUND 6 OPTIONS (owner 2026-12-03: "apps page kinda looks good ... maybe some of the colouring could be improved or ordering").
 * Three candidate orders behind `?opt=c1|c2|c3`; the default page keeps `bandApps` above until Luka picks. Same three bands, same words
 * (app-state-word.ts); only the order inside each band changes.
 *   c1 strict urgency  failing (longest first) -> Waiting -> Held -> Paused -> Rolled back (longest first) -> Deploying -> Checking
 *                      (the place nearest users first: prod, staging, dev) -> at rest by name, never-released apps last
 *   c2 by cause / tier failing by the tier it fails in (prod first) -> the held family grouped by its cause (largest group first) -> in flight
 *                      by target tier -> at rest by how far the app reaches (in prod, staging, dev, no releases)
 *   c3 by recency      failing longest first -> held family (Waiting, Held, Paused, Rolled back) longest first -> in flight newest start first
 *                      (Deploying before Checking) -> at rest most recent deploy first, never-released apps (no deploy, no age) last
 */
export type OrderOpt = 'c1' | 'c2' | 'c3';
export const ORDER_OPTS: readonly OrderOpt[] = ['c1', 'c2', 'c3'];
export const isOrderOpt = (s: string | null | undefined): s is OrderOpt => !!s && (ORDER_OPTS as readonly string[]).includes(s);
/** what an order reads off one app: its word, since when it is in that state, its last activity, the tier its state lives in (0 = prod), the tier it reaches (0 = prod; 9 = never released), and its cause */
export type OrderFacts = { app: string; word: string; since: string | null; last: string | null; tier: number; reach: number; cause: string | null };

const older = (a: string | null, b: string | null) => (a ?? '￿').localeCompare(b ?? '￿');
const newer = (a: string | null, b: string | null) => (b ?? '').localeCompare(a ?? '');
const byName = (a: OrderFacts, b: OrderFacts) => a.app.localeCompare(b.app);
const rankIn = (order: readonly StateKey[]) => (w: string) => { const i = order.indexOf(keyOfWord(w)); return i < 0 ? order.length : i; };
/* AD r6 R6-DES-5: a rollback is already resolved (its strip is green), so it closes the held family instead of leading the section */
const C1: StateKey[] = ['approval', 'held', 'paused', 'rolledBack', 'deploying', 'checking'];
const HELD_FAMILY = new Set<StateKey>(['approval', 'held', 'paused', 'rolledBack']);
const C3: StateKey[] = ['approval', 'held', 'paused', 'rolledBack', 'deploying', 'checking'];
const live = (w: string) => Number(w === 'Failed');

export function orderBands<T>(b: Record<Band, T[]>, opt: OrderOpt, factsOf: (t: T) => OrderFacts): Record<Band, T[]> {
	const sort = (list: T[], cmp: (x: OrderFacts, y: OrderFacts) => number) => [...list].sort((p, q) => cmp(factsOf(p), factsOf(q)));
	const failing = sort(b.failing, (x, y) => live(x.word) - live(y.word) || (opt === 'c2' ? x.tier - y.tier : 0) || older(x.since, y.since) || byName(x, y));
	let active: T[];
	if (opt === 'c1') {
		const r = rankIn(C1);
		active = sort(b.active, (x, y) => r(x.word) - r(y.word) || (HELD_FAMILY.has(keyOfWord(x.word)) ? older(x.since, y.since) : x.tier - y.tier) || byName(x, y));
	} else if (opt === 'c2') {
		const fam = (f: OrderFacts) => HELD_FAMILY.has(keyOfWord(f.word));
		const size = new Map<string, number>();
		for (const t of b.active) { const f = factsOf(t); if (fam(f)) size.set(f.cause ?? f.word, (size.get(f.cause ?? f.word) ?? 0) + 1); }
		const group = (f: OrderFacts) => f.cause ?? f.word;
		active = sort(b.active, (x, y) => Number(!fam(x)) - Number(!fam(y)) ||
			(fam(x) ? (size.get(group(y))! - size.get(group(x))!) || group(x).localeCompare(group(y)) || older(x.since, y.since) : x.tier - y.tier || rankIn(['deploying', 'checking'])(x.word) - rankIn(['deploying', 'checking'])(y.word)) || byName(x, y));
	} else {
		const r = rankIn(C3);
		active = sort(b.active, (x, y) => Number(!HELD_FAMILY.has(keyOfWord(x.word))) - Number(!HELD_FAMILY.has(keyOfWord(y.word))) ||
			r(x.word) - r(y.word) || (HELD_FAMILY.has(keyOfWord(x.word)) ? older(x.since, y.since) : newer(x.since, y.since)) || byName(x, y));
	}
	const rest = opt === 'c1' ? sort(b.rest, (x, y) => Number(x.reach === 9) - Number(y.reach === 9) || byName(x, y))
		: opt === 'c2' ? sort(b.rest, (x, y) => x.reach - y.reach || byName(x, y))
		: sort(b.rest, (x, y) => Number(x.reach === 9) - Number(y.reach === 9) || newer(x.last, y.last) || byName(x, y));
	return { failing, active, rest };
}

/**
 * APPS ROUND 7 (Luka 2026-12-03: "mixing held and things in progress is weird ... held things shouldn't be the same size / style as the things
 * actually moving / failing"). Behind `?opt=f1|f2|f3` (the three failing takes share this order); the default keeps `bandApps` until Luka picks.
 * Four bands, never mixed, each with ONE order rule:
 *   failing   Failing / Stuck, then Failed (its checks recovered)       longest failing first (oldest `since`), then name
 *   moving    Deploying / Checking / Paused                           pipeline order: the place nearest users first (prod, staging, dev),
 *                                                                     then the one that started first (furthest along), then name
 *   held      Waiting / Held, then Rolled back                        grouped by cause (largest group first, then the cause's name), longest
 *                                                                     held first inside a group; Rolled back closes the band as its own group
 *   rest      as c1: by name, never-released apps last
 * Rolled back sits with Held: it is settled but not on the newest build, and it waits on a person (a fix), as a hold waits on its cause.
 */
export type FilmOpt = 'f1' | 'f2' | 'f3';
export const FILM_OPTS: readonly FilmOpt[] = ['f1', 'f2', 'f3'];
export const isFilmOpt = (s: string | null | undefined): s is FilmOpt => !!s && (FILM_OPTS as readonly string[]).includes(s);
export type FilmBand = 'failing' | 'moving' | 'held' | 'rest';
const MOVING_KEYS = new Set<StateKey>(['deploying', 'checking', 'paused']);
const HELD_KEYS = new Set<StateKey>(['approval', 'held', 'rolledBack']);
/** the band of a card word in the round-7 page */
export const filmBandOf = (word: string): FilmBand => {
	const k = keyOfWord(word);
	return k === 'failed' || k === 'stuck' ? 'failing' : MOVING_KEYS.has(k) ? 'moving' : HELD_KEYS.has(k) ? 'held' : 'rest';
};
/** the cause group a held app sorts under: its cause, else its word ("Rolled back" is its own group, always last) */
export const heldGroupOf = (f: Pick<OrderFacts, 'word' | 'cause'>): string => (keyOfWord(f.word) === 'rolledBack' ? f.word : (f.cause ?? f.word));

export function filmBands<T>(items: readonly T[], factsOf: (t: T) => OrderFacts): Record<FilmBand, T[]> {
	const sort = (list: T[], cmp: (x: OrderFacts, y: OrderFacts) => number) => [...list].sort((p, q) => cmp(factsOf(p), factsOf(q)));
	const b: Record<FilmBand, T[]> = { failing: [], moving: [], held: [], rest: [] };
	for (const t of items) b[filmBandOf(factsOf(t).word)].push(t);
	const failing = sort(b.failing, (x, y) => live(x.word) - live(y.word) || older(x.since, y.since) || byName(x, y));
	const moving = sort(b.moving, (x, y) => x.tier - y.tier || older(x.since, y.since) || byName(x, y));
	const size = new Map<string, number>();
	for (const t of b.held) { const g = heldGroupOf(factsOf(t)); size.set(g, (size.get(g) ?? 0) + 1); }
	const rb = (f: OrderFacts) => Number(keyOfWord(f.word) === 'rolledBack');
	const held = sort(b.held, (x, y) => { const gx = heldGroupOf(x), gy = heldGroupOf(y);
		return rb(x) - rb(y) || size.get(gy)! - size.get(gx)! || gx.localeCompare(gy) || older(x.since, y.since) || byName(x, y); });
	const rest = sort(b.rest, (x, y) => Number(x.reach === 9) - Number(y.reach === 9) || byName(x, y));
	return { failing, moving, held, rest };
}
