/**
 * DEEP DEPLOY TIMES FOR THE MOCK FLEET. ROLE: a real rollout keeps its last `versionHistoryLimit` (10) deploys, spread over weeks. Several mock
 * apps stamped every deploy of a 20-to-30-day-old ladder inside the last day, so a change merged weeks ago "deployed" hours ago and the
 * History pages had nothing to list. This moves the OLDER entries of a short-span rollout (the head and the build before it keep their times,
 * every state the pages show reads them) to when their change merged plus the tier's lag (dev 1h, test 3h, staging 6h, prod 20h, a few
 * minutes more per place), so promotions go dev, staging, prod and every deploy follows its merge (github-data.merge-order.test.ts). Builds
 * and entry counts are untouched: the ladders are the apps' whole build history, so this adds depth in time, not in builds. Pure and
 * deterministic (a hash of the place and build).
 */
import { ladderOf, respondGithub } from './github-data';

type Entry = { version?: { tag?: string; version?: string; revision?: string }; timestamp: string; bakeStatus?: string; [k: string]: unknown };
type RolloutLike = { metadata?: { name?: string; labels?: Record<string, string> }; status?: { history?: Entry[] } };

const HOUR = 3_600_000, MIN = 60_000;
const LAG: Record<string, number> = { dev: 1, test: 3, staging: 6, prod: 20 };
const hash = (s: string) => s.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const short = (s: string | undefined) => (s ?? '').slice(0, 7);

let mergedAt: Map<string, number> | null = null;
/** merge time of each build's change, by short sha, from the mock GitHub universe */
function merges(): Map<string, number> {
	if (mergedAt) return mergedAt;
	mergedAt = new Map();
	const res = respondGithub('GET', '/api/github/changes', new URLSearchParams('days=365'));
	const cs = (JSON.parse(res?.body ?? '{}').changes ?? []) as { mergeCommitSha: string; mergedAt: string }[];
	for (const c of cs) mergedAt.set(short(c.mergeCommitSha), Date.parse(c.mergedAt));
	return mergedAt;
}
/** the next call re-reads the universe (the extra apps register later than module load) */
export const resetHistoryDepth = () => { mergedAt = null; };

/** the version string of an older tag: the oldest entry's, with its trailing build number swapped for this tag's ("5.7.1-61" for m-61 gives "5.7.1-60" for m-60); a tag-named version stays the tag */
function versionOf(oldest: Entry, tag: string): string {
	const v = oldest.version?.version ?? tag;
	if (v === oldest.version?.tag) return tag;
	const from = /(\d+)$/.exec(oldest.version?.tag ?? '')?.[1], to = /(\d+)$/.exec(tag)?.[1];
	return from && to && v.endsWith(from) ? v.slice(0, -from.length) + to : tag;
}

export function deepenHistory<T>(rollout: T): T {
	const r = rollout as unknown as RolloutLike;
	const hist = r.status?.history;
	const name = r.metadata?.name;
	const fx = name ? ladderOf(name) : null;
	if (!hist || hist.length < 3 || !fx) return rollout;
	const span = Date.parse(hist[0].timestamp) - Date.parse(hist[hist.length - 1].timestamp);
	if (span > 7 * 24 * HOUR) return rollout;
	const tier = r.metadata?.labels?.environment ?? 'prod';
	const lag = (LAG[tier] ?? LAG.prod) * HOUR;
	const m = merges();
	/* the head and the build before it keep their times (every state the pages show reads them); older entries move to when their change merged plus the tier's lag,
	   never later than the entry after them, so a place's history only ever gets longer in time */
	let ceil = Date.parse(hist[1].timestamp) - 5 * MIN;
	for (let i = 2; i < hist.length; i++) {
		const e = hist[i];
		const tag = e.version?.tag;
		const merged = tag === undefined ? undefined : m.get(short(fx.revision(tag)));
		if (merged === undefined) { ceil = Math.min(ceil, Date.parse(e.timestamp)) - 5 * MIN; continue; }
		const at = Math.min(merged + lag + (hash(`${name}/${tier}/${tag}`) % 47) * MIN, ceil);
		if (at <= merged) continue;
		const move = at - Date.parse(e.timestamp);
		e.timestamp = new Date(at).toISOString();
		for (const k of ['bakeStartTime', 'bakeEndTime'] as const) if (typeof e[k] === 'string') e[k] = new Date(Date.parse(e[k] as string) + move).toISOString();
		ceil = at - 5 * MIN;
	}
	return rollout;
}
