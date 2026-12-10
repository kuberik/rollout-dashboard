/**
 * SHIPPED FROM THE FLEET (r5 of c-redesign). ROLE: the change ledger's rows, DERIVED from the one fixture every other page reads
 * (the GitHub change records, each place's deploy history, and `changes()`, the list In flight and Landed draw), instead of a private
 * fake history. A change's row is built once here; In flight "Landed 24h", the Shipped ledger, the app's Overview and its History tab
 * all start from the same records and the same histories, so they cannot tell two stories (R5-UX-6, R5-DES-6).
 *
 * HOW A ROW IS DERIVED. A change record names the builds that carry it (`containedIn`). A place (an app in one environment, or one prod region)
 * REACHED the change at the first deploy in its history whose build is one of those. A change is in prod when a prod place reached it, in
 * part of the prod regions when some did, ROLLED BACK when a prod place ran it and its newest deploy no longer carries it (the time of the
 * deploy that replaced it is `rolledBackAt`). A prod rollback in the change page's own history (`historyOfChange`) is the rollback the ledger counts, whether or not a later
 * build carrying the change runs in prod again (R7-UX-1). The furthest environment, its state and its time are `changes()`'s own when it lists the change
 * (that is what In flight prints), else the histories'. A change no place carries is not in the ledger (no release = not affected).
 * A direct commit that reached prod is a row like any change (kind 'manual', its sha in the meta line); a rollback is also an event row
 * (`rb:`), folded into its change's row wherever that is listed.
 *
 * Every row links to its change page by the same address In flight uses (`/changes/github.com/<owner>/<repo>/pull/<n>`), and `recordChange`
 * lets that page open a change the Changes list does not carry (an older one), so no ledger row leads to "does not exist".
 */
import { rawAt, changes, historyOfChange, NOW, isMe, personName, type HomeState, type ChangeItem, type TChange } from './data';
import { source, homeModel } from '$lib/components/home/sketch/home-data';
import { shortRevision } from '$lib/version-utils';
import { containsBuild, placeReach } from './reach';
import { classified, statementOf } from './change/detail-model';
import { servicesOf, spreadOf } from './change/service-spread';
import { stateWord as pageStateWord, approvalWord } from './state-words';
import type { Recorded, ShipRow, ShipEnv, ShipState } from './shipped-ledger';

type Rec = { owner: string; repo: string; kind: 'pr' | 'commit'; number?: number; title: string; htmlUrl: string; author: string; mergedAt: string; mergeCommitSha: string; containedIn?: string[] };
type Hist = { version: { revision?: string; tag?: string }; timestamp: string; bakeStatus?: string }[];
type Place = { app: string; tier: ShipEnv; label: string; hist: { sha: string; at: number; bake: string }[] };


const recs = (): Rec[] => source().changes as unknown as Rec[];
const tierOf = (e: { isProdRegion: boolean; tier: string }): ShipEnv => (e.isProdRegion || e.tier === 'prod' ? 'prod' : e.tier === 'dev' ? 'dev' : e.tier === 'test' ? 'test' : 'staging');
const RANK: Record<ShipEnv, number> = { dev: 0, test: 1, staging: 2, prod: 3 };
const byRank = (xs: ShipEnv[]): ShipEnv[] => [...new Set(xs)].sort((a, b) => RANK[a] - RANK[b]);
/** each app's OWN env chain (R6-UX-1): the envs it has, in order; the last is where a change has landed */
function chainsOf(state: HomeState): Record<string, ShipEnv[]> {
	const out: Record<string, ShipEnv[]> = {};
	for (const a of homeModel(state).apps) out[a.app] = byRank(a.envs.map((e) => tierOf(e)));
	return out;
}
const chainFor = (apps: string[], chains: Record<string, ShipEnv[]>): ShipEnv[] => { const c = byRank(apps.flatMap((a) => chains[a] ?? [])); return c.length ? c : ['dev', 'staging', 'prod']; };

type Truth = { lead: string | null; far: ShipEnv; runs: boolean; moving: boolean; partial: ShipRow['regions']; appsOf: ShipRow['appsOf']; word: string | null; title: string | null; chain: ShipEnv[] };
/**
 * WHAT THE CHANGE PAGE SAYS, asked of the change page's own model (R6-UX-1, UX-3, UX-5): `classified` (which places run, wait for or fail on the change)
 * and `statementOf` (its banner). The furthest env is the furthest place that RUNS it, else the env whose gate holds it; the state word is the
 * banner's (Failing, Held, Waiting, from state-words.ts) and then the moving place's own (Checking, Deploying), landed saying nothing. Several
 * apps say "N of M apps" (`servicesOf`, the page's own per-app spread). The chain is the app's own: its last env is "landed".
 */
function truthOf(c: TChange, hs: HomeState): Truth {
	const { all, places } = classified(c, hs);
	const chain = byRank(all.map((u) => tierOf({ isProdRegion: u.tier === 'prod', tier: u.tier })));
	const end = chain[chain.length - 1] ?? 'prod';
	const t = (p: { tier: string }) => tierOf({ isProdRegion: p.tier === 'prod', tier: p.tier });
	const run = places.filter((p) => p.kind === 'running');
	const farRun = run.length ? byRank(run.map(t)).pop()! : null;
	const stuck = places.filter((p) => p.kind === 'waiting' || p.kind === 'failed');
	const far = farRun ?? (stuck.length ? byRank(stuck.map(t))[0] : (chain[0] ?? 'dev'));
	const here = run.filter((p) => t(p) === far);
	const moving = here.find((p) => p.row && (p.row.state === 'deploying' || (p.row.state === 'checking' && !p.row.paused)));
	const total = all.filter((u) => t(u) === far).length;
	const partial = farRun !== null && far === end && total > 1 && here.length < total
		? { names: [...new Set(here.map((p) => p.label))], missing: [...new Set(all.filter((u) => t(u) === far && !here.some((p) => p.href === u.href)).map((u) => u.label))], of: new Set(all.filter((u) => t(u) === far).map((u) => u.label)).size }
		: null;
	const svcs = c.apps.length > 1 ? servicesOf(c, hs) : null;
	const appsOf = svcs && svcs.some((x) => !x.done) ? { n: svcs.filter((x) => x.done).length, of: svcs.length } : null;
	const st = statementOf(c, places, all);
	const lead = st.lead as unknown as { row?: { failure?: { recovered?: boolean } } | null; tabRow?: { failure?: { recovered?: boolean } } | null } | null;
	const stateOf = st.kind === 'failed' ? pageStateWord('failed', { recovered: !!(lead?.row ?? lead?.tabRow)?.failure?.recovered })
		: st.kind === 'held' ? pageStateWord('held')
		: st.kind === 'waiting' ? pageStateWord('approval', { compact: true })
		: moving ? pageStateWord(moving.row!.state === 'deploying' ? 'deploying' : 'checking') : null;
	const count = appsOf ? `${appsOf.n} of ${appsOf.of} apps` : partial ? `${partial.names.length} of ${partial.of} regions` : null;
	const word = [stateOf, count].filter(Boolean).join(' \u00b7 ') || null;
	const title = st.kind === 'waiting' ? `${approvalWord(!!c.youApprove)}: ${st.title}` : st.kind === 'landed' || st.kind === 'healthy' ? null : st.title;
	/* the lead app is the one In flight leads with: the worst service of a change still spreading (R7-UX-7) */
	const leadApp = appsOf && svcs ? spreadOf(svcs).service : null;
	return { lead: leadApp, far, runs: farRun !== null, moving: !!moving, partial, appsOf, word, title, chain: chain.length ? chain : ['dev', 'staging', 'prod'] };
}
/** a change no place runs and nothing holds: one word, no env tag (R7-UX-4) */
export const NOT_DEPLOYED = 'Not deployed';
/** a change whose build runs in a place as a Custom build (off the release line): the app's Builds word, R8-DES-3 */
export const CUSTOM_BUILD = 'Custom build';
const short = (s: string | undefined) => (s ? shortRevision(s) : '');
export const changeHrefOf = (r: Pick<Rec, 'htmlUrl'>) => '/changes/github.com' + new URL(r.htmlUrl).pathname.replace(/\/commit\//, '/');

/** every place of the fleet with its deploy history, oldest first */
function placesOf(state: HomeState): Place[] {
	const out: Place[] = [];
	for (const a of homeModel(state).apps)
		for (const e of a.envs) {
			if (e.state === 'not-deployed') continue;
			const raw = rawAt(e.href) as unknown as { status?: { history?: Hist } } | null;
			const hist = (raw?.status?.history ?? []).map((h) => ({ sha: short(h.version.revision ?? h.version.tag), at: Date.parse(h.timestamp), bake: h.bakeStatus ?? 'Succeeded' })).filter((h) => Number.isFinite(h.at)).sort((x, y) => x.at - y.at);
			out.push({ app: a.app, tier: tierOf(e), label: e.label, hist });
		}
	return out;
}

type Reach = { far: ShipEnv; state: ShipState; at: number; apps: string[]; regions: ShipRow['regions']; rolledBackAt: number | null };

/** where one change got to, from the histories alone */
function reachOf(r: Rec, places: Place[]): Reach | null {
	/* CONTAINMENT (reach.ts, the one rule): a place REACHED the change at the first deploy of ANY build that carries it, the change's own or a newer one (a skipped build counts) */
	const carry = new Set([...(r.containedIn ?? []), r.mergeCommitSha].map(short));
	const own = short(r.mergeCommitSha);
	type Hit = { p: Place; at: number; runs: boolean; moving: boolean; replacedAt: number | null };
	const hits: Hit[] = [];
	for (const p of places) {
		const pr = placeReach(p.hist.map((h) => ({ rev: h.sha, at: h.at, failed: h.bake === 'Failed' })), carry, own);
		if (!pr.reached) continue;
		const last = p.hist[p.hist.length - 1];
		/* the newest deploy runs it even while it still checks or fails (the state words say which); only a newest deploy that no longer carries it has left it */
		const runs = containsBuild(carry, last.sha);
		hits.push({ p, at: pr.at!, runs, moving: runs && pr.firstIdx === p.hist.length - 1 && /deploy|progress|check/i.test(last.bake), replacedAt: runs ? null : pr.leftAt });
	}
	if (!hits.length) return null;
	const apps = [...new Set(hits.map((h) => h.p.app))].sort();
	const prod = hits.filter((h) => h.p.tier === 'prod');
	if (prod.length) {
		const total = new Set(places.filter((p) => p.tier === 'prod' && apps.includes(p.app)).map((p) => `${p.app}@${p.label}`)).size;
		const at = Math.min(...prod.map((h) => h.at));
		if (!prod.some((h) => h.runs)) return { far: 'prod', state: 'rolledback', at, apps, regions: null, rolledBackAt: Math.min(...prod.map((h) => h.replacedAt ?? Infinity).filter(Number.isFinite)) || at };
		const names = [...new Set(prod.filter((h) => h.runs).map((h) => h.p.label))];
		const all = [...new Set(places.filter((p) => p.tier === 'prod' && apps.includes(p.app)).map((p) => p.label))];
		const partial = total > 1 && prod.filter((h) => h.runs).length < total;
		return { far: 'prod', state: prod.some((h) => h.moving) ? 'deploying' : partial ? 'partial' : 'prod', at, apps, regions: partial ? { names, missing: all.filter((x) => !names.includes(x)), of: all.length } : null, rolledBackAt: null };
	}
	const far: ShipEnv = hits.some((h) => h.p.tier === 'staging') ? 'staging' : 'dev';
	const here = hits.filter((h) => h.p.tier === far);
	return { far, state: here.some((h) => h.moving) ? 'deploying' : 'waiting', at: Math.min(...here.map((h) => h.at)), apps, regions: null, rolledBackAt: null };
}

/** TEST HOOK: the mock's histories are shallow for some apps (hours), so a test that needs a long ledger pins where every app's history starts; null unpins. The page never calls it. */
let pinned: number | null = null;
export const pinHistoryStart = (ms: number | null) => { pinned = ms; };

/**
 * WHERE EACH APP'S HISTORY STARTS (ms): per app, the latest of its places' oldest kept deploys. A rollout keeps only its last `versionHistoryLimit`
 * deploys, so a place cannot say what it ran before its oldest kept entry; before the LATEST of an app's, one of its places has forgotten, and
 * "reached prod" could be wrong. It is per app so one busy app does not cut every other app's history short. A place with no history says nothing
 * and is ignored; an app with none has no start (it lists no shipped change). `since` is the EARLIEST of the apps' starts (the chart's left edge),
 * `partial` says the apps differ, so the page can say once that some keep less.
 */
export function historyStarts(places: { app: string; hist: { at: number }[] }[], now: number): { since: number; byApp: Record<string, number>; partial: boolean } {
	const byApp: Record<string, number> = {};
	for (const p of places) {
		if (!p.hist.length) continue;
		const first = Math.min(...p.hist.map((h) => h.at));
		byApp[p.app] = Math.max(byApp[p.app] ?? -Infinity, first);
	}
	const starts = Object.values(byApp);
	return { since: starts.length ? Math.min(...starts) : now, byApp, partial: new Set(starts).size > 1 };
}

/** the ledger's rows (one per change, plus a rollback event per rolled-back change) from the fleet fixture */
export function recordedFromFleet(state: HomeState, now = NOW.getTime()): Recorded {
	const places = placesOf(state);
	const chains = chainsOf(state);
	const items = changes(state).items as TChange[];
	/* the change page opens the item `findChange` picks (rolled-back lands too); the words come from THAT one (R6-UX-3) */
	const pageItems = changes(state, { rolledBackLands: true }).items as TChange[];
	const pageItemOf = (href: string) => { const xs = pageItems.filter((i) => i.changeHref === href); return xs.find((i) => !i.rolledBack) ?? xs[0] ?? null; };
	const itemOf = (r: Rec) => items.find((i) => i.repo === r.repo && i.mergedAt === r.mergedAt) ?? items.find((i) => i.title === r.title && i.repo === r.repo);
	const rows: ShipRow[] = [];
	for (const r of recs()) {
		const d = reachOf(r, places);
		const it = itemOf(r);
		if (!d && !it) continue;
		let far: ShipEnv = d?.far ?? 'dev', st: ShipState = d?.state ?? 'waiting', at = d?.at ?? Date.parse(r.mergedAt);
		let regions = d?.regions ?? null;
		let truth: Truth;
		/* the item the change page opens: the Changes list's own, else `recordChange` (a change that left the list, at the ledger's time, R5-UX-4) */
		const pit = pageItemOf(changeHrefOf(r)) ?? recordItem(r, new Date(at).toISOString(), it?.apps?.length ? it.apps : d?.apps ?? [r.repo]);
		/* the change page's own answer: the furthest env that RUNS it (or holds it), its state word, its apps (R6-UX-1, UX-3) */
		truth = truthOf(pit, state);
		far = truth.far;
		/* R8-DES-3: the app page calls a build off the release line a "Custom build" and never counts it as carrying the change; but when that build IS in a
		   place's deploy history (orders-api dev runs e936e6f, #90's own commit) the ledger must not say "Not deployed" next to the app's Builds and Overview.
		   It says where it runs and "Custom build", the same word the app's Builds prints, and does not count it as reached */
		const customAt = d && !truth.runs && !truth.word && !truth.title && d.far !== 'prod' ? d : null;
		if (customAt) { far = customAt.far; at = customAt.at; }
		/* ROLLBACK TRUTH (R7-UX-1): the change page's own history. A prod rollback of the change there is a rollback here, whether or not a later build
		   carrying it runs in prod again (then the row keeps its current state and says it was rolled back too) */
		const rbs = historyOfChange(pit, state).filter((h) => h.kind === 'rollback' && /prod/i.test(h.place)).map((h) => Date.parse(h.at)).filter(Number.isFinite);
		const rbAt = rbs.length ? Math.max(...rbs) : null;
		const rolled = !!pit.rolledBack || (rbAt !== null && !(truth.far === 'prod' && truth.runs));
		const tend = truth.chain[truth.chain.length - 1];
		st = rolled ? 'rolledback' : customAt ? 'waiting' : !truth.runs ? 'waiting' : truth.moving ? 'deploying' : far === tend ? (truth.partial || truth.appsOf ? 'partial' : 'prod') : 'waiting';
		if (rolled) far = 'prod';
		at = customAt ? at : Date.parse(pit.since ?? '') || at;
		/* RETURNED TO PROD (R8-DES-2): a change that came back after a rollback is placed and timed by its LATEST prod entry (so it sits under a cut
		   after its return and counts in today's in-prod), and keeps its "rolled back" fact in rolledBackAt */
		if (!rolled && rbAt !== null && truth.far === 'prod') {
			const back = historyOfChange(pit, state).filter((h) => h.kind !== 'rollback' && /prod/i.test(h.place)).map((h) => Date.parse(h.at)).filter((t) => Number.isFinite(t) && t > rbAt);
			if (back.length) at = Math.max(...back);
		}
		regions = truth.partial;
		const apps0 = pit?.apps?.length ? pit.apps : it?.apps?.length ? it.apps : d?.apps ?? [];
		const apps = truth.lead && apps0.includes(truth.lead) ? [truth.lead, ...apps0.filter((a) => a !== truth.lead)] : apps0;
		if (!apps.length || !Number.isFinite(at)) continue;
		const pr = r.kind === 'pr' ? (r.number ?? null) : null;
		const sha = r.kind === 'pr' ? null : short(r.mergeCommitSha);
		const base: ShipRow = {
			id: pr ? `${r.repo}#${pr}` : `m:${sha}`, kind: pr ? 'change' : 'manual', pr, sha, title: r.title, repo: r.repo, author: r.author, you: isMe(r.author), apps,
			far, state: st, regions, at, mergedAt: Date.parse(r.mergedAt), href: changeHrefOf(r), rolledBackAt: rbAt ?? (st === 'rolledback' ? (d?.rolledBackAt ?? at) : null),
			chain: truth?.chain ?? chainFor(apps, chains), runs: customAt ? true : truth ? truth.runs && st !== 'rolledback' : st !== 'rolledback', appsOf: truth?.appsOf ?? null,
			...(truth ? { word: st === 'rolledback' ? 'Rolled back' : (truth.word ?? (customAt ? CUSTOM_BUILD : st === 'waiting' && !truth.runs ? NOT_DEPLOYED : null)), wordTitle: truth.title } : {})
		};
		if (!base.chain!.includes(base.far)) base.chain = byRank([...base.chain!, base.far]);
		rows.push(base);
		if (st === 'rolledback') rows.push({ ...base, id: `rb:${base.id}`, kind: 'rollback', pr: null, sha: null, author: null, you: false, apps: [apps[0]], at: base.rolledBackAt ?? at, mergedAt: base.rolledBackAt ?? at });
	}
	/* HISTORY STARTS per app (`historyStarts`): a change is listed only when its lead app's history reaches back to it, so a change older than
	   what the app kept is never invented as shipped. An app with no start (no place has history) lists its changes as they are: not shipped. */
	const hs0 = historyStarts(places, now);
	const byApp: Record<string, number> = pinned !== null ? Object.fromEntries(Object.keys(hs0.byApp).map((a) => [a, pinned!])) : hs0.byApp;
	const since = pinned ?? hs0.since;
	const kept = rows.filter((x) => x.at >= (byApp[x.apps[0]] ?? -Infinity));
	kept.sort((a, b) => b.at - a.at);
	return { rows: kept, since, appSince: byApp, partial: pinned === null && hs0.partial, now, chains };
}

/** a change record the Changes list does not carry (one that landed in production and left the list) as the change page's `TChange`, at the time the ledger has it; null when no place's kept history carries it */
export function recordChange(slug: string, state: HomeState): TChange | null {
	const href = `/changes/${slug.replace(/^\/+|\/+$/g, '')}`;
	const r = recs().find((x) => x.htmlUrl && changeHrefOf(x) === href);
	if (!r) return null;
	/* only a change the ledger lists (a place's kept history carries it) opens; an older feed record is never presented as shipped */
	const row = recordedFromFleet(state).rows.find((x) => x.href === href && x.kind !== 'rollback');
	return row ? recordItem(r, new Date(row.at).toISOString(), row.apps) : null;
}
/** the change page's item for a record the Changes list does not carry: landed in production at `since` */
function recordItem(r: Rec, since: string, apps: string[]): TChange {
	const ref = r.kind === 'pr' ? `#${r.number}` : short(r.mergeCommitSha);
	const href = changeHrefOf(r);
	const item = {
		key: `${r.repo}${ref}`, ref, title: r.title, repo: r.repo, apps, tiers: ['dev', 'staging', 'prod'], who: r.author, mine: isMe(r.author), group: 'landed', glyph: 'arrived',
		fact: 'In prod', where: 'production', reach: 'prod', at: 'prod', since, mergedAt: r.mergedAt, href, action: null, rolledBack: false,
		person: personName(r.author), scope: null, refLabel: ref, prHref: r.kind === 'pr' ? r.htmlUrl : null, tabHref: null, changeHref: href, failure: null, regions: null,
		author: r.author, commitHref: r.kind === 'pr' ? null : r.htmlUrl, prNumber: r.kind === 'pr' ? (r.number ?? null) : null, heldBuild: null, youApprove: false
	};
	return item as unknown as TChange;
}
