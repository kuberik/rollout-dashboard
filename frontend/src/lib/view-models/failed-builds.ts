/**
 * THE ONE "A FAILED BUILD IS NOT COMING" COUNT RULE (batch4 #1), a thin wrapper over `failedHereVerdict` (deploy-risk.ts: a build's MOST RECENT
 * attempt in this place failed; a retry that later passed is clean). It governs the COUNTS only: arriving, inbound, behind and waiting. The
 * controller keeps a failed build as a release candidate, and clearing a pin or deploying it again really redeploys it, so
 * `promotionCandidates`, ClearPinModal, auto-deploy and the rollout detail's "failed here" row do NOT read this.
 * `waveRevs` = the short shas an Environment's own `bake failed on <rev>` blocker names (the wave chain, batch4 #3b).
 */
import type { Environment } from '../../types';
import { failedHereVerdict, shaNamesBuild, type BuildRef } from './deploy-risk';
import { availableReleases, releaseCandidates } from '$lib/releases/registry.svelte';
import { newerReleaseCount } from './promotion';
import { buildTopology, deployNameOf, siteNodeOf, upstreamOf, waveReady, type AppTopology, type SiteNode } from './sites-waves';

type Hist = { bakeStatus?: string | null; timestamp?: string | null; version?: BuildRef | null };
type Status = { history?: readonly Hist[] | null } | null | undefined;
type RolloutLike = { metadata?: { name?: string; namespace?: string } | null; status?: Status };

/** true when `build` failed its latest attempt in the place whose status is `st`, or a wave blocker names its revision */
export function failedHere(st: Status, build: BuildRef | null | undefined, waveRevs: readonly string[] = []): boolean {
	if (!build) return false;
	if (waveRevs.some((r) => shaNamesBuild(r, build))) return true;
	return failedHereVerdict({ status: st } as never, build).kind === 'failed';
}

/** `xs` (release candidates / available releases) minus the builds that failed here: what every count reads */
export function liveOf<T extends BuildRef>(st: Status, xs: readonly T[], waveRevs: readonly string[] = []): T[] {
	return xs.filter((x) => !failedHere(st, x, waveRevs));
}

/** the fleet lists a place's wave chain lives in: always the caller's (a route's list query, or the source it reads); no fleet means no subtraction */
export type Fleet = { environments?: readonly Environment[] | null; rollouts?: readonly unknown[] | null };

/** a build whose bake failed upstream in a place's wave chain; `rolledBack` = the failing site has since replaced it (failedHereVerdict.rolledBackAt) */
export type WaveFailure = { rev: string; rolledBack: boolean };

/* changes-why perf: `list.find((x) => ns && name match)` per rollout over the whole fleet list (O(R^2)); the FIRST match by (namespace, name) through an index built once per list */
const NSNAME = new WeakMap<object, Map<string, unknown>>();
function firstByNsName<T>(list: readonly T[], tag: string, ns: (x: T) => string | undefined, name: (x: T) => string | undefined): (n: string | undefined, nm: string | undefined) => T | undefined {
	let byTag = NSNAME.get(list) as Map<string, Map<string, T>> | undefined;
	if (!byTag) NSNAME.set(list, (byTag = new Map()));
	let idx = byTag.get(tag);
	if (!idx) {
		byTag.set(tag, (idx = new Map()));
		for (const x of list) { const k = `${ns(x)}\u0000${name(x)}`; if (!idx.has(k)) idx.set(k, x); }
	}
	const m = idx;
	return (n, nm) => m.get(`${n}\u0000${nm}`);
}

const TOPOS = new WeakMap<readonly Environment[], ReturnType<typeof buildTopology>>();
const topologyOf = (all: readonly Environment[]): ReturnType<typeof buildTopology> => {
	let t = TOPOS.get(all);
	if (!t) TOPOS.set(all, (t = buildTopology(all as Environment[])));
	return t;
};

/**
 * batch4 #3b: a build whose bake FAILED upstream in the wave chain is not a candidate for the places that wave holds. The wave-2 leader's
 * Environment blocker reads WaitingFor/Bake/<site>/<revision> (the controller sets `outcome: Failed` only on followers), so the failure is
 * resolved from the blocking SITE's own history with the one rule (failedHereVerdict): that site's latest attempt at the revision failed.
 * A site this dashboard cannot see falls back to the blocker's outcome. The chain is walked from a place to its leader and to the wave(s)
 * before it, for every place that is not ready, so a wave-3 leader with no member blocker of its own still reads what failed in wave 1.
 * `envs` / `rollouts` are EXPLICIT (a route's fleet list): there is no hidden registry, no fleet means no subtraction.
 * batch4 #3c: `rolledBack` says the failing site has since replaced the build (failedHereVerdict.rolledBackAt): it then holds nobody.
 */
export function waveFailures(rollout: RolloutLike | null | undefined, fleet?: Fleet | null): WaveFailure[] {
	/* no hidden registry: the fleet is the caller's; without one there is no wave chain to read and nothing is subtracted */
	const all = (fleet?.environments ?? []) as Environment[];
	const ros = (fleet?.rollouts ?? []) as readonly RolloutLike[];
	const name = rollout?.metadata?.name, ns = rollout?.metadata?.namespace;
	if (!name || !ns || !all.length) return [];
	const env = firstByNsName(all, 'env', (e) => e.metadata?.namespace, (e) => e.spec?.rolloutRef?.name)(ns, name);
	const roBy = firstByNsName(ros, 'ro', (r) => r.metadata?.namespace ?? undefined, (r) => r.metadata?.name ?? undefined);
	if (!env) return [];
	const topo = topologyOf(all).get(deployNameOf(env));
	const out = new Map<string, boolean>();
	const seen = new Set<unknown>();
	/** what the blocking site's own history says about the revision: failed (and whether it has been replaced), or unknown when that site is not visible */
	const siteSays = (tier: string, site: string, rev: string): { failed: boolean; rolledBack: boolean } | null => {
		const node = topo?.tiers.find((t) => t.tier === tier)?.waves.flatMap((w) => w.sites).find((s) => s.site === site);
		const ref = node?.env?.spec?.rolloutRef?.name;
		const ro = ref ? roBy(node!.env!.metadata?.namespace, ref) : null;
		if (!ro) return null;
		const entry = ro.status?.history?.find((h) => shaNamesBuild(rev, h?.version));
		if (!entry?.version) return { failed: false, rolledBack: false };
		const v = failedHereVerdict(ro as never, entry.version);
		return { failed: v.kind === 'failed', rolledBack: v.kind === 'failed' && v.rolledBackAt != null };
	};
	const walk = (e: Environment, node: SiteNode | undefined, depth: number): void => {
		if (depth > 6 || seen.has(e)) return;
		seen.add(e);
		const w = waveReady(e), b = w.blocker;
		if (b && b.kind === 'member' && b.what === 'bake' && b.rev) {
			const says = siteSays(b.tier, b.site, b.rev) ?? { failed: b.outcome === 'failed', rolledBack: false };
			if (says.failed) out.set(b.rev, (out.get(b.rev) ?? true) && says.rolledBack);
		}
		if (!node || !topo || w.ready === true) return;
		/* a follower waits on its leader, a leader on the wave before it: whatever failed there failed for this place too */
		for (const up of upstreamOf(topo, node)) if (up.env && up.tier === node.tier) walk(up.env, up, depth + 1);
	};
	walk(env, siteNodeOf(topo as AppTopology | undefined, env), 0);
	/* batch4 #3d: the controller CLEARS the leader's blocker once the failing site rolls back, so the blocker alone forgets the failure. Every site of
	   an EARLIER wave in this tier keeps its own history: a build whose latest attempt there failed is a failed upstream build for this place too
	   (rolledBack once that site no longer runs it). */
	const me = siteNodeOf(topo as AppTopology | undefined, env);
	/* batch4 #3d (same wave): a FOLLOWER waits on its own wave's leader, and a build the leader is STILL running failed (latest attempt, not replaced) is a
	   failed upstream build for it too. A leader that already rolled back holds nobody, so only its ACTIVE failure counts (the same failedHereVerdict rule). */
	const sites = !topo || !me ? [] : [
		...(topo.tiers.find((t) => t.tier === me.tier)?.waves.filter((w) => w.wave < me.wave).flatMap((w) => w.sites) ?? []).map((site) => ({ site, activeOnly: false })),
		...(me.isLeader ? [] : upstreamOf(topo, me).filter((u) => u.tier === me.tier).map((site) => ({ site, activeOnly: true })))
	];
	for (const { site, activeOnly } of sites) {
		const ref = site.env?.spec?.rolloutRef?.name;
		const ro = ref ? roBy(site.env!.metadata?.namespace, ref) : null;
		for (const h of ro?.status?.history ?? []) {
			const rev = h?.version?.revision;
			if (!rev || h.bakeStatus !== 'Failed') continue;
			const v = failedHereVerdict(ro as never, h.version!);
			if (v.kind !== 'failed' || (activeOnly && v.rolledBackAt != null)) continue;
			const key = [...out.keys()].find((k) => rev.startsWith(k) || k.startsWith(rev)) ?? rev; /* the blocker names a short sha: one revision, one entry */
			out.set(key, (out.get(key) ?? true) && v.rolledBackAt != null);
		}
	}
	return [...out].map(([rev, rolledBack]) => ({ rev, rolledBack }));
}
/** the revisions that failed upstream, rolled back from or not: a COUNT (behind / arriving / waiting) never reads them */
export const waveFailedRevisions = (r: RolloutLike | null | undefined, fleet?: Fleet | null): string[] => waveFailures(r, fleet).map((f) => f.rev);
/** the revisions that failed upstream and whose failing site still RUNS them: only these hold the wave (a rolled-back failure holds nobody) */
export const waveBlockingRevisions = (r: RolloutLike | null | undefined, fleet?: Fleet | null): string[] => waveFailures(r, fleet).filter((f) => !f.rolledBack).map((f) => f.rev);

/** a place's candidates minus what failed here or upstream in its wave chain: THE list behind every "behind" / "arriving" / "waiting" count */
export function liveForPlace<T extends BuildRef>(rollout: RolloutLike | null | undefined, xs: readonly T[], fleet?: Fleet | null): T[] {
	return liveOf(rollout?.status, xs, waveFailedRevisions(rollout, fleet));
}

/**
 * THE ONE "HOW MANY BUILDS BEHIND" COUNT (batch4 #3d). `newerReleaseCount` (promotion.ts: the controller's own count, validated against
 * availableReleases) minus the builds in THAT SAME list that failed here or upstream in the wave chain. The list is `releaseCandidates`, or, when the
 * payload omits it (omitempty), the newest `n` entries of `availableReleases`, the very slice newerReleaseCount counted. behindOfStatus (header,
 * History, tiles) delegates here, so the header, the strip and the rank cannot drift. null stays null.
 */
export function newerReleaseCountLive(rollout: (RolloutLike & { status?: unknown }) | null | undefined, fleet?: Fleet | null): number | null {
	const n = newerReleaseCount(rollout as never);
	if (n === null || !n) return n;
	/* both lists come through the catalogue accessors (ReleaseSlices plus status.candidates) */
	const cands = releaseCandidates(rollout as never) as BuildRef[] | undefined;
	const counted = Array.isArray(cands) ? cands : ((availableReleases(rollout as never) ?? []) as BuildRef[]).slice(-n);
	return Math.max(0, n - (counted.length - liveForPlace(rollout, counted, fleet).length));
}
