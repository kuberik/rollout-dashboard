/**
 * CHANGES, EVERYONE'S (?opt=all / team-list alias / ?opt=merged). ROLE: one list of every change, In flight by stop then Landed, the plumb list
 * of changes-plumb.ts with the author on each row. There is no scope switch: the viewer's own changes are `author:me` in the search (the
 * shared QueryBar's Author facet, changes-filter.ts `changeDefsAuthor`). Rows are PlumbRow (same stop / state / age rules as plumbOf) built
 * from classifyChanges: mineP rows come from plumbOf itself, the rest from teamP, so every count agrees with Home and /rollouts.
 * Bounded: each stop shows at most STOP_CAP rows and Landed LANDED_CAP; `batches` more whole batches open one fold press at a time.
 * `merged` (the page's only list): the viewer's own rows are pinned first inside each stop and in Landed.
 */
import { ago, avatarSrc, isViewer, personName, rollouts, noReleasesApp, type HomeState } from './data';
import { inScope } from './derivation-scope';
import { viewerLogin } from '$lib/components/home/sketch/home-data';
import { classifyChanges, type PChange } from './changes-page';
import { beadRank } from '$lib/view-models/severity';
import { changeDefsAuthor, type ChangeEntry } from './changes-filter';
import { plumbOf, placeWordOf, withinDay, STOPS, type PlumbRow, type PlumbLanded, type PlumbChip } from './changes-plumb';

export const STOP_CAP = 5;
export const LANDED_CAP = 6;

export type AuthorKeep = (c: ChangeEntry) => boolean;
/** a row's facet values (changes-filter.ts): who, what state in one word, where, and for Landed whether it landed today */
export const stateFacet = (r: { state: string; recovered?: boolean; ask?: boolean; col: string }): string =>
	r.state === 'failed' ? (r.recovered ? 'failed' : 'failing') : r.ask || r.state === 'approval' || r.state === 'approval-yours' ? 'waiting' : r.state === 'held' ? 'held' : r.state === 'healthy' ? 'deployed' : r.col === 'merged' ? 'queued' : 'moving';
export const entryOfRow = (r: ScopeRow): ChangeEntry => ({ repo: r.repo, ref: r.ref, title: r.title, author: r.author, apps: r.apps, state: stateFacet(r), env: r.col === 'merged' ? 'released' : r.col });
export const entryOfLanded = (l: ScopeLanded): ChangeEntry => ({ repo: l.repo, ref: l.ref, title: l.title, author: l.author, apps: l.apps ?? (l.app ? [l.app] : undefined), state: 'landed', landed: withinDay(new Date(l.at).toISOString()) ? 'today' : 'earlier' });
/** the author of a row: `mine` for the viewer's own change; `person`/`src` the display name and picture (also for the viewer: the page decides to draw it) */
export type Who = { author: string; mine: boolean; person: string | null; src: string | null; /** the GitHub login (ChangeIdentity looks the avatar up by it) */ login: string | null };
export type ScopeRow = PlumbRow & Who;
export type ScopeLanded = PlumbLanded & Who;
export type ScopeStop = { col: string; rows: ScopeRow[] };
export type ScopePlumb = { stops: ScopeStop[]; /** in flight only (Home's rule: deploying, checking, waiting or failing; never resting) */ total: number; landed: ScopeLanded[]; chips: PlumbChip[]; people: number };

const SEV = (s: string) => beadRank(s);
const sinceOf = (p: PChange) => p.ride.since ?? p.c.since ?? p.c.mergedAt;
const whoOf = (login: string | null | undefined): Who => {
	const mine = isViewer(login);
	const person = personName(login) ?? (mine ? login ?? null : null);
	return { author: mine ? 'me' : person ?? '', mine, person, src: person ? avatarSrc(login) ?? null : null, login: login ?? null };
};

/** the address carries a query of its own (a search, or a Changes filter token) or says `?all`: the default never overrides it */
export const hasExplicitQuery = (q: URLSearchParams): boolean => q.has('all') || q.has('q') || changeDefsAuthor.some((d) => q.has(d.key) || q.has(`${d.key}!`));
/* a label param is NOT an explicit query: it narrows the default scope (Author: Me), it never replaces it (R5 Changes bug) */
/** plain /changes opens on Mine: `author:me` joins the address when the viewer has a GitHub identity and the address says nothing else. Not persisted. */
export function withMineDefault(q: URLSearchParams, hasIdentity: boolean): URLSearchParams {
	if (!hasIdentity || hasExplicitQuery(q)) return q;
	const p = new URLSearchParams(q); p.set('author', 'me'); return p;
}

/** legacy ?scope= links: mine -> author=me, team|all -> nothing; the scope param is always dropped. null = nothing to change */
export function legacyScope(q: URLSearchParams): URLSearchParams | null {
	const s = q.get('scope');
	if (s === null) return null;
	const p = new URLSearchParams(q);
	p.delete('scope');
	if (s === 'mine' && !p.has('author') && !p.has('author!')) p.set('author', 'me');
	return p;
}

/* everyone's changes that are not the viewer's own: the team's, plus the ones that wait on the viewer but someone else wrote
   (identity 0122d2e1e: Your changes = viewer-authored only, so those left mineP's list but are still in everyone's) */
const othersP = (hs: HomeState): PChange[] => { const { mineP, teamP } = classifyChanges(hs); return [...teamP, ...mineP.filter((p) => !p.authored)]; };
function teamRows(hs: HomeState): ScopeRow[] {
	const places = rollouts(hs).rows;
	return othersP(hs).filter((p) => p.state !== 'landed').map((p): ScopeRow => {
		const pw = p.state === 'healthy' && p.col !== 'merged' ? placeWordOf(places, p.c.apps.length ? p.c.apps : [p.c.repo], p.col) : null;
		return {
			key: p.c.key, repo: p.c.repo, ref: p.ref, title: p.c.title, href: p.c.changeHref ?? p.c.href, state: p.state, col: p.col, age: ago(sinceOf(p)), since: Date.parse(sinceOf(p)),
			apps: p.c.apps, worst: p.services && p.worst && p.services.some((s) => s.app !== p.worst) ? p.worst : null, services: p.services ?? null,
			...(p.state === 'failed' && p.c.failure?.recovered ? { recovered: true } : {}),
			rest: p.state === 'healthy' && !pw, ask: false, ...(pw ? { place: pw.key } : {}),
			...(p.c.apps.length > 0 && p.c.apps.every((a) => !!noReleasesApp(a)) ? { noReleases: noReleasesApp(p.c.apps[0])!.label } : {}),
			...whoOf(p.c.who)
		};
	});
}
function teamLanded(hs: HomeState): ScopeLanded[] {
	return othersP(hs).filter((p) => p.state === 'landed' && withinDay(sinceOf(p)))
		.map((p) => ({ key: p.c.key, repo: p.c.repo, ref: p.ref, title: p.c.title, href: p.c.changeHref ?? p.c.href, age: ago(sinceOf(p)), at: Date.parse(sinceOf(p)), apps: p.c.apps, ...whoOf(p.c.who) }));
}
const chipsOf = (rows: readonly { repo: string }[]): PlumbChip[] => {
	const m = new Map<string, number>();
	for (const r of rows) m.set(r.repo, (m.get(r.repo) ?? 0) + 1);
	return [...m].map(([repo, count]) => ({ repo, count })).sort((a, b) => b.count - a.count || a.repo.localeCompare(b.repo));
};

/** everyone's changes, narrowed by `keep` (the search / repo / author filter); `pinMine` puts the viewer's own rows first in each list */
export function allChanges(hs: HomeState, keep: AuthorKeep = () => true, o: { pinMine?: boolean } = {}): ScopePlumb {
	return inScope(() => {
		const mine = plumbOf(hs);
		const whoByKey = new Map(classifyChanges(hs).mineP.map((p) => [p.c.key, whoOf(p.c.who)]));
		/* the viewer's own rows carry the viewer's name and avatar too (the merged page marks them with it) */
		const own = (k: string): Who => { const w = whoByKey.get(k); return w?.person ? w : { ...whoOf(viewerLogin()), author: 'me', mine: true }; };
		const all: ScopeRow[] = [...mine.stops.flatMap((s) => s.rows).map((r) => ({ ...r, ...own(r.key) })), ...teamRows(hs)].filter((r) => keep(entryOfRow(r)));
		const pin = (a: { mine: boolean }, b: { mine: boolean }) => (o.pinMine ? Number(b.mine) - Number(a.mine) : 0);
		/* a change deployed and resting at a stop is not in flight (one definition with Home) and is not on this page at all (Luka 2026-12-10: "drop it, i don't even
		   understand what it means"): it is neither listed nor counted here (rollup, chips, quick filters); the History tab lists it at its furthest environment */
		const live = all.filter((r) => !r.rest);
		const stops = STOPS.map((col) => ({ col, rows: live.filter((r) => r.col === col).sort((a, b) => pin(a, b) || SEV(a.state) - SEV(b.state) || a.since - b.since) }));
		const landed: ScopeLanded[] = [...mine.landed.map((l) => ({ ...l, ...own(l.key) })), ...teamLanded(hs)].filter((l) => keep(entryOfLanded(l))).sort((a, b) => pin(a, b) || b.at - a.at);
		return { stops, total: live.length, landed, chips: chipsOf(live), people: new Set(live.filter((r) => !r.mine && r.person).map((r) => r.person)).size };
	});
}

/** rows a stop shows: STOP_CAP, `batches` more batches at a time */
export function capRows<T>(rows: readonly T[], batches = 0, cap = STOP_CAP): { shown: T[]; more: number } {
	const n = Math.min(rows.length, cap * (1 + Math.max(0, batches)));
	return { shown: rows.slice(0, n), more: rows.length - n };
}
export const capLanded = <T,>(rows: readonly T[], batches = 0) => capRows(rows, batches, LANDED_CAP);

/** the section rollup (AD opts r1 #1/#3): what is failing, whatever the query (it must never hide), then every change the section holds
 *  (in flight + landed). No people count: no ownership framing (Luka 2026-12-04). */
export function changesRollup(P: Pick<ScopePlumb, 'total' | 'stops' | 'landed'>): (string | { text: string; ink: 'danger' })[] {
	const failing = P.stops.reduce((n, s) => n + s.rows.filter((r) => r.state === 'failed' && !r.recovered).length, 0);
	const n = P.total + P.landed.length;
	return [...(failing ? [{ text: `${failing} failing`, ink: 'danger' as const }] : []), `${n} ${n === 1 ? 'change' : 'changes'}`];
}

/** QUICK FILTERS (Luka 2026-12-04 14:31 via coordinator): GitHub-style presets beside the query bar. Each one is only a query token the bar
 *  shows (the bar stays the ONE filter source); pressing an active one takes its token out again. Counts are over the whole list. */
export type Preset = { id: string; label: string; key: string; value: string };
export const PRESETS: readonly Preset[] = [
	{ id: 'mine', label: 'Mine', key: 'author', value: 'me' },
	{ id: 'failing', label: 'Failing', key: 'state', value: 'failing' },
	{ id: 'waiting', label: 'Waiting', key: 'state', value: 'waiting' },
	{ id: 'prod', label: 'In prod', key: 'env', value: 'prod' },
	{ id: 'today', label: 'Landed 24h', key: 'landed', value: 'today' }
];
type Q = { q: string; clauses: { key: string; op: 'is' | 'not'; values: string[] }[] };
export const presetActive = (f: Q, p: Preset): boolean => f.clauses.some((c) => c.key === p.key && c.op === 'is' && c.values.includes(p.value));
/** press a preset: on -> its token joins the query (its property's clause becomes `is <value>`); off -> the value leaves the clause */
export function togglePreset<T extends Q>(f: T, p: Preset): T {
	const rest = f.clauses.filter((c) => c.key !== p.key);
	const cur = f.clauses.find((c) => c.key === p.key && c.op === 'is');
	if (presetActive(f, p)) { const values = cur!.values.filter((v) => v !== p.value); return { ...f, clauses: values.length ? [...rest, { ...cur!, values }] : rest }; }
	return { ...f, clauses: [...rest, { key: p.key, op: 'is', values: [p.value] }] };
}
/** each preset's count over the unfiltered list (in-flight rows, and Landed for "Landed 24h") */
export function presetCounts(entries: readonly ChangeEntry[]): Record<string, number> {
	const out: Record<string, number> = {};
	for (const p of PRESETS) out[p.id] = entries.filter((e) => (e as Record<string, unknown>)[p.key] === p.value).length;
	return out;
}
