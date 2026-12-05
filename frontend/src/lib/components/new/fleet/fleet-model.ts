/**
 * FLEET MODEL: the one place every Fleet surface (map, clusters, health, cluster page, env header) gets its numbers.
 * Role: infrastructure rollup. Which clusters are up and current, which environments run where, in which regions, and how many apps
 * each carries. Pure: takes data, returns data; fleet-source.svelte.ts feeds it from the live queries.
 *
 * TRUTH RULE (SPEC §0.7): per-cluster and per-env counts are folded from the SAME `entries()` that /rollouts filters with
 * (rollouts-filter.ts), so `/rollouts?cluster=X` and `/rollouts?env=Y` show the same figures. One addition: the failing banner's
 * lead row is not in `entries()` (the page draws it above the list and counts it in its own "failing" figure), so it is added
 * to `counts.failing` of its own cluster and env, as the page's rollup does.
 *
 * Facts with no API (versions, Flux, nodes, provider) come only from `facts` (mock `GET /api/fleet/clusters`, PROPOSED); null = omit.
 * hrefs are root-relative: wrap with `href()` from $lib/paths when drawing an anchor.
 */
import { entries, type Entry, type StateKey } from '../rollouts-filter';
import type { RolloutsPage } from '../rollouts-page';
import { dayDeployBuckets } from '$lib/view-models/deploy-buckets';
import { sourceClusterName } from '$lib/source-dashboard';
import { rolloutsFilterHref } from './filter-head';
import type { ClusterError } from '$lib/api/rollouts';
import type { Environment, Rollout } from '../../../../types';

export type Reach = 'ok' | 'slow' | 'unreachable';
export type Worst = 'failing' | 'held' | 'moving' | 'waiting' | 'ok';
export type FleetCounts = { failing: number; held: number; moving: number; waiting: number; rest: number };
export type FleetFacts = { k8s: string; flux: string; fluxSuspended: boolean; kuberik: string; kuberikLatest: string; nodes: number | null; region: string; provider: string; lastContact: string };
export type FleetAttention = { kind: 'unreachable' | 'slow' | 'flux-suspended' | 'controller-behind'; word: string };

export type FleetCluster = {
	name: string;
	role: 'hub' | 'spoke';
	reach: Reach;
	lastSeen: string | null;
	stale: boolean;
	envs: { tier: string; places: number }[];
	regions: string[];
	places: number;
	apps: number;
	counts: FleetCounts;
	/** the app names behind `counts.failing` / `held` / `moving`, sorted (the canvas callout names the first) */
	named: { failing: string[]; held: string[]; moving: string[] };
	/** every app on the cluster once, at its worst state there (failing > held > progress > waiting > rest), worst first then by name */
	appList: { name: string; state: StateKey }[];
	worst: Worst;
	deploys7d: number[];
	failures7d: number[];
	/** the last 24 hours in hourly buckets, oldest first: deploys started, and whether any of them failed (for the card sparkline) */
	hours24: { n: number; failed: boolean }[];
	facts: FleetFacts | null;
	attention: FleetAttention[];
	href: string;
	rolloutsHref: string;
};
export type FleetEnv = { tier: string; clusters: string[]; regions: string[]; places: number; apps: number; counts: FleetCounts; worst: Worst; rolloutsHref: string };
export type Fleet = {
	clusters: FleetCluster[];
	envs: FleetEnv[];
	totals: { clusters: number; up: number; envs: number; apps: number; places: number; deploysPerDay: number[]; failRate7d: number; behind: number };
};

export type FleetInput = {
	/** the /rollouts page model (rolloutsList): its groups and rest are what `entries()` reads */
	page: Pick<RolloutsPage, 'groups' | 'rest'> & { banner?: RolloutsPage['banner'] };
	rollouts: readonly Rollout[];
	environments: readonly Environment[];
	/** /api/rollouts `clusters`: the first entry is the hub */
	clusters: readonly { name: string }[];
	clusterErrors?: readonly ClusterError[];
	/** the mock-only GET /api/fleet/clusters body; null when it 404s */
	facts?: readonly ({ name: string } & FleetFacts)[] | null;
	now: Date;
};

const TIER_ORDER = ['dev', 'test', 'staging', 'prod'];
const tierRank = (t: string) => { const i = TIER_ORDER.indexOf(t); return i < 0 ? TIER_ORDER.length : i; };
const byTier = (a: string, b: string) => tierRank(a) - tierRank(b) || a.localeCompare(b);
const STATE_TO_COUNT: Record<StateKey, keyof FleetCounts> = { failing: 'failing', held: 'held', progress: 'moving', waiting: 'waiting', rest: 'rest' };
const emptyCounts = (): FleetCounts => ({ failing: 0, held: 0, moving: 0, waiting: 0, rest: 0 });

export const worstOf = (c: FleetCounts): Worst => (c.failing ? 'failing' : c.held ? 'held' : c.moving ? 'moving' : c.waiting ? 'waiting' : 'ok');

/** the Environment's site, keyed by the place it describes (cluster / namespace / rollout name) */
function siteIndex(envs: readonly Environment[]): Map<string, string> {
	const m = new Map<string, string>();
	for (const e of envs) {
		const rn = e.spec?.rolloutRef?.name;
		const site = (e.status as { wave?: { site?: string } } | undefined)?.wave?.site;
		if (rn && site && site !== 'default') m.set(`${sourceClusterName(e as never)}/${e.metadata?.namespace}/${rn}`, site);
	}
	return m;
}
/** an entry's rollout path is /rollouts/<cluster>/<ns>/<name>; entries carry cluster and ns, and `name` is the app, which is the rollout name in every fixture */
const placeKey = (e: Pick<Entry, 'cluster' | 'ns' | 'name'>) => `${e.cluster}/${e.ns}/${e.name}`;

export function fleetModel(inp: FleetInput): Fleet {
	const hub = inp.clusters[0]?.name ?? '';
	const nowMs = inp.now.getTime();
	const sites = siteIndex(inp.environments);
	const errByName = new Map((inp.clusterErrors ?? []).map((e) => [e.name, e]));
	const factsByName = new Map((inp.facts ?? []).map((f) => [f.name, f]));

	const rows: Entry[] = entries(inp.page);
	/* the banner's lead is the one failing row `entries()` leaves out (see TRUTH RULE) */
	const lead = inp.page.banner?.row;
	const leadHref = inp.page.banner?.openHref ?? '';
	const leadParts = leadHref.split(/[?#]/)[0]!.split('/').filter(Boolean);
	const leadAt = lead && leadParts[0] === 'rollouts' ? { cluster: leadParts[1] ?? '', tier: lead.tier ?? '', ns: leadParts[2] ?? '', name: leadParts[3] ?? '' } : null;

	const fold = (es: Entry[], extraFailing: boolean) => {
		const counts = emptyCounts();
		for (const e of es) counts[STATE_TO_COUNT[e.state]]++;
		if (extraFailing) counts.failing++;
		return counts;
	};
	const siteOf = (e: Pick<Entry, 'cluster' | 'ns' | 'name'>) => sites.get(placeKey(e)) ?? null;
	const regionsOf = (es: Pick<Entry, 'cluster' | 'ns' | 'name'>[]) => [...new Set(es.map(siteOf).filter((s): s is string => !!s))].sort();

	const rolloutCluster = (r: Rollout) => sourceClusterName(r as never) || hub;
	const failedOnly = (rs: readonly Rollout[]): Rollout[] =>
		rs.map((r) => ({ ...r, status: { ...r.status, history: (r.status?.history ?? []).filter((h) => h.bakeStatus === 'Failed') } }) as Rollout);
	const hours24 = (rs: readonly Rollout[]) => {
		const out = Array.from({ length: 24 }, () => ({ n: 0, failed: false }));
		for (const r of rs) for (const h of r.status?.history ?? []) {
			if (!h.timestamp) continue;
			const ago = Math.floor((nowMs - new Date(h.timestamp).getTime()) / 3_600_000);
			if (ago < 0 || ago > 23) continue;
			const b = out[23 - ago]!;
			b.n++;
			if (h.bakeStatus === 'Failed') b.failed = true;
		}
		return out;
	};
	const series = (rs: readonly Rollout[]) => ({
		deploys7d: dayDeployBuckets(rs as Rollout[], 7, nowMs).map((b) => b.count),
		failures7d: dayDeployBuckets(failedOnly(rs), 7, nowMs).map((b) => b.count)
	});

	const clusters: FleetCluster[] = inp.clusters.map((c, i) => {
		const es = rows.filter((e) => e.cluster === c.name);
		const leadHere = !!leadAt && leadAt.cluster === c.name;
		const counts = fold(es, leadHere);
		const err = errByName.get(c.name);
		const reach: Reach = err ? (err.reason === 'slow' ? 'slow' : 'unreachable') : 'ok';
		const facts = factsByName.get(c.name) ?? null;
		const tiers = new Map<string, number>();
		for (const e of es) tiers.set(e.tier, (tiers.get(e.tier) ?? 0) + 1);
		if (leadHere && leadAt!.tier) tiers.set(leadAt!.tier, (tiers.get(leadAt!.tier) ?? 0) + 1);
		const attention: FleetAttention[] = [];
		if (reach === 'unreachable') attention.push({ kind: 'unreachable', word: 'Unreachable' });
		if (reach === 'slow') attention.push({ kind: 'slow', word: 'Slow' });
		if (facts?.fluxSuspended) attention.push({ kind: 'flux-suspended', word: 'Flux suspended' });
		if (facts && facts.kuberik !== facts.kuberikLatest) attention.push({ kind: 'controller-behind', word: 'Behind' });
		const ownRollouts = inp.rollouts.filter((r) => rolloutCluster(r) === c.name);
		const namesIn = (st: StateKey) => [...new Set(es.filter((e) => e.state === st).map((e) => e.name))].sort();
		const RANKS: StateKey[] = ['failing', 'held', 'progress', 'waiting', 'rest'];
		const worstApp = new Map<string, StateKey>();
		for (const e of es) { const w = worstApp.get(e.name); if (!w || RANKS.indexOf(e.state) < RANKS.indexOf(w)) worstApp.set(e.name, e.state); }
		if (leadHere) worstApp.set(leadAt!.name, 'failing');
		const appList = [...worstApp].map(([name, state]) => ({ name, state })).sort((a, b) => RANKS.indexOf(a.state) - RANKS.indexOf(b.state) || a.name.localeCompare(b.name));
		const named = { failing: [...new Set([...namesIn('failing'), ...(leadHere ? [leadAt!.name] : [])])].sort(), held: namesIn('held'), moving: namesIn('progress') };
		return {
			name: c.name,
			role: i === 0 ? 'hub' : 'spoke',
			reach,
			lastSeen: err?.stale ? (err.lastSeen ?? null) : (facts?.lastContact || null),
			stale: !!err?.stale,
			envs: [...tiers].map(([tier, places]) => ({ tier, places })).sort((a, b) => byTier(a.tier, b.tier)),
			regions: regionsOf(es),
			places: es.length + (leadHere ? 1 : 0),
			apps: new Set([...es.map((e) => e.name), ...(leadHere ? [leadAt!.name] : [])]).size,
			counts,
			named,
			appList,
			worst: worstOf(counts),
			...series(ownRollouts),
			hours24: hours24(ownRollouts),
			facts,
			attention,
			href: rolloutsFilterHref('cluster', c.name),
			rolloutsHref: rolloutsFilterHref('cluster', c.name)
		};
	});

	const tierNames = [...new Set([...rows.map((e) => e.tier), ...(leadAt?.tier ? [leadAt.tier] : [])])].filter(Boolean).sort(byTier);
	const envs: FleetEnv[] = tierNames.map((tier) => {
		const es = rows.filter((e) => e.tier === tier);
		const leadHere = !!leadAt && leadAt.tier === tier;
		const counts = fold(es, leadHere);
		return {
			tier,
			clusters: clusters.filter((c) => c.envs.some((x) => x.tier === tier)).map((c) => c.name),
			regions: regionsOf(es),
			places: es.length + (leadHere ? 1 : 0),
			apps: new Set([...es.map((e) => e.name), ...(leadHere ? [leadAt!.name] : [])]).size,
			counts,
			worst: worstOf(counts),
			rolloutsHref: rolloutsFilterHref('env', tier)
		};
	});

	const all = series(inp.rollouts);
	const nDeploys = all.deploys7d.reduce((a, b) => a + b, 0);
	const nFail = all.failures7d.reduce((a, b) => a + b, 0);
	return {
		clusters,
		envs,
		totals: {
			clusters: clusters.length,
			up: clusters.filter((c) => c.reach === 'ok').length,
			envs: envs.length,
			apps: new Set([...rows.map((e) => e.name), ...(leadAt ? [leadAt.name] : [])]).size,
			places: rows.length + (leadAt ? 1 : 0),
			deploysPerDay: all.deploys7d,
			failRate7d: nDeploys ? nFail / nDeploys : 0,
			behind: clusters.filter((c) => c.attention.some((a) => a.kind === 'controller-behind')).length
		}
	};
}

/**
 * THE ONE CLUSTER STATE WORD (designer, round 1 truth fix). Every Fleet surface (v1/v2/v3, the cluster page, the env header) names a
 * cluster's state with this word and this tone, so no two surfaces disagree. It is the cluster's INFRA state: the first attention item
 * (Unreachable > Slow > Flux suspended > Behind), else "Healthy". App states on the cluster (failing/held) are counts, never this word.
 * tone: 'bad' = unreachable (the only solid red), 'held' = slow / flux suspended / behind (amber), 'ok' = healthy (spends no hue).
 */
export type ClusterTone = 'bad' | 'held' | 'ok';
export const clusterWord = (c: Pick<FleetCluster, 'attention'>): string => c.attention[0]?.word ?? 'Healthy';
export const clusterTone = (c: Pick<FleetCluster, 'attention'>): ClusterTone =>
	!c.attention.length ? 'ok' : c.attention[0].kind === 'unreachable' ? 'bad' : 'held';
