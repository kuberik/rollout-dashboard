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
import { dirPage, wordText, byName, byRecent, tierRank, type DirItem, type DirPage } from './dir-model';
import { waveMark, type WaveMark, type MarkSiteState } from '$lib/view-models/wave-mark';
import { rolloutDefs, type Entry } from '../rollouts-filter';
import { EMPTY_QUERY, matches, parseQuery, queryParams, type FacetDef, type FilterQuery } from '$lib/components/filter/filter-model';

export type ViewId = 'all' | 'needs' | 'failing' | 'mine' | 'held';
export type R6View = { id: ViewId; label: string; count: number; active: boolean };
export const CAP = 50;
export const SORTS = ['state', 'recent', 'name', 'env'] as const;
export type SortId = (typeof SORTS)[number];
/** the sort a query spells (the implicit one is state) */
export const sortOf = (f: FilterQuery): SortId => (f.clauses.find((c) => c.key === 'sort')?.values[0] as SortId | undefined) ?? 'state';
/** the query with its filters only (the sort token orders, it never filters) */
export const coreOf = (f: FilterQuery): FilterQuery => ({ ...f, clauses: f.clauses.filter((c) => c.key !== 'sort') });
/** the query with the sort set (state is the default and is spelt by no token) */
export const withSort = (f: FilterQuery, s: SortId): FilterQuery => ({ ...coreOf(f), clauses: [...coreOf(f).clauses, ...(s === 'state' ? [] : [{ key: 'sort', op: 'is' as const, values: [s] }])] });

/** the state groups of the list (Luka 14:38 "how is it sorted?"): Attention = failing + what needs you; then in flight, waiting, held, at rest */
export type GroupId = 'attention' | 'flight' | 'waiting' | 'held' | 'rest';
export const GROUPS: { id: GroupId; label: string; mark: MarkSiteState }[] = [
	{ id: 'attention', label: 'Attention', mark: 'failed' },
	{ id: 'flight', label: 'In flight', mark: 'deploying' },
	{ id: 'waiting', label: 'Waiting', mark: 'approval' },
	{ id: 'held', label: 'Held', mark: 'held' },
	{ id: 'rest', label: 'At rest', mark: 'done' }
];
export const groupOf = (i: DirItem, asks: ReadonlySet<string>): GroupId => (i.state === 'failing' || asks.has(i.href) ? 'attention' : i.state === 'progress' ? 'flight' : i.state);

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
		/* Sort is a token that ORDERS, never filters (r6Matches strips it): sort:state (default) | recent | name | env */
		{ key: 'sort', label: 'Sort', of: () => '', values: [...SORTS], single: true, word: (v: string) => v[0]!.toUpperCase() + v.slice(1) },
		{ key: 'needs', label: 'Needs', of: (i) => (ctx.asks.has(i.href) ? 'you' : ''), values: ['you'], single: true, word: (v: string) => v },
		{ key: 'by', label: 'Change by', of: (i) => (ctx.mine.has(i.href) ? 'me' : ''), values: ['me'], single: true, word: (v: string) => v }
	];
}
/** every key the URL can spell (cluster always parses, as on the current page) */
const URL_KEYS = ['state', 'env', 'ns', 'cluster', 'needs', 'by', 'sort'].map((key) => ({ key }));
export function parseR6(params: URLSearchParams): FilterQuery {
	const q = parseQuery(params, URL_KEYS.map((d) => ({ ...d, values: d.key === 'needs' ? ['you'] : d.key === 'by' ? ['me'] : d.key === 'sort' ? [...SORTS] : undefined })));
	return { ...q, clauses: q.clauses.map((c) => (c.key === 'env' ? { ...c, values: c.values.map((v) => v.toLowerCase()) } : c)) };
}
export const r6Params = (params: URLSearchParams, f: FilterQuery): URLSearchParams => queryParams(params, f, URL_KEYS);
/** what a search matches: the name, the namespace, the version (the current page's entryText) */
export const r6Text = (i: DirItem): string[] => [i.name, i.ns, i.version, i.tier, i.place];
/** B1: a free-text search is its WORDS, every one of which must hit the name, the namespace, the version, the env (tier) or the region
 *  ("checkout-api us-east-1", "checkout prod"). The shared `matches` takes the whole string as one substring, so the words go through it one by one. */
export const wordsOf = (q: string): string[] => q.toLowerCase().split(/\s+/).filter(Boolean);
export const r6Matches = (i: DirItem, f: FilterQuery, defs: FacetDef<DirItem>[]): boolean =>
	matches(i, { q: '', clauses: coreOf(f).clauses }, defs, r6Text) && wordsOf(f.q).every((w) => r6Text(i).some((x) => x.toLowerCase().includes(w)));

const clause = (key: string, v: string): FilterQuery => ({ q: '', clauses: [{ key, op: 'is', values: [v] }] });
const VIEW_Q: Record<ViewId, FilterQuery> = { all: EMPTY_QUERY, needs: clause('needs', 'you'), failing: clause('state', 'failing'), mine: clause('by', 'me'), held: clause('state', 'held') };
const LABEL: Record<ViewId, string> = { all: 'All', needs: 'Needs you', failing: 'Failing', mine: 'Mine', held: 'Held' };
const ORDER: ViewId[] = ['all', 'needs', 'failing', 'mine', 'held'];
const TIER_RANK: Record<string, number> = { dev: 0, test: 1, staging: 2, prod: 3 };
const isEmpty = (f: FilterQuery) => !f.q.trim() && !coreOf(f).clauses.some((c) => c.values.length);
const sameAs = (f0: FilterQuery, v: FilterQuery) => { const f = coreOf(f0); return !f.q.trim() && f.clauses.length === 1 && v.clauses.length === 1 && f.clauses[0]!.key === v.clauses[0]!.key && f.clauses[0]!.op === 'is' && f.clauses[0]!.values.length === 1 && f.clauses[0]!.values[0] === v.clauses[0]!.values[0]; };
/** the view a query spells (All only when the bar is empty; any other mix is no view) */
export function activeView(f: FilterQuery): ViewId | null {
	if (isEmpty(f)) return 'all';
	return (['needs', 'failing', 'mine', 'held'] as ViewId[]).find((v) => sameAs(f, VIEW_Q[v])) ?? null;
}
/** the query a saved view writes into the bar (picking a view replaces the search) */
export const viewQuery = (id: ViewId, keep?: FilterQuery): FilterQuery => (keep ? withSort(VIEW_Q[id], sortOf(keep)) : VIEW_Q[id]);

/** `order`: the whole fleet pre-sorted ONCE per sort, so a keystroke filters a sorted array (filter keeps order) instead of sorting 1,000 items
 *  (stress: 227 ms on the first key -> a filter); `group`: each item's state group, once */
export type R6Base = { D: DirPage; all: DirItem[]; defs: FacetDef<DirItem>[]; counts: Record<ViewId, number>; asks: Set<string>; order: Record<SortId, DirItem[]>; group: Map<DirItem, GroupId> };
export type R6Page = R6Base & { views: R6View[]; rows: DirItem[]; more: number; matched: number; sort: SortId; grouped: boolean; groupCounts: Record<GroupId, number> };

/** the fleet half (state only, NOT the query): derived once per data change, so a keystroke never rebuilds or re-sorts 1,000 items */
export function r6Base(hs: HomeState, nowMs: number): R6Base {
	const D = dirPage(hs, nowMs, EMPTY_QUERY, 'state');
	const all = D.all;
	const asks = askHrefs(hs);
	const defs = r6Defs(all, { asks, mine: mineHrefs(hs) });
	const counts = Object.fromEntries((Object.keys(VIEW_Q) as ViewId[]).map((v) => [v, v === 'all' ? all.length : all.filter((i) => r6Matches(i, VIEW_Q[v], defs)).length])) as Record<ViewId, number>;
	const group = new Map<DirItem, GroupId>(all.map((i) => [i, groupOf(i, asks)]));
	const gRank = new Map(GROUPS.map((g, i) => [g.id, i]));
	/* sort:state = the state groups, newest first inside a group, ties by name; recent = newest first; name; env = tier order dev -> prod, then name */
	const byState = (a: DirItem, b: DirItem) => gRank.get(group.get(a)!)! - gRank.get(group.get(b)!)! || byRecent(a, b);
	const byEnv = (a: DirItem, b: DirItem) => tierRank(a.tier) - tierRank(b.tier) || byName(a, b);
	const order = { state: [...all].sort(byState), recent: [...all].sort(byRecent), name: [...all].sort(byName), env: [...all].sort(byEnv) } as Record<SortId, DirItem[]>;
	return { D, all, defs, counts, asks, order, group };
}
/** the query half: what the bar keeps, in the chosen sort's pre-built order, the first `limit` shown ("Show 50 more" raises it by CAP) */
export function r6Filter(B: R6Base, f: FilterQuery, limit = CAP, sel: string | null = null): R6Page {
	/* ORDER (Luka 14:38; AD r5 B1; coordinator ruling): a search NEVER changes the order. sort:state (default) = the state groups (Attention, In
	   flight, Waiting, Held, At rest), inside a group the most recent activity first, ties by name; sort:name ranks an exact / prefix match first;
	   sort:recent / env = one flat list, no groups. */
	const sort = sortOf(f);
	const base = B.order[sort] ?? B.order.state;
	let kept = isEmpty(f) ? base : base.filter((i) => r6Matches(i, f, B.defs));
	const q = wordsOf(f.q)[0] ?? '';
	if (sort === 'name' && q) {
		const rank = (n: string) => (n === q ? 0 : n.startsWith(q) ? 1 : 2);
		kept = kept.map((i, at) => ({ i, at, r: rank(i.name.toLowerCase()) })).sort((a, b) => a.r - b.r || a.at - b.at).map((x) => x.i);
	}
	const groupCounts = Object.fromEntries(GROUPS.map((g) => [g.id, 0])) as Record<GroupId, number>;
	for (const i of kept) groupCounts[B.group.get(i) ?? groupOf(i, B.asks)]++;
	/* M5: a selection (?sel=) beyond the cap raises the limit to include it, so a shared link never lands on a different rollout */
	const at = sel ? kept.findIndex((k) => k.key === sel) : -1;
	const lim = at >= limit ? at + 1 : limit;
	const rows = kept.length <= lim + 2 ? kept : kept.slice(0, lim);
	const id = activeView(f);
	// a view with nothing in it is not offered, except All: a tab that always shows an empty list is noise
	const views = ORDER.map((v) => ({ id: v, label: LABEL[v], count: B.counts[v], active: v === id })).filter((v) => v.id === 'all' || v.count > 0 || v.active);
	return { ...B, views, rows, more: kept.length - rows.length, matched: kept.length, sort, grouped: sort === 'state', groupCounts };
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
	const w = wordText(i.word).split(' · ')[0]!;
	return /^Waiting\b/.test(w) ? 'Waiting' : w; /* "Waiting for approval" is the word Waiting, the approval its reason */
}
/** B (state): the reason follows the word ONLY for failing or waiting rows */
export function reasonOf(i: DirItem): string {
	if (i.state === 'failing') return i.detail;
	if (i.state !== 'waiting') return '';
	const w = wordText(i.word).split(' · ')[0]!;
	return i.detail || (/^Waiting\s+(.+)/.exec(w)?.[1] ?? '');
}
/** the preview's cause line: the rule without the word Held ("Business hours"), never a second state word */
export const causeOf = (i: DirItem): string => reasonOf(i).replace(/^Held (by|until|for)\s+/i, '');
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
