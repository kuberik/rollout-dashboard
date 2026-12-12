/**
 * THE /changes FILTER (2026-11-22). ROLE: describes the in-flight changes as one facet (Repo) for filter/filter-model.ts so the shared
 * QueryBar can narrow the plumb line; the search words match a change's title, repo and #ref. Views ("my changes" vs a repo's changes) are not
 * filters and live outside this file. URL: `?repo=a,b` (is any of), `?repo!=a` (none of), `?q=words`. The old spelling (?repo=a&repo=b, repeated)
 * still parses: repeated values are joined before the model reads them.
 */
import { parseQuery, queryParams, matches, type FacetDef, type FilterQuery } from '../filter/filter-model';
import type { Plumb, PlumbKeep } from './changes-plumb';

export type ChangeEntry = { repo: string; ref: string; title: string; /** ct-list (additive): 'me' for the viewer's own change, else the author's display name; absent on lists that carry no authors */ author?: string;
	/** quick filters (additive): one state word, the env it is at, and for a landed change whether it landed today */ state?: string; env?: string; landed?: string;
	/** label-grouping (additive): every app the change touches (rollout names); its label values are the union over them (changes-labels.ts) */ apps?: string[] };
export const changeText = (e: ChangeEntry): string[] => [e.title, e.repo, e.ref, ...(e.author && e.author !== 'me' ? [e.author] : [])];
export const changeDefs: FacetDef<ChangeEntry>[] = [{ key: 'repo', label: 'Repo', of: (e) => e.repo }];
/** the one list of everyone's changes (ChangesTeamList): Repo + Author (`author:me` = the viewer's own) */
export const changeDefsAuthor: FacetDef<ChangeEntry>[] = [...changeDefs, { key: 'author', label: 'Author', of: (e) => e.author ?? '', word: (v) => (v === 'me' ? 'Me' : v) },
	{ key: 'state', label: 'State', of: (e) => e.state ?? '', values: ['failing', 'waiting', 'held', 'moving', 'queued', 'deployed', 'failed', 'landed'], word: (v) => v[0].toUpperCase() + v.slice(1) },
	{ key: 'env', label: 'Env', of: (e) => e.env ?? '', values: ['released', 'dev', 'test', 'staging', 'prod'] },
	{ key: 'landed', label: 'Landed', of: (e) => e.landed ?? '', values: ['today', 'earlier'], word: (v) => (v === 'today' ? 'Last 24h' : 'Earlier'), single: true }];

/** every in-flight change of the (unfiltered) plumb: the rows the option counts are drawn from */
export const changeEntries = (P: Pick<Plumb, 'stops'>): ChangeEntry[] => P.stops.flatMap((s) => s.rows.map((r) => ({ repo: r.repo, ref: r.ref, title: r.title, ...((r as { author?: string }).author ? { author: (r as { author?: string }).author } : {}) })));

/** repeated `repo=` / `repo!=` params collapse into one comma list, then the shared parser reads it */
export function parseChangeFilter(params: URLSearchParams, defs: FacetDef<ChangeEntry>[] = changeDefs): FilterQuery {
	const p = new URLSearchParams(params);
	for (const k of ['repo', 'repo!']) { const all = params.getAll(k); if (all.length > 1) p.set(k, all.join(',')); }
	return parseQuery(p, defs);
}
export const changeParams = (params: URLSearchParams, f: FilterQuery, defs: FacetDef<ChangeEntry>[] = changeDefs): URLSearchParams => queryParams(params, f, defs);
/** the predicate plumbOf narrows with */
export const keepChange = (f: FilterQuery): PlumbKeep => (c) => matches(c, f, changeDefs, changeText);
/** the same, over rows that carry an author (the all-changes list) */
export const keepChangeAuthor = (f: FilterQuery, defs: FacetDef<ChangeEntry>[] = changeDefsAuthor) => (c: ChangeEntry): boolean => matches(c, f, defs, changeText);
