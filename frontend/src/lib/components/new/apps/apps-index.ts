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
