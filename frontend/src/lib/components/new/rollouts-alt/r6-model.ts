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
import { dirPage, wordText, byName, byRecent, byTier, tierRank, type DirItem, type DirPage } from './dir-model';
import { waveMark, type WaveMark, type MarkSiteState } from '$lib/view-models/wave-mark';
import { rolloutDefs, type Entry } from '../rollouts-filter';
import { EMPTY_QUERY, valuesOfFacet, matches, parseQuery, queryParams, clauseOf, setValues, removeClause, type FacetDef, type FilterQuery } from '$lib/components/filter/filter-model';
import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import type { StateKey } from '../rollouts-filter';
import { tokenKeyOf, labelMenu, labelUniverse, labelFacetDefs, valuesFromLabels, parseLabelClauses, withLabelParams, withoutLabelClauses, groupByLabel, groupRollup, type RollupPart, type Labels, type LabelKey, type ValuesOf } from '$lib/labels/labels';
import { rolloutPath, sourceClusterName } from '$lib/source-dashboard';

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
	/* R5-DES-5 / R5-UX-5: one word for the state that asks for a person, everywhere (group, row, chip, filter value): "Needs you" */
	{ id: 'attention', label: 'Needs you', mark: 'failed' },
	{ id: 'flight', label: 'In flight', mark: 'deploying' },
	{ id: 'waiting', label: 'Waiting', mark: 'approval' },
	{ id: 'held', label: 'Held', mark: 'held' },
	{ id: 'rest', label: 'At rest', mark: 'done' }
];
/* every approval files under Needs you (the filter's state:waiting is "Needs you", so the group holds exactly what that filter keeps); Waiting stays an id, never drawn */
export const groupOf = (i: DirItem, asks: ReadonlySet<string>): GroupId => (i.state === 'failing' || i.state === 'waiting' || asks.has(i.href) ? 'attention' : i.state === 'progress' ? 'flight' : i.state);

/** the rollouts behind Home's Needs you (asksOf, the ONE list of asks), by href */
export const askHrefs = (hs: HomeState): Set<string> => new Set(asksOf(hs).map((a) => a.row.href));
/** the rollouts (hrefs) a change of the viewer's rides */
export const mineHrefs = (hs: HomeState): Set<string> => new Set(classifyChanges(hs).mineP.map((p) => p.ride.href));

/** the properties the page owns (a label key equal to one is spelt `label.<key>` in a token and the URL) */
export const OWN_KEYS: ReadonlySet<string> = new Set(['state', 'env', 'ns', 'cluster', 'sort', 'needs', 'by']);
/** every rollout's labels by its path (the row's `href`), read from the live source */
export function labelsByHref(): Map<string, Labels> {
	const m = new Map<string, Labels>();
	for (const r of liveSource()?.rollouts ?? []) {
		const ns = r.metadata?.namespace ?? '', name = r.metadata?.name ?? '';
		if (ns && name && r.metadata?.labels) m.set(rolloutPath(sourceClusterName(r) || 'local', ns, name), r.metadata.labels as Labels);
	}
	return m;
}
export type R6Ctx = { asks: Set<string>; mine: Set<string>; labels?: ReadonlyMap<string, Labels>; universe?: readonly LabelKey[] };
/** a row's values of one label key (one rollout: one value or none) */
export const labelValuesOf = (labels: ReadonlyMap<string, Labels>): ValuesOf<DirItem> => valuesFromLabels((i: DirItem) => labels.get(i.href));
/** the bar's properties: the current page's own (a DirItem carries state, tier, ns and cluster under the same names as Entry) + needs:you, by:me */
export function r6Defs(all: readonly DirItem[], ctx: R6Ctx): FacetDef<DirItem>[] {
	const base = (rolloutDefs(all as unknown as Entry[]) as unknown as FacetDef<DirItem>[]).map((d) => (d.key === 'state' ? STATE_DEF(d) : d));
	/* the cluster facet is always offered (the Fleet lane filters by it, and a ?cluster= link must show as a token even on a one-cluster fleet) */
	const cluster: FacetDef<DirItem>[] = base.some((d) => d.key === 'cluster') ? [] : [{ key: 'cluster', label: 'Cluster', of: (i: DirItem) => i.cluster } as FacetDef<DirItem>];
	return [
		...base,
		...cluster,
		/* Sort is a token that ORDERS, never filters (r6Matches strips it): sort:state (default) | recent | name | env */
		{ key: 'sort', label: 'Sort', of: () => '', values: [...SORTS], single: true, word: (v: string) => v[0]!.toUpperCase() + v.slice(1) },
		{ key: 'needs', label: 'Needs', of: (i) => (ctx.asks.has(i.href) ? 'you' : ''), values: ['you'], single: true, word: (v: string) => v },
		{ key: 'by', label: 'Change by', of: (i) => (ctx.mine.has(i.href) ? 'me' : ''), values: ['me'], single: true, word: (v: string) => v },
		/* every visible label key of the fleet: `team:payments` in the bar, `?label.team=payments` in the URL */
		...(ctx.labels && ctx.universe ? labelFacetDefs<DirItem>(ctx.universe.map((k) => k.key), labelValuesOf(ctx.labels), OWN_KEYS) : [])
	];
}
/** R5-DES-5 / R5-UX-5: the state that asks for an approval is spelt "Needs you" (slug needs-you); "waiting", "attention", "needs" stay accepted */
export const STATE_ALIAS: Record<string, string> = { attention: 'waiting', 'needs-you': 'waiting', needs: 'waiting', needsyou: 'waiting', waiting: 'waiting' };
const canonState = (v: string): string => STATE_ALIAS[v.toLowerCase()] ?? v;
const STATE_DEF = (d: FacetDef<DirItem>): FacetDef<DirItem> => ({
	...d,
	word: (v: string) => (canonState(v) === 'waiting' ? 'Needs you' : (d.word?.(v) ?? v)),
	slug: (v: string) => (canonState(v) === 'waiting' ? 'needs-you' : (d.slug?.(v) ?? v)),
	aliases: { ...(d.aliases ?? {}), ...STATE_ALIAS }
});
/** a query whose state values are spelt by an alias, in the canonical values (state:attention = state:waiting) */
export const canonQuery = (f: FilterQuery): FilterQuery =>
	f.clauses.some((c) => c.key === 'state' && c.values.some((v) => canonState(v) !== v))
		? { ...f, clauses: f.clauses.map((c) => (c.key === 'state' ? { ...c, values: [...new Set(c.values.map(canonState))] } : c)) }
		: f;
/** every key the URL can spell (cluster always parses, as on the current page) */
const URL_KEYS = ['state', 'env', 'ns', 'cluster', 'needs', 'by', 'sort'].map((key) => ({ key }));
export function parseR6(params: URLSearchParams): FilterQuery {
	const labelClauses = parseLabelClauses(params, OWN_KEYS);
	const q0 = parseQuery(params, URL_KEYS.map((d) => ({ ...d, values: d.key === 'needs' ? ['you'] : d.key === 'by' ? ['me'] : d.key === 'sort' ? [...SORTS] : undefined })));
	const q = { ...q0, clauses: [...q0.clauses, ...labelClauses] };
	return canonQuery({ ...q, clauses: q.clauses.map((c) => (c.key === 'env' ? { ...c, values: c.values.map((v) => v.toLowerCase()) } : c)) });
}
export const r6Params = (params: URLSearchParams, f: FilterQuery): URLSearchParams => withLabelParams(queryParams(params, withoutLabelClauses(f, OWN_KEYS), URL_KEYS), f, OWN_KEYS);
/** R4-UX-03 (2026-12-07): a search matches the words a row PRINTS, not only its name: the name, namespace, version, env, region, the state word
 *  and its reason (a gate's name, "Business hours"), the change title, and the state group's own words ("held", "in flight", "failing") */
const STATE_TEXT: Record<StateKey, string> = { failing: 'failing failed attention', waiting: 'needs you waiting approval attention', held: 'held', progress: 'in flight moving', rest: 'at rest' };
/** a held place that also waits for an approval: it files under Needs you, and (R5-DES-6 / R5-UX-6, one Held count on the screen) Held does NOT
 *  count it: the Held chip, the state:held filter, the Held group and the menu all say the same number. Its hold still prints as its reason. */
export const isHeldAsk = (i: DirItem): boolean => i.state === 'waiting' && i.src.kind === 'active' && i.src.row.mark === 'held';
const statesOf = (i: DirItem): string[] => [i.state];
const textMemo = new WeakMap<DirItem, string[]>();
export const r6Text = (i: DirItem): string[] => {
	let t = textMemo.get(i);
	if (!t) textMemo.set(i, (t = [i.name, i.ns, i.version, i.tier, i.place, wordText(i.word), i.detail, STATE_TEXT[i.state] ?? '', i.change?.title ?? ''].filter(Boolean)));
	return t;
};
/** B1: a free-text search is its WORDS, every one of which must hit one of the row's printed words ("checkout-api us-east-1", "held prod").
 *  The shared `matches` takes the whole string as one substring, so the words go through it one by one. */
export const wordsOf = (q: string): string[] => q.toLowerCase().split(/\s+/).filter(Boolean);
export function r6Matches(i: DirItem, f: FilterQuery, defs: FacetDef<DirItem>[]): boolean {
	const core = coreOf(f).clauses;
	const st = core.find((c) => c.key === 'state' && c.values.length);
	if (st) { const hit = statesOf(i).some((s) => st.values.includes(s)); if (st.op === 'is' ? !hit : hit) return false; }
	return matches(i, { q: '', clauses: core.filter((c) => c.key !== 'state') }, defs, r6Text) && wordsOf(f.q).every((w) => r6Text(i).some((x) => x.toLowerCase().includes(w)));
}

const clause = (key: string, v: string): FilterQuery => ({ q: '', clauses: [{ key, op: 'is', values: [v] }] });
const VIEW_Q: Record<ViewId, FilterQuery> = { all: EMPTY_QUERY, needs: clause('needs', 'you'), failing: clause('state', 'failing'), mine: clause('by', 'me'), held: clause('state', 'held') };
const LABEL: Record<ViewId, string> = { all: 'All', needs: 'Needs you', failing: 'Failing', mine: 'Mine', held: 'Held' };
/** R4-DES-1 (2026-12-07): ONE fixed chip set, in every state of the page (a chip with 0 is still there, so the row never changes shape) */
export const CHIPS: Exclude<ViewId, 'all'>[] = ['needs', 'mine', 'failing', 'held'];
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
/** R4-UX-04 (2026-12-07), ONE counting rule: a chip is lit while the query holds its token (whatever else it holds), its count is the rows the
 *  current query keeps WITH its token (what a press shows), and a press adds the token to the query (a state chip replaces the state) or, lit,
 *  takes it out again. So a chip and the list never disagree, and typing narrows every count the same way. */
export const chipOn = (f: FilterQuery, id: ViewId): boolean => {
	const c = VIEW_Q[id].clauses[0];
	if (!c) return isEmpty(f);
	const have = clauseOf(f, c.key);
	return !!have && have.op === 'is' && have.values.includes(c.values[0]!);
};
export const withChip = (f: FilterQuery, id: ViewId): FilterQuery => { const c = VIEW_Q[id].clauses[0]; return c ? setValues(f, c.key, [c.values[0]!], 'is') : withSort(EMPTY_QUERY, sortOf(f)); };
export function toggleView(id: ViewId, f: FilterQuery): FilterQuery {
	const c = VIEW_Q[id].clauses[0];
	if (!c || !chipOn(f, id)) return withChip(f, id);
	return setValues(f, c.key, clauseOf(f, c.key)!.values.filter((v) => v !== c.values[0]));
}

/** R4-UX-03 (2026-12-07): a token whose value no rollout carries (state:stuck, env:production) keeps NOTHING (an empty list, never the whole fleet),
 *  and the page offers the property's real values instead */
export type Unknown = { key: string; label: string; value: string; valid: { value: string; word: string }[] };
const CHECKED = ['state', 'env', 'ns', 'cluster'];
export function unknownOf(B: Pick<R6Base, 'all' | 'defs'>, f: FilterQuery): Unknown[] {
	const out: Unknown[] = [];
	for (const c of coreOf(f).clauses) {
		if (c.op !== 'is' || !(CHECKED.includes(c.key) || !OWN_KEYS.has(c.key))) continue;
		const d = B.defs.find((x) => x.key === c.key);
		if (!d) continue;
		const known = d.values ?? [...new Set(B.all.flatMap((e) => valuesOfFacet(d, e)))].sort((a, b) => (d.order ? d.order(a, b) : a.localeCompare(b)));
		for (const v of c.values) if (!known.includes(v)) out.push({ key: c.key, label: d.label, value: v, valid: known.slice(0, 8).map((x) => ({ value: x, word: d.word?.(x) ?? x })) });
	}
	return out;
}
/** R2-UX-6: a chip's count applies the SAME partially-known rule as the list (an unknown value never blanks the known ones; only an all-unknown clause counts 0) */
function chipCount(B: Pick<R6Base, 'all' | 'defs'>, base: readonly DirItem[], g: FilterQuery): number {
	const { query, blank } = withoutUnknown(g, unknownOf(B, g));
	return blank ? 0 : base.reduce((n, i) => n + (r6Matches(i, query, B.defs) ? 1 : 0), 0);
}
/** the query without its unknown values; `blank` when a clause is left with none (every value it names is unknown) */
export function withoutUnknown(f: FilterQuery, unknown: readonly Unknown[]): { query: FilterQuery; blank: boolean } {
	if (!unknown.length) return { query: f, blank: false };
	let blank = false;
	const clauses = f.clauses.map((c) => {
		const bad = new Set(unknown.filter((u) => u.key === c.key).map((u) => u.value));
		if (!bad.size) return c;
		const values = c.values.filter((v) => !bad.has(v));
		if (!values.length) blank = true;
		return { ...c, values };
	});
	return { query: { ...f, clauses }, blank };
}
/** R4-UX-01 (2026-12-07): the viewer's GitHub identity and changes are still on their way: Needs you, Mine and every change title are not known yet,
 *  so the page draws them as pending instead of a first paint that rewrites itself */
export const fleetPending = (): boolean => liveSource()?.changesState === 'loading';

/** `order`: the whole fleet pre-sorted ONCE per sort, so a keystroke filters a sorted array (filter keeps order) instead of sorting 1,000 items
 *  (stress: 227 ms on the first key -> a filter); `group`: each item's state group, once */
export type R6Base = { labels: ReadonlyMap<string, Labels>; universe: LabelKey[]; D: DirPage; all: DirItem[]; defs: FacetDef<DirItem>[]; counts: Record<ViewId, number>; asks: Set<string>; order: Record<SortId, DirItem[]>; group: Map<DirItem, GroupId> };
/** a label group's rollup in words (R2-DECISIONS s1): its failing / held / moving / waiting rollouts, then "N rollouts". A held place that also waits for an approval counts as waiting only (isHeldAsk), as the Held group does. */
export function rollupOfItems(rows: readonly DirItem[]): RollupPart[] {
	let failing = 0, held = 0, moving = 0, waiting = 0;
	for (const i of rows) { if (i.state === 'failing') failing++; else if (i.state === 'waiting') waiting++; else if (i.state === 'held') held++; else if (i.state === 'progress') moving++; }
	return groupRollup({ failing, held, moving, waiting }, rows.length, 'rollout');
}
/** one group of a list grouped by a label key (`value` '' = the "No <key>" group); `id` is the divider's identity in the virtual list */
export type LabelGroupInfo = { id: string; value: string; title: string; count: number; /** the divider's words (labels.ts groupRollup): adverse states, then the spelled-out total */ rollup: RollupPart[] };
export type R6Page = R6Base & { unknown: Unknown[]; views: R6View[]; rows: DirItem[]; more: number; matched: number; sort: SortId; grouped: boolean; groupCounts: Record<GroupId, number>; /** the label key the list is grouped by ('' = by state, as before) */ groupKey: string; labelGroups: LabelGroupInfo[]; /** a row's label group id (label grouping only) */ labelGroupOf: ReadonlyMap<DirItem, string> };

/** the fleet half (state only, NOT the query): derived once per data change, so a keystroke never rebuilds or re-sorts 1,000 items */
export function r6Base(hs: HomeState, nowMs: number): R6Base {
	const D = dirPage(hs, nowMs, EMPTY_QUERY, 'state');
	const all = D.all;
	const asks = askHrefs(hs);
	const labels = labelsByHref();
	const universe = labelUniverse(all, (i: DirItem) => labels.get(i.href));
	const defs = r6Defs(all, { asks, mine: mineHrefs(hs), labels, universe });
	const counts = Object.fromEntries((Object.keys(VIEW_Q) as ViewId[]).map((v) => [v, v === 'all' ? all.length : all.filter((i) => r6Matches(i, VIEW_Q[v], defs)).length])) as Record<ViewId, number>;
	const group = new Map<DirItem, GroupId>(all.map((i) => [i, groupOf(i, asks)]));
	const gRank = new Map(GROUPS.map((g, i) => [g.id, i]));
	/* sort:state = the state groups, by NAME inside a group, then dev -> test -> staging -> prod, then region (Luka 2026-12-05 21:08: "within state it's still random ordering"); recent = newest first; name; env = tier order dev -> prod, then name */
	const byState = (a: DirItem, b: DirItem) => gRank.get(group.get(a)!)! - gRank.get(group.get(b)!)! || byName(a, b);
	const byEnv = (a: DirItem, b: DirItem) => byTier(a, b) || byName(a, b);
	const order = { state: [...all].sort(byState), recent: [...all].sort(byRecent), name: [...all].sort(byName), env: [...all].sort(byEnv) } as Record<SortId, DirItem[]>;
	return { labels, universe, D, all, defs, counts, asks, order, group };
}
/**
 * R4-UX-1: the Label menu's keys and counts. Counted over the rollouts the page keeps by EVERYTHING EXCEPT the label clauses (state, env, words, views...), so a menu number is
 * what the list draws once that value is picked, the same number the bar's autocomplete shows. Label clauses are left out so the menu still offers the other values of a key
 * already picked.
 */
export function r6LabelMenu(B: R6Base, f0: FilterQuery): LabelKey[] {
	const f = canonQuery(f0);
	/* R5-QA-1/2: keys and values from the unfiltered universe (never empty because other filters keep nothing), counts over the rows kept by every clause but the key's own */
	return labelMenu(B.universe, (tk) => {
		const { query: fk, blank } = withoutUnknown(removeClause(f, tk), unknownOf(B, removeClause(f, tk)));
		if (blank) return [];
		const rows = isEmpty(fk) ? B.all : B.all.filter((i) => r6Matches(i, fk, B.defs));
		return labelUniverse(rows, (i: DirItem) => B.labels.get(i.href));
	}, OWN_KEYS);
}
/** the query half: what the bar keeps, in the chosen sort's pre-built order, the first `limit` shown ("Show 50 more" raises it by CAP) */
export function r6Filter(B: R6Base, f0: FilterQuery, limit = CAP, sel: string | null = null, groupBy = ''): R6Page {
	const f = canonQuery(f0);
	/* ORDER (Luka 14:38; AD r5 B1; coordinator ruling): a search NEVER changes the order. sort:state (default) = the state groups (Attention, In
	   flight, Waiting, Held, At rest), inside a group by name, then the pipeline order (dev -> prod), then region; sort:name ranks an exact / prefix match first;
	   sort:recent / env = one flat list, no groups. */
	const sort = sortOf(f);
	const base = B.order[sort] ?? B.order.state;
	const unknown = unknownOf(B, f);
	/* R1-UX-6: an unknown value never blanks the known ones. `team:payments,nomatch` keeps payments' rows and the page marks "nomatch" (removable); only a clause whose
	   values are ALL unknown empties the list (R4-UX-03: never the whole fleet) */
	const { query: fk, blank } = withoutUnknown(f, unknown);
	let kept = blank ? [] : isEmpty(fk) ? base : base.filter((i) => r6Matches(i, fk, B.defs));
	const q = wordsOf(f.q)[0] ?? '';
	if (sort === 'name' && q) {
		const rank = (n: string) => (n === q ? 0 : n.startsWith(q) ? 1 : 2);
		kept = kept.map((i, at) => ({ i, at, r: rank(i.name.toLowerCase()) })).sort((a, b) => a.r - b.r || a.at - b.at).map((x) => x.i);
	}
	const groupCounts = Object.fromEntries(GROUPS.map((g) => [g.id, 0])) as Record<GroupId, number>;
	for (const i of kept) groupCounts[B.group.get(i) ?? groupOf(i, B.asks)]++;
	/* GROUP BY A LABEL (label-grouping): the kept rows, still in the chosen sort's order, fall into groups of one label's values (size, then name; "No <key>" last);
	   the state dividers give way to the label dividers. A key no rollout carries groups nothing (the list stays as it was). */
	let groupKey = groupBy && B.universe.some((k) => k.key === groupBy) ? groupBy : '';
	const labelGroupOf = new Map<DirItem, string>();
	let labelGroups: LabelGroupInfo[] = [];
	if (groupKey) {
		const gs = groupByLabel(kept, groupKey, labelValuesOf(B.labels));
		/* R5-UX-1: ONE group that is the filter itself ("payments" under team:payments, "No team" under -team:...) adds nothing: no divider, the list reads as the scoped list (Home's R4-UX-6 rule) */
		if (gs.length === 1 && f.clauses.some((c) => c.key === tokenKeyOf(groupKey, OWN_KEYS) && c.values.length)) groupKey = '';
	}
	if (groupKey) {
		const gs = groupByLabel(kept, groupKey, labelValuesOf(B.labels));
		labelGroups = gs.map((g) => ({ id: `l:${g.value}`, value: g.value, title: g.title, count: g.rows.length, rollup: rollupOfItems(g.rows) }));
		kept = gs.flatMap((g) => g.rows);
		for (const g of gs) for (const i of g.rows) labelGroupOf.set(i, `l:${g.value}`);
	}
	/* M5: a selection (?sel=) beyond the cap raises the limit to include it, so a shared link never lands on a different rollout */
	const at = sel ? kept.findIndex((k) => k.key === sel) : -1;
	const lim = at >= limit ? at + 1 : limit;
	const rows = kept.length <= lim + 2 ? kept : kept.slice(0, lim);
	/* the fixed chip set, each counted by the one rule (chipOn / withChip) */
	const views = CHIPS.map((v) => {
		const g = withChip(f, v);
		const count = isEmpty(coreOf(f)) || (sameAs(f, VIEW_Q[v])) ? B.counts[v] : chipCount(B, base, g);
		return { id: v, label: LABEL[v], count, active: chipOn(f, v) };
	});
	return { ...B, unknown, views, rows, more: kept.length - rows.length, matched: kept.length, sort, grouped: sort === 'state' && !groupKey, groupCounts, groupKey, labelGroups, labelGroupOf };
}
export const r6Page = (hs: HomeState, nowMs: number, f: FilterQuery, limit = CAP, sel: string | null = null, groupBy = ''): R6Page => r6Filter(r6Base(hs, nowMs), f, limit, sel, groupBy);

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
/** B (state): the reason follows the word on failing, waiting, held and paused rows: failing = its cause, waiting = "for approval" (the preview's words),
 *  held = the hold's rule ("Business hours", from "Held by Business hours"), paused = its stage ("Paused at staging" -> "staging"); '' when the model has none */
export function reasonOf(i: DirItem): string {
	if (i.state === 'failing') return i.detail;
	const w = wordText(i.word).split(' · ')[0]!;
	if (i.state === 'held') return /^Held\s+(?:by|until|for)\s+(.+)/i.exec(w)?.[1] ?? '';
	if (i.state === 'waiting') return i.detail.replace(/^Held\s+(?:by|until|for)\s+/i, '') || (/^Waiting\s+(.+)/.exec(w)?.[1] ?? '');
	/* a paused place: the word's own tail, else the row's detail ("Stage 3"), the same reason in the row and the preview (AD r10 D4) */
	if (/^Paused\b/i.test(w)) return /^Paused\s+(?:at|in|on|for|by)?\s*(.+)/i.exec(w)?.[1] ?? i.detail;
	return '';
}
/** the preview statement's one short headline: a failing place leads with its cause, a hold with its rule ("Held by Business hours"), the rest with the word */
export function headOf(i: DirItem): string {
	if (i.state === 'failing' && i.detail) return i.detail;
	if (i.state === 'held') { const w = wordText(i.word).split(' · ')[0]!; return /^Held\s+(?:by|until|for)\s+\S/i.test(w) ? w : 'Held'; }
	return stateWord(i);
}
/** the preview's cause line: the rule without the word Held ("Business hours"), never a second state word */
export const causeOf = (i: DirItem): string => reasonOf(i).replace(/^Held (by|until|for)\s+/i, '');
/** the row's own place as ONE wave mark (the dot at the start of column B) */
export function markOf(i: DirItem): WaveMark {
	const m = i.mark;
	const state: MarkSiteState = m === 'approval' && i.src.kind === 'active' && (i.src.row.row as { needsYou?: boolean }).needsYou ? 'approval-yours' : m === 'rolledback' ? 'rolledBack' : m;
	return waveMark([{ state, recovered: i.recovered }]);
}

/** C (where): the app's places (regions) in the row's tier as ONE state dot + "k of N regions". The dot is the counted state's (never a split pie,
 *  Luka 2026-12-04); k = places on the newest build = "on the newest"; `title` names every state ("2 of 3 prod regions on the newest build · 1 checking"). */
/** worst first: what the dot shows when the places disagree */
const WORST: string[] = ['failed', 'stuck', 'held', 'paused', 'checking', 'deploying', 'newest', 'behind', 'none'];
const NOUN_OF: Record<string, string> = { failed: 'failing', stuck: 'stuck', held: 'held', paused: 'paused', checking: 'checking', deploying: 'deploying', newest: 'on the newest', behind: 'behind', none: 'not affected' };
export type Where = { mark: WaveMark; k: number; n: number; title: string };
export function placesOf(lane: { byTier: Partial<Record<string, { state: string; card?: { wave?: number | null } }[]>> } | null, tier: string): Where | null {
	const ns = lane?.byTier[tier] ?? [];
	if (ns.length < 2) return null; /* one place: B's dot already says it, the cell stays empty so D keeps its x */
	const counts = new Map<string, number>();
	for (const n of ns) counts.set(n.state, (counts.get(n.state) ?? 0) + 1);
	/* D2: ONE counted state = "on the newest" (the product's convergence phrase: a healthy older build is still Deployed, so "deployed" would contradict the strip) (the places on the newest build); the label, the tooltip and the dot all speak it */
	const k = counts.get('newest') ?? 0;
	const rest = WORST.filter((s) => counts.has(s) && s !== 'newest').map((s) => `${counts.get(s)} ${NOUN_OF[s]}`);
	const title = `${k} of ${ns.length} ${tier} regions on the newest build` + (rest.length ? ' · ' + rest.join(' · ') : '');
	/* the dot is the counted state's colour (green), or the hollow not-reached ring when nothing is deployed yet: never another region's state */
	return { mark: waveMark([{ state: k ? 'done' : 'notreached' }], tier), k, n: ns.length, title };
}

/** VIRTUAL LIST (Luka 18:20 "load every rollout"): the list is a flat run of items of fixed heights (group dividers 32, rows 44 / 56 on a phone); only the
 *  window the viewer can see plus an overscan is in the DOM, the rest is two spacers. Pure: `offsets` is the prefix sum of the heights (length n + 1). */
export const GROUP_H = 32;
export type ListItem = { kind: 'group'; group: string; at: number } | { kind: 'row'; item: DirItem; at: number };
/** the rows with a divider before each group's first row (grouped) or just the rows, each with its index in `rows` */
export function listItems(rows: readonly DirItem[], groupOf: ((i: DirItem) => string) | null): ListItem[] {
	const out: ListItem[] = [];
	let prev: string | null = null;
	rows.forEach((item, at) => {
		const g = groupOf ? groupOf(item) : null;
		if (g && g !== prev) out.push({ kind: 'group', group: g, at });
		prev = g;
		out.push({ kind: 'row', item, at });
	});
	return out;
}
export function offsetsOf(items: readonly ListItem[], rowH: number | ((item: DirItem) => number)): Float64Array {
	const o = new Float64Array(items.length + 1);
	const h = typeof rowH === 'number' ? () => rowH : rowH;
	for (let i = 0; i < items.length; i++) { const x = items[i]!; o[i + 1] = o[i]! + (x.kind === 'group' ? GROUP_H : h(x.item)); }
	return o;
}
/** the items [from, to) to render for a viewport of `view` px starting `top` px into the list, `overscan` px extra each side */
export function virtualRange(offsets: ArrayLike<number>, top: number, view: number, overscan = 240): { from: number; to: number } {
	const n = offsets.length - 1;
	if (n <= 0) return { from: 0, to: 0 };
	const lo = Math.max(0, top - overscan);
	const hi = Math.min(offsets[n]!, top + view + overscan);
	if (hi <= lo) return { from: Math.min(n, lo >= offsets[n]! ? n : 0), to: lo >= offsets[n]! ? n : 0 };
	/* first item whose bottom is past lo; first item whose top is at or past hi */
	let a = 0, b = n;
	while (a < b) { const m = (a + b) >> 1; if (offsets[m + 1]! <= lo) a = m + 1; else b = m; }
	const from = a;
	a = from; b = n;
	while (a < b) { const m = (a + b) >> 1; if (offsets[m]! < hi) a = m + 1; else b = m; }
	return { from, to: a };
}
