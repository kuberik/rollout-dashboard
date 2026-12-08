/**
 * /rollouts r4-r6 shared model (Luka 2026-12-04 12:21: "focus on rollout name / environment ... the searchbar we've built ... simple and flexible so
 * user can find what they need amongst all rollouts"). ONE item per ROLLOUT (a Rollout object: app x environment x place), never per change.
 * Pure composition over rolloutsList (the same rows, state words and ages the current page prints) + the shared filter (rollouts-filter.ts: the
 * QueryBar's own `matches`, so ?q=&state=&env=&ns= mean exactly what they mean on the current page). Nothing is invented:
 *   word    the row's own cause (StrandRow.lead) or the rest sentence ("On the newest", "2 behind", "Rolled back")
 *   spark   7 calendar days of deploys of THIS rollout (dayDeployBuckets over its status.history, the one bucketing every sparkline uses)
 *   change  the change the rollout is moving (title, #PR, person), secondary
 * Order (`byState`): failing, waiting, held, in flight, at rest; inside a state the newest first. `byName` and `byRecent` for the sort switch.
 */
import { approvalWord } from '../state-words';
import { failingRow, rolloutsList, type StrandRow, type RestRow, type GroupKey } from '../rollouts-page';
import { rawAt, ago, shortBuild, type HomeState } from '../data';
import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { environmentOfRollout, rolloutPath, sourceClusterName } from '$lib/source-dashboard';
import { getDisplayVersion } from '$lib/utils';
import { matches, type FilterQuery } from '$lib/components/filter/filter-model';
import { entries, rolloutDefs, entryText, nsOfHref, type Entry, type StateKey } from '../rollouts-filter';
import { dayDeployBuckets } from '$lib/view-models/deploy-buckets';
import { causeText, type Cause } from '$lib/view-models/gate-label';
import { TIERS } from '$lib/view-models/sites-waves';
import type { MarkState } from '../rollout-view';
import type { RowAct } from '../rollouts-page';
import type { Rollout } from '../../../../types';

export type DirMark = MarkState | 'done' | 'rolledback';
export type DirItem = {
	key: string; href: string; name: string; tier: string; /** region / site, '' when the tier is the place */ place: string;
	cluster: string; ns: string; state: StateKey; mark: DirMark; recovered: boolean;
	/** the state word (typed cause for active rows, plain sentence at rest) */ word: Cause | string; /** short detail after the word ('' if none) */ detail: string;
	version: string; age: string; yours: boolean;
	change: { title: string; ref: string | null; person: string | null } | null;
	/** deploys per day, last 7 calendar days, today last */ spark: number[]; act: RowAct | null;
	/** the source row (for components that need the strand / truth attributes) */ src: { kind: 'active'; row: StrandRow } | { kind: 'rest'; row: RestRow };
};
export type DirFacetCount = { state: Record<StateKey, number>; env: { tier: string; n: number }[] };
export type DirPage = { all: DirItem[]; shown: DirItem[]; total: number; counts: DirFacetCount; filtered: boolean; empty: boolean };

const GROUP_STATE: Record<GroupKey, StateKey> = { failing: 'failing', moving: 'progress', waiting: 'waiting', held: 'held' };
export const STATE_RANK: Record<StateKey, number> = { failing: 0, waiting: 1, held: 2, progress: 3, rest: 4 };
export const tierRank = (t: string) => { const i = (TIERS as readonly string[]).indexOf(t); return i < 0 ? 99 : i; };
const seg = (href: string, i: number) => { const p = href.split(/[?#]/)[0]!.split('/').filter(Boolean); return p[0] === 'rollouts' ? (p[i] ?? '') : ''; };
const ageSecs = (a: string): number => { const m = /^(\d+)\s*([smhdw])/.exec(a.trim()); if (!m) return Infinity; return +m[1] * ({ s: 1, m: 60, h: 3600, d: 86400, w: 604800 } as Record<string, number>)[m[2]]; };

/** the region half of a place label ("prod · us-east-1" -> "us-east-1"); '' when the tier is the whole place */
export const regionOf = (tier: string, place: string | null | undefined): string => {
	if (!place) return '';
	const at = place.indexOf(' · ');
	const p = at >= 0 ? place.slice(at + 3) : place;
	return p === tier || /^\d+ regions?$/.test(p) ? '' : p;
};

export function sparkOf(href: string, nowMs: number, days = 7): number[] {
	const raw = rawAt(href) as unknown as Rollout | null;
	return raw ? dayDeployBuckets([raw], days, nowMs).map((b) => b.count) : Array(days).fill(0);
}

function activeItem(r: StrandRow, state: StateKey, nowMs: number): DirItem {
	const ch = r.change ?? null;
	const heldAsk = state === 'waiting' && r.mark === 'held';
	/* the viewer can give it: the row's own flag (data.ts needsYou), the one Home's asks read */
	const mine = !!(r.row as { needsYou?: boolean }).needsYou;
	return {
		key: r.key, href: r.href, name: r.app, tier: r.tier, place: regionOf(r.tier, r.place), cluster: seg(r.href, 1), ns: nsOfHref(r.href),
		/* the mark follows the bucket: a held place that is also an ask files under Waiting (rollouts-page asksOf), so it draws the ask's mark and
		   every Held count equals the held marks it lists */
		state, mark: heldAsk ? 'approval' : r.mark, recovered: !!r.row.failure?.recovered && r.mark === 'failed',
		/* ...and says the ask's one word; the hold is its detail ("Needs your approval  Held by Business hours") */
		word: heldAsk ? approvalWord(mine) : r.lead, detail: heldAsk ? wordText(r.lead).split(' · ')[0]! : (r.detail ?? ''),
		version: r.row.version ?? '', age: r.age, yours: r.yours,
		change: ch?.title ? { title: ch.title, ref: ch.head?.pr ? ch.head.ref : null, person: ch.head?.person ?? null } : null,
		spark: sparkOf(r.href, nowMs), act: r.act ?? null, src: { kind: 'active', row: r }
	};
}
function restItem(r: RestRow, nowMs: number): DirItem {
	return {
		key: r.key, href: r.href, name: r.app, tier: r.tier, place: regionOf(r.tier, r.place), cluster: seg(r.href, 1), ns: nsOfHref(r.href),
		state: 'rest', mark: r.rolledBack ? 'rolledback' : 'done', recovered: false, word: r.sentence.split(' · ')[0] || 'Healthy', detail: '',
		version: r.code, age: r.age, yours: false, change: null, spark: sparkOf(r.href, nowMs), act: null, src: { kind: 'rest', row: r }
	};
}
/** R4-UX-02: the env tier a rollout that no Environment points at is listed under (a neutral, theme-less env chip), never dropped */
export const NO_ENV = 'no env';
/** R4-UX-02 (2026-12-07): a Rollout no Environment record points at has no promotion lane, so the fleet model leaves it out; /rollouts still lists
 *  it (the list is EVERY rollout, and a gate on another row can name it), at rest, under the neutral "no env" tier, with its deployed version */
export function noEnvItems(known: ReadonlySet<string>, nowMs: number): DirItem[] {
	const s = liveSource();
	if (!s) return [];
	const out: DirItem[] = [];
	for (const r of s.rollouts) {
		const ns = r.metadata?.namespace ?? '', name = r.metadata?.name ?? '';
		if (!ns || !name) continue;
		const href = rolloutPath(sourceClusterName(r) || 'local', ns, name);
		if (known.has(href) || environmentOfRollout(s.environments, r)?.spec?.environment) continue;
		const h = r.status?.history?.[0];
		const version = (h?.version ? shortBuild(getDisplayVersion(h.version)) : null) ?? '';
		/* R5-DES-4 / R5-UX-3: no env, so the CLUSTER takes the region's slot: two env-less twins (payments-svc on prod and on staging) differ on the row */
		const row: RestRow = { key: href, app: name, href, place: sourceClusterName(r) || 'local', rep: true, sentence: version ? 'Deployed' : 'Not deployed', code: version, age: ago(h?.timestamp ?? null), tier: NO_ENV };
		out.push({ ...restItem(row, nowMs), word: row.sentence });
	}
	return out;
}
const entryOf = (i: DirItem): Entry => ({ state: i.state, ns: i.ns, tier: i.tier, cluster: i.cluster, name: i.name, version: i.version });

export const byState = (a: DirItem, b: DirItem) => STATE_RANK[a.state] - STATE_RANK[b.state] || ageSecs(a.age) - ageSecs(b.age) || a.name.localeCompare(b.name) || tierRank(a.tier) - tierRank(b.tier);
/** the pipeline order of two tiers: dev, test, staging, prod, then any other tier by its name (Luka 2026-12-05 "dev -> test -> staging -> prod") */
export const byTier = (a: DirItem, b: DirItem) => tierRank(a.tier) - tierRank(b.tier) || a.tier.localeCompare(b.tier);
/** name A-Z, then the pipeline order, then the region, then the key: a total order, so every sort is stable whatever the input order */
export const byName = (a: DirItem, b: DirItem) => a.name.localeCompare(b.name) || byTier(a, b) || a.place.localeCompare(b.place) || a.key.localeCompare(b.key);
export const byRecent = (a: DirItem, b: DirItem) => ageSecs(a.age) - ageSecs(b.age) || byName(a, b);
export type SortKey = 'state' | 'name' | 'recent';
export const SORTS: Record<SortKey, (a: DirItem, b: DirItem) => number> = { state: byState, name: byName, recent: byRecent };

/** every rollout, once: the banner's lead failure + every group row + every place at rest */
export function dirItems(hs: HomeState, nowMs: number): DirItem[] {
	const P = rolloutsList(hs);
	const lead = P.banner ? failingRow(P.banner.row, hs) : null;
	const out: DirItem[] = [];
	const seen = new Set<string>();
	const push = (i: DirItem) => { if (!seen.has(i.key)) { seen.add(i.key); out.push(i); } };
	if (lead) push(activeItem(lead, 'failing', nowMs));
	for (const g of P.groups) for (const r of g.rows) push(activeItem(r, GROUP_STATE[g.key], nowMs));
	for (const r of P.rest) push(restItem(r, nowMs));
	for (const i of noEnvItems(new Set(out.map((x) => x.href)), nowMs)) push(i);
	return out.sort(byState);
}

/** the items a query keeps (the QueryBar's own semantics), sorted; counts are over the whole set so the chips never lie about what a click shows */
export function dirPage(hs: HomeState, nowMs: number, f: FilterQuery, sort: SortKey = 'state'): DirPage {
	const all = dirItems(hs, nowMs);
	const filtered = !!f.q.trim() || f.clauses.some((c) => c.values.length);
	const defs = rolloutDefs(all.map(entryOf));
	const shown = (filtered ? all.filter((i) => matches(entryOf(i), f, defs, entryText)) : [...all]).sort(SORTS[sort]);
	const state = { failing: 0, waiting: 0, held: 0, progress: 0, rest: 0 } as Record<StateKey, number>;
	const env = new Map<string, number>();
	for (const i of all) { state[i.state]++; env.set(i.tier, (env.get(i.tier) ?? 0) + 1); }
	return { all, shown, total: all.length, counts: { state, env: [...env].map(([tier, n]) => ({ tier, n })).sort((a, b) => tierRank(a.tier) - tierRank(b.tier)) }, filtered, empty: !all.length };
}

/** the rows the QueryBar computes its value counts from (the same Entry the current page feeds it) */
export const dirEntries = (P: Parameters<typeof entries>[0]) => entries(P);
export const wordText = (w: Cause | string): string => (typeof w === 'string' ? w : causeText(w));
