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
import { plumbOf, placeWordOf, withinDay, STOPS, type PlumbRow, type PlumbLanded, type PlumbChip } from './changes-plumb';

export const STOP_CAP = 5;
export const LANDED_CAP = 6;

export type AuthorKeep = (c: { repo: string; ref: string; title: string; author: string }) => boolean;
/** the author of a row: `mine` for the viewer's own change; `person`/`src` the display name and picture (also for the viewer: the page decides to draw it) */
export type Who = { author: string; mine: boolean; person: string | null; src: string | null; /** the GitHub login (ChangeIdentity looks the avatar up by it) */ login: string | null };
export type ScopeRow = PlumbRow & Who;
export type ScopeLanded = PlumbLanded & Who;
export type ScopeStop = { col: string; rows: ScopeRow[] };
export type ScopePlumb = { stops: ScopeStop[]; total: number; landed: ScopeLanded[]; chips: PlumbChip[]; people: number };

const SEV = (s: string) => beadRank(s);
const sinceOf = (p: PChange) => p.ride.since ?? p.c.since ?? p.c.mergedAt;
const whoOf = (login: string | null | undefined): Who => {
	const mine = isViewer(login);
	const person = personName(login) ?? (mine ? login ?? null : null);
	return { author: mine ? 'me' : person ?? '', mine, person, src: person ? avatarSrc(login) ?? null : null, login: login ?? null };
};

/** legacy ?scope= links: mine -> author=me, team|all -> nothing; the scope param is always dropped. null = nothing to change */
export function legacyScope(q: URLSearchParams): URLSearchParams | null {
	const s = q.get('scope');
	if (s === null) return null;
	const p = new URLSearchParams(q);
	p.delete('scope');
	if (s === 'mine' && !p.has('author') && !p.has('author!')) p.set('author', 'me');
	return p;
}

function teamRows(hs: HomeState): ScopeRow[] {
	const places = rollouts(hs).rows;
	return classifyChanges(hs).teamP.filter((p) => p.state !== 'landed').map((p): ScopeRow => {
		const pw = p.state === 'healthy' && p.col !== 'merged' ? placeWordOf(places, p.c.apps.length ? p.c.apps : [p.c.repo], p.col) : null;
		return {
			key: p.c.key, repo: p.c.repo, ref: p.ref, title: p.c.title, href: p.c.changeHref ?? p.c.href, state: p.state, col: p.col, age: ago(sinceOf(p)), since: Date.parse(sinceOf(p)),
			worst: p.services && p.worst && p.services.some((s) => s.app !== p.worst) ? p.worst : null, services: p.services ?? null,
			...(p.state === 'failed' && p.c.failure?.recovered ? { recovered: true } : {}),
			rest: p.state === 'healthy' && !pw, ask: false, ...(pw ? { place: pw.key } : {}),
			...(p.c.apps.length > 0 && p.c.apps.every((a) => !!noReleasesApp(a)) ? { noReleases: noReleasesApp(p.c.apps[0])!.label } : {}),
			...whoOf(p.c.who)
		};
	});
}
function teamLanded(hs: HomeState): ScopeLanded[] {
	return classifyChanges(hs).teamP.filter((p) => p.state === 'landed' && withinDay(sinceOf(p)))
		.map((p) => ({ key: p.c.key, repo: p.c.repo, ref: p.ref, title: p.c.title, href: p.c.changeHref ?? p.c.href, age: ago(sinceOf(p)), at: Date.parse(sinceOf(p)), ...whoOf(p.c.who) }));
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
		const all: ScopeRow[] = [...mine.stops.flatMap((s) => s.rows).map((r) => ({ ...r, ...own(r.key) })), ...teamRows(hs)].filter((r) => keep(r));
		const pin = (a: { mine: boolean }, b: { mine: boolean }) => (o.pinMine ? Number(b.mine) - Number(a.mine) : 0);
		const stops = STOPS.map((col) => ({ col, rows: all.filter((r) => r.col === col).sort((a, b) => pin(a, b) || Number(a.rest) - Number(b.rest) || SEV(a.state) - SEV(b.state) || a.since - b.since) }));
		const landed: ScopeLanded[] = [...mine.landed.map((l) => ({ ...l, ...own(l.key) })), ...teamLanded(hs)].filter((l) => keep(l)).sort((a, b) => pin(a, b) || b.at - a.at);
		return { stops, total: all.length, landed, chips: chipsOf(all), people: new Set(all.filter((r) => !r.mine && r.person).map((r) => r.person)).size };
	});
}

/** rows a stop shows: STOP_CAP, `batches` more batches at a time */
export function capRows<T>(rows: readonly T[], batches = 0, cap = STOP_CAP): { shown: T[]; more: number } {
	const n = Math.min(rows.length, cap * (1 + Math.max(0, batches)));
	return { shown: rows.slice(0, n), more: rows.length - n };
}
export const capLanded = <T,>(rows: readonly T[], batches = 0) => capRows(rows, batches, LANDED_CAP);

/** the rollup: the unit is the change, and only the change (no people count: no ownership framing, Luka 2026-12-04) */
export function changesRollup(P: Pick<ScopePlumb, 'total'>): string[] {
	return [`${P.total} ${P.total === 1 ? 'change' : 'changes'}`];
}
