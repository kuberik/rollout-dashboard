/**
 * THE APPS INDEX (/apps, round 7's f3, picked by Luka 2026-12-03). The state words come from `app-state-word.ts`, never a private table;
 * `filmBands` holds the page's ONE order (below). The round 5/6 bands (`bandApps`, `?opt=c1|c2|c3` `orderBands`) were deleted with the
 * options in round 8.
 */
import { STATE_WORD, type StateKey } from '$lib/view-models/app-state-word';

/** STATE_WORD's keys in its declared (precedence) order: failed, stuck, approval, held, paused, deploying, checking, rolledBack */
const ORDER = Object.keys(STATE_WORD) as Exclude<StateKey, 'rest'>[];
const KEY_OF = new Map<string, Exclude<StateKey, 'rest'>>(ORDER.map((k) => [STATE_WORD[k], k]));

/** the state key a card word stands for; "Failed" (a failure whose checks recovered) is still the failed key; any calm word is `rest` */
export const keyOfWord = (word: string): StateKey => (word === 'Failed' ? 'failed' : (KEY_OF.get(word) ?? 'rest'));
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

/** what the order reads off one app: its word, since when it is in that state, its last activity, the tier its state lives in (0 = prod), the tier it reaches (0 = prod; 9 = never released), and its cause */
export type OrderFacts = { app: string; word: string; since: string | null; last: string | null; tier: number; reach: number; cause: string | null };

const older = (a: string | null, b: string | null) => (a ?? '￿').localeCompare(b ?? '￿');
const byName = (a: OrderFacts, b: OrderFacts) => a.app.localeCompare(b.app);
const live = (w: string) => Number(w === 'Failed');

/**
 * APPS ROUND 7 (Luka 2026-12-03: "mixing held and things in progress is weird ... held things shouldn't be the same size / style as the things
 * actually moving / failing"). The /apps order (f3, the default since round 8; ?opt=f3b draws the same order).
 * Four bands, never mixed, each with ONE order rule:
 *   failing   Failing / Stuck, then Failed (its checks recovered)       longest failing first (oldest `since`), then name
 *   moving    Deploying / Checking / Paused                           pipeline order: the place nearest users first (prod, staging, dev),
 *                                                                     then the one that started first (furthest along), then name
 *   held      Waiting / Held, then Rolled back                        grouped by cause (largest group first, then the cause's name), longest
 *                                                                     held first inside a group; Rolled back closes the band as its own group
 *   rest      by name, never-released apps last
 * Rolled back sits with Held: it is settled but not on the newest build, and it waits on a person (a fix), as a hold waits on its cause.
 */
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

/**
 * ROUND 8 (?opt=f3b). The held band as cause groups, said once: consecutive held apps that share `heldGroupOf` become one group, in the
 * band's own order (filmBands already sorts by group, largest first, Rolled back last), so grouping never reorders anything.
 */
export function heldGroups<T>(held: readonly T[], groupOf: (t: T) => string): { key: string; items: T[] }[] {
	const out: { key: string; items: T[] }[] = [];
	for (const t of held) {
		const k = groupOf(t);
		const g = out.find((x) => x.key === k);
		if (g) g.items.push(t);
		else out.push({ key: k, items: [t] });
	}
	return out;
}

/** round 8: where an app is going, env first ("prod"), then the site when the env names several ("us-east-1"); a site that only repeats the env is dropped */
export function targetWords(place: { tier?: string | null; env?: string | null; label?: string | null } | null | undefined, fallback: string | null = null): { env: string | null; site: string | null } {
	if (!place) return { env: fallback, site: null };
	const env = place.tier || (place.env === 'production' ? 'prod' : place.env) || fallback;
	const l = place.label;
	const site = l && l !== env && l !== place.env && l !== 'production' ? l : null;
	return { env: env ?? null, site };
}
