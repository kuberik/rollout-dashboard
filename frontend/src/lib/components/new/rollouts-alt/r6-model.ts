/**
 * r6 "Search + preview" view-model (rollouts-improve alt, 2026-12-04; v2 after Luka 13:21 "we're not using the search bar that we've built
 * before - one that has query"). Pure composition over dir-model (one DirItem per rollout) and the shared QueryBar's filter model:
 *   defs     the current page's properties (state, env, ns, cluster: rollouts-filter rolloutDefs, the same words and slugs) + two of r6's own,
 *            so EVERY saved view is a real token in the bar:
 *              needs:you   Home's asks (home-page asksOf: the viewer's failures + approvals), so the count is Home's Needs you, never a rival
 *              by:me       rollouts a change of the viewer's rides (classifyChanges.mineP, the set Home and Changes call "yours")
 *   views    `All / Needs you / Mine / Prod / Held`: each a preset QUERY (picking one writes its token into the bar; typing that token lights it)
 *            with a count over the WHOLE fleet (counts never move with the search)
 *   rows     the items the query keeps, in state order, the first CAP shown, `more` the rest
 *   sel      the selected key (URL ?sel=), falling back to the first row when it is absent or filtered away
 */
import { classifyChanges } from '../changes-page';
import { asksOf } from '../home-page';
import { rollouts, type HomeState } from '../data';
import { trackOf, type Track } from '$lib/components/home/film/home-film';
import { TIERS } from '$lib/view-models/sites-waves';
import { dirPage, wordText, type DirItem, type DirPage } from './dir-model';
import { waveMark, type WaveMark, type MarkSiteState } from '$lib/view-models/wave-mark';
import { rolloutDefs, type Entry } from '../rollouts-filter';
import { EMPTY_QUERY, matches, parseQuery, queryParams, type FacetDef, type FilterQuery } from '$lib/components/filter/filter-model';

export type ViewId = 'all' | 'needs' | 'failing' | 'mine' | 'held';
export type R6View = { id: ViewId; label: string; count: number; active: boolean };
export const CAP = 50;

/** the rollouts behind Home's Needs you (asksOf, the ONE list of asks), by href */
export const askHrefs = (hs: HomeState): Set<string> => new Set(asksOf(hs).map((a) => a.row.href));
/** the rollouts (hrefs) a change of the viewer's rides */
export const mineHrefs = (hs: HomeState): Set<string> => new Set(classifyChanges(hs).mineP.map((p) => p.ride.href));

export type R6Ctx = { asks: Set<string>; mine: Set<string> };
/** the bar's properties: the current page's own (a DirItem carries state, tier, ns and cluster under the same names as Entry) + needs:you, by:me */
export function r6Defs(all: readonly DirItem[], ctx: R6Ctx): FacetDef<DirItem>[] {
	const base = rolloutDefs(all as unknown as Entry[]) as unknown as FacetDef<DirItem>[];
	/* the cluster facet is always offered (the Fleet lane filters by it, and a ?cluster= link must show as a token even on a one-cluster fleet) */
	const cluster: FacetDef<DirItem>[] = base.some((d) => d.key === 'cluster') ? [] : [{ key: 'cluster', label: 'Cluster', of: (i: DirItem) => i.cluster } as FacetDef<DirItem>];
	return [
		...base,
		...cluster,
		{ key: 'needs', label: 'Needs', of: (i) => (ctx.asks.has(i.href) ? 'you' : ''), values: ['you'], single: true, word: (v: string) => v },
		{ key: 'by', label: 'Change by', of: (i) => (ctx.mine.has(i.href) ? 'me' : ''), values: ['me'], single: true, word: (v: string) => v }
	];
}
/** every key the URL can spell (cluster always parses, as on the current page) */
const URL_KEYS = ['state', 'env', 'ns', 'cluster', 'needs', 'by'].map((key) => ({ key }));
export function parseR6(params: URLSearchParams): FilterQuery {
	const q = parseQuery(params, URL_KEYS.map((d) => ({ ...d, values: d.key === 'needs' ? ['you'] : d.key === 'by' ? ['me'] : undefined })));
	return { ...q, clauses: q.clauses.map((c) => (c.key === 'env' ? { ...c, values: c.values.map((v) => v.toLowerCase()) } : c)) };
}
export const r6Params = (params: URLSearchParams, f: FilterQuery): URLSearchParams => queryParams(params, f, URL_KEYS);
/** what a search matches: the name, the namespace, the version (the current page's entryText) */
export const r6Text = (i: DirItem): string[] => [i.name, i.ns, i.version, i.tier, i.place];
/** B1: a free-text search is its WORDS, every one of which must hit the name, the namespace, the version, the env (tier) or the region
 *  ("checkout-api us-east-1", "checkout prod"). The shared `matches` takes the whole string as one substring, so the words go through it one by one. */
export const wordsOf = (q: string): string[] => q.toLowerCase().split(/\s+/).filter(Boolean);
export const r6Matches = (i: DirItem, f: FilterQuery, defs: FacetDef<DirItem>[]): boolean =>
	matches(i, { q: '', clauses: f.clauses }, defs, r6Text) && wordsOf(f.q).every((w) => r6Text(i).some((x) => x.toLowerCase().includes(w)));

const clause = (key: string, v: string): FilterQuery => ({ q: '', clauses: [{ key, op: 'is', values: [v] }] });
const VIEW_Q: Record<ViewId, FilterQuery> = { all: EMPTY_QUERY, needs: clause('needs', 'you'), failing: clause('state', 'failing'), mine: clause('by', 'me'), held: clause('state', 'held') };
const LABEL: Record<ViewId, string> = { all: 'All', needs: 'Needs you', failing: 'Failing', mine: 'Mine', held: 'Held' };
const ORDER: ViewId[] = ['all', 'needs', 'failing', 'mine', 'held'];
const TIER_RANK: Record<string, number> = { dev: 0, test: 1, staging: 2, prod: 3 };
const isEmpty = (f: FilterQuery) => !f.q.trim() && !f.clauses.some((c) => c.values.length);
const sameAs = (f: FilterQuery, v: FilterQuery) => !f.q.trim() && f.clauses.length === 1 && v.clauses.length === 1 && f.clauses[0]!.key === v.clauses[0]!.key && f.clauses[0]!.op === 'is' && f.clauses[0]!.values.length === 1 && f.clauses[0]!.values[0] === v.clauses[0]!.values[0];
/** the view a query spells (All only when the bar is empty; any other mix is no view) */
export function activeView(f: FilterQuery): ViewId | null {
	if (isEmpty(f)) return 'all';
	return (['needs', 'failing', 'mine', 'held'] as ViewId[]).find((v) => sameAs(f, VIEW_Q[v])) ?? null;
}
/** the query a saved view writes into the bar (picking a view replaces the search) */
export const viewQuery = (id: ViewId): FilterQuery => VIEW_Q[id];

export type R6Base = { D: DirPage; all: DirItem[]; defs: FacetDef<DirItem>[]; counts: Record<ViewId, number>; asks: Set<string> };
export type R6Page = R6Base & { views: R6View[]; rows: DirItem[]; more: number; matched: number };

/** the fleet half (state only, NOT the query): derived once per state, so a keystroke never rebuilds 1,000 items (stress: 0.9 s -> a filter) */
export function r6Base(hs: HomeState, nowMs: number): R6Base {
	const D = dirPage(hs, nowMs, EMPTY_QUERY, 'state');
	const all = D.all;
	const asks = askHrefs(hs);
	const defs = r6Defs(all, { asks, mine: mineHrefs(hs) });
	const counts = Object.fromEntries((Object.keys(VIEW_Q) as ViewId[]).map((v) => [v, v === 'all' ? all.length : all.filter((i) => r6Matches(i, VIEW_Q[v], defs)).length])) as Record<ViewId, number>;
	return { D, all, defs, counts, asks };
}
/** the query half: what the bar keeps, the first `limit` shown ("Show 50 more" raises it by CAP) */
export function r6Filter(B: R6Base, f: FilterQuery, limit = CAP, sel: string | null = null): R6Page {
	let kept = isEmpty(f) ? B.all : B.all.filter((i) => r6Matches(i, f, B.defs));
	/* a search finds an APP: its exact name first, then names that start with it, each app's rollouts together in pipeline order (dev -> prod),
	   the worst state first inside an app only through the tie-break; without a search the list stays in state order */
	const q = wordsOf(f.q)[0] ?? '';
	if (q) {
		const rank = (n: string) => (n === q ? 0 : n.startsWith(q) ? 1 : 2);
		kept = [...kept].sort((a, b) => rank(a.name.toLowerCase()) - rank(b.name.toLowerCase()) || a.name.localeCompare(b.name) || (TIER_RANK[a.tier] ?? 9) - (TIER_RANK[b.tier] ?? 9) || a.place.localeCompare(b.place));
	}
	/* M5: a selection (?sel=) beyond the cap raises the limit to include it, so a shared link never lands on a different rollout */
	const at = sel ? kept.findIndex((k) => k.key === sel) : -1;
	const lim = at >= limit ? at + 1 : limit;
	const rows = kept.length <= lim + 2 ? kept : kept.slice(0, lim);
	const id = activeView(f);
	// a view with nothing in it is not offered, except All: a tab that always shows an empty list is noise
	const views = ORDER.map((v) => ({ id: v, label: LABEL[v], count: B.counts[v], active: v === id })).filter((v) => v.id === 'all' || v.count > 0 || v.active);
	return { ...B, views, rows, more: kept.length - rows.length, matched: kept.length };
}
export const r6Page = (hs: HomeState, nowMs: number, f: FilterQuery, limit = CAP, sel: string | null = null): R6Page => r6Filter(r6Base(hs, nowMs), f, limit, sel);

/** the selected key: the URL's when it is in the list, else the top row that needs the viewer (Home's asks), else the first row */
export const selectedKey = (rows: readonly DirItem[], sel: string | null, asks?: ReadonlySet<string>): string | null =>
	sel && rows.some((r) => r.key === sel) ? sel : ((asks && rows.find((r) => asks.has(r.href))?.key) ?? rows[0]?.key ?? null);
/** ↑/↓ from the selection, clamped (no wrap: the ends are the ends) */
export function moveSel(rows: readonly DirItem[], cur: string | null, dir: 1 | -1): string | null {
	if (!rows.length) return null;
	const i = rows.findIndex((r) => r.key === cur);
	return rows[Math.min(rows.length - 1, Math.max(0, i < 0 ? 0 : i + dir))]!.key;
}

/** the app's film env strip: the app's own tiers (every rollout of the app). A rollout that is failing / moving / at rest has its tier raised in its state;
 *  one WAITING or HELD has not reached its tier: the film's gate sits on the hairline before it (trackOf's own drawing, as Home's asks) */
export function previewTrack(hs: HomeState, it: DirItem): Track {
	const own: string[] = [...new Set<string>(rollouts(hs).rows.filter((r) => r.app === it.name).map((r) => r.tier as string))].filter((t) => (TIERS as readonly string[]).includes(t));
	const tiers = (own.includes(it.tier) ? own : [...own, it.tier]).sort((a, b) => (TIERS as readonly string[]).indexOf(a) - (TIERS as readonly string[]).indexOf(b));
	if (it.state === 'waiting' || it.state === 'held') {
		const before = tiers[tiers.indexOf(it.tier) - 1];
		return trackOf(tiers, before ?? 'merged', it.mark);
	}
	return trackOf(tiers, it.tier, it.state === 'rest' ? 'healthy' : it.mark);
}


/** B (state): ONE word per row. The words are dir-model's own; a hold says "Held" (its cause lives in the preview statement). */
export function stateWord(i: DirItem): string {
	if (i.state === 'held') return 'Held';
	return wordText(i.word).split(' · ')[0]!;
}
/** B (state): the reason follows the word ONLY for failing or waiting rows */
export const reasonOf = (i: DirItem): string => (i.state === 'failing' || i.state === 'waiting' ? i.detail : '');
/** the row's own place as ONE wave mark (the dot at the start of column B) */
export function markOf(i: DirItem): WaveMark {
	const m = i.mark;
	const state: MarkSiteState = m === 'approval' && i.src.kind === 'active' && (i.src.row.row as { needsYou?: boolean }).needsYou ? 'approval-yours' : m === 'rolledback' ? 'rolledBack' : m;
	return waveMark([{ state, recovered: i.recovered }]);
}

/** C (where): the app's places in the row's tier as one mark per wave (a tier without waves: one dot), and "k of N" when the tier has more than one place.
 *  k = places the newest build has reached (not behind, not unaffected). Pure over the app's lane, so it is testable without the DOM. */
const NODE_SITE: Record<string, MarkSiteState> = { failed: 'failed', stuck: 'stuck', deploying: 'deploying', checking: 'checking', paused: 'paused', held: 'held', behind: 'notreached', newest: 'done', none: 'notaffected' };
export type Where = { marks: WaveMark[]; k: number; n: number };
export function placesOf(lane: { byTier: Partial<Record<string, { state: string; card: { wave?: number | null } }[]>> } | null, tier: string): Where | null {
	const ns = lane?.byTier[tier] ?? [];
	if (ns.length < 2) return null; /* one place: B's dot already says it, the cell stays empty so D keeps its x */
	const waves = new Map<number, MarkSiteState[]>();
	for (const n of [...ns].sort((a, b) => (a.card.wave ?? 1) - (b.card.wave ?? 1))) {
		const w = n.card.wave ?? 1;
		(waves.get(w) ?? waves.set(w, []).get(w)!).push(NODE_SITE[n.state] ?? 'done');
	}
	const marks = [...waves.entries()].map(([w, ss]) => waveMark(ss.map((state) => ({ state })), waves.size > 1 ? `Wave ${w}` : tier));
	return { marks, k: ns.filter((n) => n.state !== 'behind' && n.state !== 'none').length, n: ns.length };
}
