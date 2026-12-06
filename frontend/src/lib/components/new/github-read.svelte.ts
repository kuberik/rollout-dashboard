/**
 * Synchronous reads of GitHub answers for the view-model layer (data.ts is pure and sync; the answers are not).
 * With no live source (unit tests) the demo GitHub universe answers in place. With one, the first ask returns null and starts the real
 * request (`GET /api/...`, the same routes the tabs call), the answer lands in a cache and bumps a reactive tick, so every derivation that
 * asked re-runs and fills in. A null is "not known yet / not available", never an invented value.
 */
import { apiPath } from '$lib/api/urls';
import { githubAskHeld } from '$lib/api/github-gate.svelte';
import { respondGithub } from '$lib/demo/github-data';
import { respondHomeIncident, type HomeFixture } from '$lib/demo/home-incident';
import fixture from '$lib/view-models/home/fixtures/incident-input.json';
import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { isImmutableGithubKey, NOT_FOUND_MAX_AGE_MS, readPersisted, writeNotFound, writePersisted } from '$lib/api/github-persist';

const cache = new Map<string, unknown>();
const asked = new Set<string>();
/** remembered answers that must be asked again once the gate opens */
const stale = new Set<string>();
let tick = $state(0);
/**
 * ONE tick per BURST of answers, not one per answer. `tick` is read by every derivation that asked (the Changes page's whole classification, the
 * plumb line, Rollouts, Home ...), so bumping it per answer re-runs all of them per answer. A fleet with many places asks one range + one commit
 * lookup per release in a single pass (home-incident: 49 asks), the answers land one by one, and each bump re-ran a ~1 s page derivation:
 * O(answers x page cost), a minute of a frozen main thread (/changes, /revisions never painted). The answers are cached as they land; the tick that
 * makes derivations re-read the cache is THROTTLED (at most one bump per window, the first answer starts the timer), so a burst costs a couple of re-runs
 * however many answers it carries. Answers that land during a slow re-run merge into the next bump; answers further apart than the window each still
 * cost one re-run, so the page derivation's own cost (about 1 s on the incident fixture) stays the next thing to cut.
 */
export const TICK_COALESCE_MS = 120;
let tickTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleTick(): void {
	if (tickTimer !== null) return;
	tickTimer = setTimeout(() => { tickTimer = null; tick++; }, TICK_COALESCE_MS);
}

/**
 * AT MOST GITHUB_CONCURRENCY OF THESE IN FLIGHT. Home asks ~90-150 ranges in one pass; over the dev proxy (HTTP/1.1, six connections a host)
 * fired all at once they took every connection, and the next page's own /api request queued behind them: Home -> Apps waited on GitHub. The
 * rest wait here, NEWEST FIRST, so after a navigation the new page's asks jump the queue left by the old one, and the browser always has
 * connections free for everything else.
 */
export const GITHUB_CONCURRENCY = 3;
let inFlight = 0;
const waiting: (() => void)[] = [];
/** the answer, or `NOT_FOUND` for a 404 (a fact worth remembering), or null for anything else (unreachable, rate limited: ask again next time) */
const NOT_FOUND = Symbol('not found');
function queuedFetch(key: string): Promise<unknown> {
	return new Promise<void>((go) => { if (inFlight < GITHUB_CONCURRENCY) { inFlight++; go(); } else waiting.push(() => { inFlight++; go(); }); })
		.then(() => fetch(key).then((r) => (r.ok ? r.json() : r.status === 404 ? NOT_FOUND : null)).catch(() => null))
		.finally(() => { inFlight--; waiting.pop()?.(); });
}

export function githubJson<T = unknown>(path: string, params: Record<string, string> = {}): T | null {
	const q = new URLSearchParams(params);
	const key = q.size ? `${path}?${q}` : path;
	if (!liveSource()) {
		try { const b = respondGithub('GET', path.replace(/^\/api\/clusters\/[^/]+(?=\/)/, '/api'), q)?.body; return b ? (JSON.parse(b) as T) : null; } catch { return null; }
	}
	void tick;
	if (!cache.has(key)) {
		/* an answer from an earlier visit paints at once; a mutable one older than REVALIDATE_AFTER_MS is asked again behind it */
		const kept = readPersisted(key);
		if (kept !== undefined) {
			cache.set(key, kept.v);
			const age = Date.now() - kept.t;
			if (kept.nf ? age >= NOT_FOUND_MAX_AGE_MS : !isImmutableGithubKey(key) && age >= REVALIDATE_AFTER_MS) stale.add(key);
		}
	}
	if (cache.has(key) && !stale.has(key)) return cache.get(key) as T | null; /* an answer already read survives a held gate */
	if (githubAskHeld()) return (cache.get(key) as T | undefined) ?? null; /* the one gate stops NEW asks: not connected (or not yet known) */
	if (!asked.has(key)) {
		asked.add(key);
		stale.delete(key);
		queuedFetch(key).then((j) => {
			if (j === NOT_FOUND) {
				writeNotFound(key);
				if (cache.get(key) == null) { cache.set(key, null); scheduleTick(); }
				return;
			}
			/* a failed revalidation keeps the remembered answer rather than blanking it */
			if (j === null && cache.get(key) != null) return;
			cache.set(key, j);
			writePersisted(key, j);
			scheduleTick();
		});
	}
	return (cache.get(key) as T | undefined) ?? null;
}
/** a remembered mutable answer (a PR record, a branch range) younger than this is used as is; older, it is asked again in the background */
export const REVALIDATE_AFTER_MS = 5 * 60_000;
/** forget what was read (a refetch of the fleet may have new builds) */
export function forgetGithubReads(): void { cache.clear(); asked.clear(); stale.clear(); tick++; }

/** the commits route for a rollout: cluster-aware (`/api/clusters/<c>/rollouts/..`), same builder as every other fetch */
export const rangeUrl = (ns: string, name: string, cluster?: string | null): string => apiPath(cluster, `/rollouts/${ns}/${name}/commits`);

type Range = { commits?: { sha: string; message: string; author?: string; commitDate?: string; url?: string }[]; additions?: number; deletions?: number; changedFiles?: number };
/** the commit range the tabs read (`GET /api/rollouts/:ns/:name/commits?base&head`); with no live source the home-incident router (it re-headlines a range the demo universe can only answer with "Release commit for build X") then the demo universe */
export function rangeJson(ns: string, name: string, base: string, head: string, cluster?: string | null): Range | null {
	const path = `/api/rollouts/${ns}/${name}/commits`;
	/* the hub only knows its own rollouts at the bare path: a spoke's rollout is asked for through its cluster (QA2 #1) */
	if (liveSource()) return githubJson<Range>(rangeUrl(ns, name, cluster), { base, head });
	try {
		const q = new URLSearchParams({ base, head });
		const res = respondHomeIncident('GET', `${path}?${q}`, fixture as unknown as HomeFixture) ?? respondGithub('GET', path, q);
		return JSON.parse(res?.body ?? '{}') as Range;
	} catch { return null; }
}
/** a PR's own record (files, containment) */
export const pullJson = <T = { additions?: number; deletions?: number; changedFiles?: number; containedIn?: string[] }>(owner: string, repo: string, n: number | string): T | null =>
	githubJson<T>(`/api/github/pulls/${owner}/${repo}/${n}`);
