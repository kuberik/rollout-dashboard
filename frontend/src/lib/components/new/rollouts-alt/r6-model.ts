/**
 * r6 "Search + preview" view-model (rollouts-improve alt, 2026-12-04). Pure composition over dir-model (one DirItem per rollout):
 *   views    the saved views `All / Needs you / Mine / Prod / Held`, each a preset and a count over the WHOLE fleet (counts never move with the search)
 *              All        no filter
 *              Needs you  Failing, or Waiting on THIS viewer's approval (DirItem.yours, the product's own "needs you")
 *              Mine       rollouts a change of the viewer's rides (classifyChanges.mineP, the set Home and Changes call "yours")
 *              Prod       env:prod   (a real filter token: the search bar shows it)
 *              Held       state:held (a real filter token)
 *            Needs you and Mine have no token (the QueryBar has no "yours" property), so they live in ?view= beside the filter.
 *   rows     the viewed + searched items (dirPage's own semantics), the first CAP shown, `more` the rest
 *   preview  the app's film env strip for the selected rollout: trackOf over the app's own tiers, this rollout's tier `here`
 *   sel      the selected key (URL ?sel=), falling back to the first row when it is absent or filtered away
 */
import { classifyChanges } from '../changes-page';
import { rollouts, type HomeState } from '../data';
import { trackOf, type Track } from '$lib/components/home/film/home-film';
import { TIERS } from '$lib/view-models/sites-waves';
import { dirPage, type DirItem, type DirPage, type SortKey } from './dir-model';
import { EMPTY_QUERY, type FilterQuery } from '$lib/components/filter/filter-model';

export type ViewId = 'all' | 'needs' | 'mine' | 'prod' | 'held';
export type R6View = { id: ViewId; label: string; count: number; active: boolean };
export const CAP = 50;

const has = (f: FilterQuery, key: string, v: string) => f.clauses.some((c) => c.key === key && c.op === 'is' && c.values.length === 1 && c.values[0] === v);
const only = (f: FilterQuery, key: string, v: string): boolean => has(f, key, v) && f.clauses.length === 1 && !f.q.trim();
const setClause = (key: string, v: string): FilterQuery => ({ q: '', clauses: [{ key, op: 'is', values: [v] }] });

/** the view a URL + filter spell */
export function activeView(view: string | null, f: FilterQuery): ViewId {
	if (view === 'needs' || view === 'mine') return view;
	if (only(f, 'env', 'prod')) return 'prod';
	if (only(f, 'state', 'held')) return 'held';
	return 'all';
}
/** the filter + ?view= a saved view writes (picking a view replaces the search) */
export function viewQuery(id: ViewId): { f: FilterQuery; view: string | null } {
	if (id === 'prod') return { f: setClause('env', 'prod'), view: null };
	if (id === 'held') return { f: setClause('state', 'held'), view: null };
	return { f: EMPTY_QUERY, view: id === 'all' ? null : id };
}

/** the rollouts (hrefs) a change of the viewer's rides */
export const mineHrefs = (hs: HomeState): Set<string> => new Set(classifyChanges(hs).mineP.map((p) => p.ride.href));
export const needsYou = (i: DirItem) => i.state === 'failing' || i.yours;

export function viewCounts(all: readonly DirItem[], mine: Set<string>): Record<ViewId, number> {
	return { all: all.length, needs: all.filter(needsYou).length, mine: all.filter((i) => mine.has(i.href)).length, prod: all.filter((i) => i.tier === 'prod').length, held: all.filter((i) => i.state === 'held').length };
}

export type R6Page = { views: R6View[]; D: DirPage; rows: DirItem[]; more: number; matched: number };

export function r6Page(hs: HomeState, nowMs: number, f: FilterQuery, view: string | null, sort: SortKey = 'state', showAll = false): R6Page {
	const D = dirPage(hs, nowMs, f, sort);
	const mine = mineHrefs(hs);
	const id = activeView(view, f);
	const n = viewCounts(D.all, mine);
	const kept = id === 'needs' ? D.shown.filter(needsYou) : id === 'mine' ? D.shown.filter((i) => mine.has(i.href)) : D.shown;
	const rows = showAll || kept.length <= CAP + 2 ? kept : kept.slice(0, CAP);
	const label: Record<ViewId, string> = { all: 'All', needs: 'Needs you', mine: 'Mine', prod: 'Prod', held: 'Held' };
	// a view with nothing in it is not offered, except All: a tab that always shows an empty list is noise
	const views = (['all', 'needs', 'mine', 'prod', 'held'] as ViewId[]).filter((v) => v === 'all' || n[v] > 0 || v === id).map((v) => ({ id: v, label: label[v], count: n[v], active: v === id }));
	return { views, D, rows, more: kept.length - rows.length, matched: kept.length };
}

/** the selected key: the URL's when it is in the list, else the first row's */
export const selectedKey = (rows: readonly DirItem[], sel: string | null): string | null => (sel && rows.some((r) => r.key === sel) ? sel : (rows[0]?.key ?? null));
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
