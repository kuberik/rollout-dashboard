/**
 * THE PLUMB LINE VIEW-MODEL (Changes page main object, gallery candidate 10b on design/visuals-r42 226ffc78, rebuilt on the product's own
 * placement). Pure composition over `classifyChanges` / `changesPage`: a change's stop (`col`), state and spread come from PChange (which reads
 * change/service-spread.ts: least advanced service's stop, the worst service's state, one severity order), so the line, the repo cards and
 * Home cannot disagree. Nothing is invented here: this file only groups, filters by repo and words.
 *   stops    merged -> dev -> test -> staging -> prod, each with its in-flight changes, worst first (empty stops stay, printed "none")
 *   chips    one per repo with something in flight (count = its in-flight changes); none selected = every repo
 *   landed   landed today, then the at-rest repos whose newest landing is older (one list, newest first)
 */
import { serviceOf } from './identity/identity';
import { ago, NOW, noReleasesApp, type HomeState } from './data';
import { failedWord } from './state-words';
import { beadRank } from '$lib/view-models/severity';
import { inScope } from './derivation-scope';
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
	app?: string; /** the other services the change ships ("+N") */ more?: number; prNumber?: number | null; refHref?: string | null;
	/** the service named under the state word (a multi-service change whose worst service is not every service) */
	worst: string | null; services: Svc[] | null;
	/** a failed change whose checks are all OK again: the row's mark is the ring */
	recovered?: boolean;
	/** changes-r6 (restored from main's By repo card): every app of the change has no release source, so it stops where it is ("no release source") */
	noReleases?: string;
};
export type PlumbStop = { col: string; rows: PlumbRow[] };
export type PlumbLanded = { key: string; repo: string; ref: string; title: string; href: string; age: string; at: number; app?: string; prNumber?: number | null; refHref?: string | null };
export type PlumbChip = { repo: string; count: number };
export type Plumb = { stops: PlumbStop[]; total: number; chips: PlumbChip[]; landed: PlumbLanded[] };

/** identity (exp/identity, r1): the service whose state the row shows (+N for the others it ships, never the repo) and its PR/commit link */
const idOf = (p: PChange) => ({ ...serviceOf(p), prNumber: p.c.prNumber ?? null, refHref: p.c.prHref ?? p.c.commitHref ?? null });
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
	const flying = mineP.filter((p) => p.state !== 'landed');
	const counts = new Map<string, number>();
	for (const p of flying) counts.set(p.c.repo, (counts.get(p.c.repo) ?? 0) + 1);
	const chips = [...counts].map(([repo, count]) => ({ repo, count })).sort((a, b) => b.count - a.count || a.repo.localeCompare(b.repo));

	const rows: PlumbRow[] = flying.filter((p) => keepBy({ repo: p.c.repo, ref: p.ref, title: p.c.title })).map((p) => ({
		key: p.c.key, repo: p.c.repo, ref: p.ref, title: p.c.title, href: p.c.changeHref ?? p.c.href, state: p.state, col: p.col, age: ago(sinceOf(p)), since: Date.parse(sinceOf(p)), ...idOf(p),
		worst: p.services && p.worst && p.services.some((s) => s.app !== p.worst) ? p.worst : null, services: p.services ?? null,
		...(p.state === 'failed' && p.c.failure?.recovered ? { recovered: true } : {}),
		...(p.c.apps.length > 0 && p.c.apps.every((a) => !!noReleasesApp(a)) ? { noReleases: noReleasesApp(p.c.apps[0])!.label } : {})
	}));
	const stops = STOPS.map((col) => ({ col, rows: rows.filter((r) => r.col === col).sort((a, b) => SEV(a.state) - SEV(b.state) || a.since - b.since) }));

	const day = NOW.toISOString().slice(0, 10);
	const today: PlumbLanded[] = mineP.filter((p) => p.state === 'landed' && keepBy({ repo: p.c.repo, ref: p.ref, title: p.c.title }) && sinceOf(p).slice(0, 10) === day)
		.map((p) => ({ key: p.c.key, repo: p.c.repo, ref: p.ref, title: p.c.title, href: p.c.changeHref ?? p.c.href, age: ago(sinceOf(p)), at: Date.parse(sinceOf(p)), ...idOf(p) }))
		.sort((a, b) => b.at - a.at);
	const rest: PlumbLanded[] = P.rest.filter((r) => keepBy({ repo: r.repo, ref: r.ref, title: r.title }) && !today.some((l) => l.repo === r.repo && l.ref === r.ref))
		.map((r) => ({ key: r.key, repo: r.repo, ref: r.ref, title: r.title, href: r.href, age: r.age.replace(/^landed /, ''), at: 0, app: appOfRest(mineP, r.repo, r.ref), prNumber: null, refHref: null }));
	return { stops, total: rows.length, chips, landed: [...today, ...rest] };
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
