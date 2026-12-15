/**
 * THE PLUMB LINE VIEW-MODEL (Changes page main object, gallery candidate 10b on design/visuals-r42 226ffc78, rebuilt on the product's own
 * placement). Pure composition over `classifyChanges` / `changesPage`: a change's stop (`col`), state and spread come from PChange (which reads
 * change/service-spread.ts: least advanced service's stop, the worst service's state, one severity order), so the line, the repo cards and
 * Home cannot disagree. Nothing is invented here: this file only groups, filters by repo and words.
 *   stops    merged -> dev -> test -> staging -> prod, each with its in-flight changes, worst first (empty stops stay, printed "none")
 *   chips    one per repo with something in flight (count = its in-flight changes); none selected = every repo
 *   landed   landed today, then the at-rest repos whose newest landing is older (one list, newest first)
 */
import { ago, NOW, noReleasesApp, rollouts, isViewer, type HomeState, type TRow } from './data';
import { asksOf } from './home-page';
import { serviceOf } from './identity/identity';
import { stateKeyOf, worstKey, STATE_WORD, type StateKey } from '$lib/view-models/app-state-word';
import { isInFlight } from './in-flight';
import { failedWord, stateWord } from './state-words';
import { beadRank } from '$lib/view-models/severity';
import { inScope } from './derivation-scope';
import { withinDay } from './landed-window';
import { yourChangesP, changesPage, type PChange } from './changes-page';
import type { Svc } from './change/service-spread';
import { TIERS as TIER_LIST } from '$lib/view-models/sites-waves';

export const STOPS = ['merged', 'dev', 'test', 'staging', 'prod'] as const;
const RANK: Record<string, number> = { merged: 0, ...Object.fromEntries(TIER_LIST.map((t, i) => [t, i + 1])) };
/** a bead state's rank: `severity.ts`'s one order */
const SEV = (s: string): number => beadRank(s);

export type PlumbRow = {
	key: string; repo: string; ref: string; title: string; href: string; state: string; col: string; age: string; since: number;
	/** identity (exp/identity): the service the meta line names (the one app, or the repo for a change that ships several) and the PR/commit URL */
	apps?: string[]; app?: string; /** the other services the change ships ("+N") */ more?: number; prNumber?: number | null; refHref?: string | null;
	/** the service named under the state word (a multi-service change whose worst service is not every service) */
	worst: string | null; services: Svc[] | null;
	/** a failed change whose checks are all OK again: the row's mark is the ring */
	recovered?: boolean;
	/** changes-r6 (restored from main's By repo card): every app of the change has no release source, so it stops where it is ("no release source") */
	noReleases?: string;
	/** N5: the change rests at its stop but /rollouts says the place is still deploying / checking / paused: the row reads that word, not "Deployed" */
	place?: 'deploying' | 'checking' | 'paused';
	/** N4: resting at its stop (healthy, nothing of its own moving): counted "at rest", never "in flight" */
	rest: boolean;
	/** N4: an approval the viewer can give (Attention carries it): counted "to approve" */
	ask: boolean;
};
export type PlumbStop = { col: string; rows: PlumbRow[] };
export type PlumbLanded = { key: string; /** every app the change touches (label filter / group) */ apps?: string[]; repo: string; ref: string; title: string; href: string; age: string; at: number; app?: string; prNumber?: number | null; refHref?: string | null };
export type PlumbChip = { repo: string; count: number };
export type PlumbCounts = { inFlight: number; toApprove: number; atRest: number };
export type Plumb = { stops: PlumbStop[]; total: number; chips: PlumbChip[]; landed: PlumbLanded[]; counts: PlumbCounts; /** landed rows from the last 24 hours (Home's rule); the rest of `landed` is older at-rest repos */ landedToday: number;
	/** r2 D2 (model): the rows AT REST, in stop order (the card prints them at the END under an "At rest" divider); `stops` still holds every row, `liveStops` holds the rest of them. `countsWords(counts)` prints the card's rollup. */
	rest: PlumbRow[]; liveStops: PlumbStop[] };

/** N5: the place word of an app at a stop, from the one rollouts table (a place it leaves out is healthy). Same rule as changes-why.ts `placeKeyOf` on exp/changes-list-why. */
export function placeKeyOf(rows: Pick<TRow, 'app' | 'tier' | 'state'>[], apps: readonly string[], col: string): StateKey | null {
	const here = rows.filter((r) => r.tier === col && apps.includes(r.app));
	return here.length ? worstKey(here.map((r) => stateKeyOf(r.state, (r as { paused?: boolean; bakePaused?: boolean }).paused ?? (r as { bakePaused?: boolean }).bakePaused))) : null;
}
/** N5: the word a resting change reads when its place is still moving: Deploying / Checking / Paused, else null (it rests: "Deployed") */
export function placeWordOf(rows: Pick<TRow, 'app' | 'tier' | 'state'>[], apps: readonly string[], col: string): { key: 'deploying' | 'checking' | 'paused'; word: string } | null {
	const k = placeKeyOf(rows, apps, col);
	return k === 'deploying' || k === 'checking' || k === 'paused' ? { key: k, word: STATE_WORD[k] } : null;
}
/** N4: "N in flight · N to approve · N at rest", zero parts left out, over the shared rule `isInFlight` */
export function plumbCounts(rows: readonly { ask: boolean; rest: boolean }[]): PlumbCounts {
	return { inFlight: rows.filter(isInFlight).length, toApprove: rows.filter((r) => r.ask).length, atRest: rows.filter((r) => r.rest && !r.ask).length };
}
export const countsWords = (c: PlumbCounts): string => [c.inFlight && `${c.inFlight} in flight`, c.toApprove && `${c.toApprove} to approve`, c.atRest && `${c.atRest} at rest`].filter(Boolean).join(' · ');
/** the last 24 hours, Home's landedToday rule */
export { withinDay };

/** identity (exp/identity, r1): the service whose state the row shows (+N for the others it ships, never the repo) and its PR/commit link */
const idOf = (p: PChange) => ({ ...serviceOf(p), apps: p.c.apps, prNumber: p.c.prNumber ?? null, refHref: p.c.prHref ?? p.c.commitHref ?? null });
const appOfRest = (ps: PChange[], repo: string, ref: string): string => { const p = ps.find((x) => x.c.repo === repo && x.ref === ref); return p ? idOf(p).app : (repo.split('/').pop() ?? repo); };
const sinceOf = (p: PChange) => p.ride.since ?? p.c.since ?? p.c.mergedAt;

/** the whole line, narrowed to `repos` (empty = every repo) */
export type PlumbKeep = (c: { repo: string; ref: string; title: string }) => boolean;
export function plumbOf(hs: HomeState, repos: readonly string[] | PlumbKeep = []): Plumb {
	return inScope(() => plumbOfRaw(hs, repos));
}
function plumbOfRaw(hs: HomeState, repos: readonly string[] | PlumbKeep): Plumb {
	/* identity r3: Your changes = the changes the viewer wrote (one membership with Home) */
	const mineP = yourChangesP(hs);
	const P = changesPage(hs);
	const keepBy: PlumbKeep = typeof repos === 'function' ? repos : (c) => !repos.length || repos.includes(c.repo);
	/* r2 D8: an ask somebody ELSE's change carries lives in Attention only (Home's Needs you); it is never a row here */
	const asksAll = asksOf(hs);
	const askRows = new Set(asksAll.map((a) => a.key));
	/* r2 D4: a change an ask carries prints the ASK's age here (the one Attention / Home print), never a second clock of its own */
	const askAge = new Map(asksAll.map((a) => [a.key, a.model.forAge?.replace(/^for /, '').replace(/ ago$/, '') ?? null]));
	const flying = mineP.filter((p) => p.state !== 'landed' && !(isViewer(p.c.who) === false && p.ride.row && askRows.has(p.ride.row.key)));
	const counts = new Map<string, number>();
	for (const p of flying) counts.set(p.c.repo, (counts.get(p.c.repo) ?? 0) + 1);
	const chips = [...counts].map(([repo, count]) => ({ repo, count })).sort((a, b) => b.count - a.count || a.repo.localeCompare(b.repo));

	const places = rollouts(hs).rows;
	const rows: PlumbRow[] = flying.filter((p) => keepBy({ repo: p.c.repo, ref: p.ref, title: p.c.title })).map((p) => ({
		key: p.c.key, repo: p.c.repo, ref: p.ref, title: p.c.title, href: p.c.changeHref ?? p.c.href, state: p.state, col: p.col, age: askAge.get(p.ride.row?.key ?? '') ?? ago(sinceOf(p)), since: Date.parse(sinceOf(p)), ...idOf(p),
		worst: p.services && p.worst && p.services.some((s) => s.app !== p.worst) ? p.worst : null, services: p.services ?? null,
		...(p.state === 'failed' && p.c.failure?.recovered ? { recovered: true } : {}),
		...restOf(p, places),
		...(p.c.apps.length > 0 && p.c.apps.every((a) => !!noReleasesApp(a)) ? { noReleases: noReleasesApp(p.c.apps[0])!.label } : {})
	}));
	const stops = STOPS.map((col) => ({ col, rows: rows.filter((r) => r.col === col).sort((a, b) => Number(a.rest) - Number(b.rest) || SEV(a.state) - SEV(b.state) || a.since - b.since) }));

	const today: PlumbLanded[] = mineP.filter((p) => p.state === 'landed' && keepBy({ repo: p.c.repo, ref: p.ref, title: p.c.title }) && withinDay(sinceOf(p)))
		.map((p) => ({ key: p.c.key, repo: p.c.repo, ref: p.ref, title: p.c.title, href: p.c.changeHref ?? p.c.href, age: ago(sinceOf(p)), at: Date.parse(sinceOf(p)), ...idOf(p) }))
		.sort((a, b) => b.at - a.at);
	const rest: PlumbLanded[] = P.rest.filter((r) => keepBy({ repo: r.repo, ref: r.ref, title: r.title }) && !today.some((l) => l.repo === r.repo && l.ref === r.ref))
		.map((r) => ({ key: r.key, repo: r.repo, ref: r.ref, title: r.title, href: r.href, age: r.age.replace(/^landed /, ''), at: 0, app: appOfRest(mineP, r.repo, r.ref), prNumber: null, refHref: null }));
	return { stops, total: rows.length, chips, landed: [...today, ...rest], counts: plumbCounts(rows), landedToday: today.length, rest: stops.flatMap((s) => s.rows.filter((r) => r.rest)), liveStops: stops.map((s) => ({ col: s.col, rows: s.rows.filter((r) => !r.rest) })) };
}

/** N4 + N5 of one change: rests (healthy, not merged-only) unless its place still moves, then it reads that word and is in flight */
function restOf(p: PChange, places: Pick<TRow, 'app' | 'tier' | 'state'>[]): Pick<PlumbRow, 'rest' | 'ask'> & Partial<Pick<PlumbRow, 'place'>> {
	const ask = p.state === 'approval-yours';
	if (p.state !== 'healthy') return { rest: false, ask };
	const pw = p.col !== 'merged' ? placeWordOf(places, p.c.apps.length ? p.c.apps : [p.c.repo], p.col) : null;
	return pw ? { rest: false, ask, place: pw.key } : { rest: true, ask };
}

/**
 * r2 D6: the ONE word a plumb row prints for its state (what ChangesPlumb.svelte's `word()` returns, kept here so it is tested against Home and /rollouts):
 * the shared vocabulary (state-words.ts `stateWord`, app-state-word.ts `STATE_WORD` for a place still moving), never a private table.
 */
export function rowWord(r: Pick<PlumbRow, 'state' | 'col' | 'recovered' | 'place'>): string {
	if (r.col === 'merged' && r.state !== 'failed') return 'Not deployed yet';
	if (r.state === 'failed' && r.recovered) return failedWord(true);
	if (r.place) return STATE_WORD[r.place];
	const w = stateWord(r.state === 'approval-yours' ? 'approval' : r.state, { yours: r.state === 'approval-yours' });
	if (!w && r.state === 'healthy') return 'Deployed';
	return w ?? `In ${r.col}`;
}

/** a service's own place, worded for its row: "Needs your approval for prod", "Failing in staging" */
export function serviceWord(s: Svc): string {
	switch (s.state) {
		case 'failed': return `${failedWord(!!s.recovered)} in ${s.tier}`;
		case 'approval-yours': return `Needs your approval for ${s.next}`;
		case 'approval': return `Waiting for approval for ${s.next}`;
		case 'held': return `Held before ${s.next}`;
		case 'deploying': return `Deploying to ${s.tier}`;
		case 'checking': return `Checking in ${s.tier}`;
		default: return `In ${s.tier}`;
	}
}
/** services in the product's severity order, then by how far along they are */
export const servicesByUrgency = (s: Svc[]): Svc[] => [...s].sort((a, b) => SEV(a.state) - SEV(b.state) || (RANK[a.tier] ?? 0) - (RANK[b.tier] ?? 0) || a.app.localeCompare(b.app));
/** the stages a change's services stand in, each with its services (the spread line) */
export const spreadStages = (s: Svc[]) => STOPS.filter((c) => s.some((x) => x.tier === c)).map((c) => ({ tier: c, apps: s.filter((x) => x.tier === c) }));

/** ?repo=a&repo=b -> the selected repos that exist (stale names fall away) */
export const reposFromQuery = (q: URLSearchParams, known: readonly string[]): string[] => [...new Set(q.getAll('repo').flatMap((v) => v.split(',')))].filter((r) => known.includes(r));
/** toggle one repo in the selection */
export const toggleRepo = (sel: readonly string[], repo: string): string[] => (sel.includes(repo) ? sel.filter((r) => r !== repo) : [...sel, repo]);

/**
 * N2 Team cap, r2 (D-3): repos with a stopped change (failed / approval / held: ranks above moving) first, worst first. The visible count is
 * ALWAYS whole rows of `cols` (the page's grid columns at this width), so no row ends in a lone card: at least 3 cards (rounded up to a row),
 * every stopped repo (capped at TEAM_CAP / cols rows). `batches` more whole-row batches (each the cap's row count) open one fold press at a time;
 * the page never prints the whole fleet. Everything is shown when it fits (a short last row is then unavoidable).
 * `cols` defaults to 3 (the pre-r2 behaviour).
 */
export const TEAM_CAP = 9;
export function teamSplit<T extends { card: { worst: number } }>(team: readonly T[], cols = 3, batches = 0): { shown: T[]; more: T[]; stopped: number; batch: number } {
	const rank = beadRank('deploying');
	const sorted = [...team].sort((a, b) => a.card.worst - b.card.worst);
	const stopped = sorted.filter((t) => t.card.worst < rank).length;
	const c = Math.max(1, Math.floor(cols));
	const maxRows = Math.max(1, Math.floor(TEAM_CAP / c));
	const rows = Math.min(maxRows, Math.max(Math.ceil(3 / c), Math.ceil(stopped / c)));
	const batch = maxRows * c;
	const n = Math.min(sorted.length, rows * c + Math.max(0, batches) * batch);
	return { shown: sorted.slice(0, n), more: sorted.slice(n), stopped, batch };
}
