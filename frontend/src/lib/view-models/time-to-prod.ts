/**
 * TIME TO PROD: where the time between "ready to merge" and "healthy in the first prod region" went, as a waterfall of stages
 * (owner decision 2026-12-16: the metric is READY -> PROD, its one name is TTP_PHRASE).
 *
 * MEASURED, NEVER MODELLED. Every instant is one GitHub or the Rollout history recorded: the PR's readyAt (merge queue, auto-merge or
 * approval; the backend reads it from the issue timeline), its merge, the release's created, and per place the deploy Timestamp,
 * BakeStartTime (every health check healthy) and BakeEndTime (the bake finished). A stage that cannot be evidenced is left out, not guessed.
 *
 * STAGES, in the order a change lives them (one row each, one time axis from ready):
 *   merge     ready -> merged. Absent when ready IS the merge (no approval, no queue) or readyAt is not known.
 *   release   merged -> the build's release exists.
 *   env       one per tier the change reached before prod (dev, staging, ...): from its first deploy there to the next tier's first
 *             deploy. The HATCHED tail is the WAIT: this tier's bake ended (BakeEndTime) and the next tier had not started (gates,
 *             dependencies, an approval). Recoverable from history after it cleared, but its cause is not: a past wait is neutral
 *             ("waiting"); only a hold still active names its kind (approval: a person; held: a rule or a dependency).
 *   prod      the first prod deploy -> the first time prod was healthy (BakeStartTime). A bar with a duration, never a tick.
 *
 * Why BakeStartTime and not BakeEndTime: the controller sets it when every health check reads healthy after the deploy, which is the
 * moment users have the change. The bake that follows is a soak the team chose (minutes to hours); counting it would make the metric
 * about the soak policy, and an in-flight prod would read "not reached" for the whole bake. Same end on the change, app and Home.
 *
 * The bars TILE: a stage starts where the one before it ended (the hand-off from "release exists" to the first deploy is the first
 * deploy's stage), so the row values add up to the rollup. An app's card is its MEDIAN change, drawn as it was (no per-stage medians).
 */

import { span } from '$lib/components/new/change-view';

export type ReadySource = 'merge_queue' | 'auto_merge' | 'approval';
/** a place waiting on the change right now, and what holds it */
export type TtpHold = { tier: string; kind: 'approval' | 'held'; since: string };
/** a place the change deployed to: its first carrying deploy, first healthy, first finished bake */
export type TtpPlace = { tier: string; at: string; healthyAt?: string | null; bakedAt?: string | null };

export type TtpInput = {
	readyAt?: string | null;
	readySource?: ReadySource | null;
	mergedAt: string;
	releasedAt?: string | null;
	places: TtpPlace[];
	holds: TtpHold[];
	now: number;
};

/** approval / held: a hold still active, of a known kind; wait: a past wait, cause not recorded */
export type TtpWaitKind = 'approval' | 'held' | 'wait';

export type TtpRow = {
	key: string;
	kind: 'merge' | 'release' | 'env' | 'prod';
	label: string;
	tier?: string;
	/** ms after ready the bar starts */
	startMs: number;
	durMs: number;
	/** the hatched share at the END of the row */
	waitMs: number;
	waitKind?: TtpWaitKind;
	/** still running: the bar ends at "now" */
	open: boolean;
};

export type TtpVM = {
	rows: TtpRow[];
	/** the scale: ready to the end of the last bar */
	spanMs: number;
	/** ready -> healthy in prod, null while prod is not reached */
	toProdMs: number | null;
	/** ready -> now while prod is not reached */
	sinceMs: number;
	/** where "ready" came from; null when ready is the merge */
	readySource: ReadySource | null;
};

const RANK: Record<string, number> = { dev: 0, test: 1, staging: 2, prod: 3 };
const rank = (t: string) => RANK[t] ?? 1.5;
const ms = (iso: string | null | undefined): number | null => {
	if (!iso) return null;
	const n = Date.parse(iso);
	return Number.isFinite(n) ? n : null;
};
const minOf = (xs: (number | null)[]): number | null => {
	const v = xs.filter((x): x is number => x != null);
	return v.length ? Math.min(...v) : null;
};

export function median(xs: readonly number[]): number | null {
	if (!xs.length) return null;
	const s = [...xs].sort((a, b) => a - b);
	const m = s.length >> 1;
	return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/** The product's own spelling (the change page's `how.span`: History's "2h 38m", whole days past a day), so the card never writes "3h 06m"
 *  beside the page's "2h 38m" (R1-DES-13). */
export function fmtSpan(x: number): string {
	const ms = Math.max(0, x);
	if (ms < 60_000) return '<1m';
	return ms >= 86_400_000 ? `${Math.floor(ms / 86_400_000)}d` : span(Math.round(ms / 60_000) * 60_000);
}

export function buildTtp(i: TtpInput): TtpVM | null {
	const merged = ms(i.mergedAt);
	if (merged == null) return null;
	const ready = ms(i.readyAt);
	const t0 = ready != null && ready < merged ? ready : merged;
	const rel = (v: number | null): number | null => (v == null ? null : Math.max(0, v - t0));
	const now = Math.max(0, i.now - t0);
	const mergeAt = merged - t0;
	const rows: TtpRow[] = [];

	if (mergeAt > 0) rows.push({ key: 'merge', kind: 'merge', label: 'Merge', startMs: 0, durMs: mergeAt, waitMs: 0, open: false });

	const releasedRaw = rel(ms(i.releasedAt));
	const released = releasedRaw == null ? null : Math.max(releasedRaw, mergeAt);
	if (released != null) rows.push({ key: 'release', kind: 'release', label: 'Release', startMs: mergeAt, durMs: released - mergeAt, waitMs: 0, open: false });
	/* nothing before the merge (a clock skew or an older build's deploy): every later stage starts at or after it */
	const floor = released ?? mergeAt;

	// per tier: the first deploy, the first healthy, the first finished bake
	const tiers = new Map<string, { at: number; healthy: number | null; baked: number | null }>();
	for (const p of i.places) {
		const at = rel(ms(p.at));
		if (at == null) continue;
		const cur = tiers.get(p.tier);
		const healthy = rel(ms(p.healthyAt)), baked = rel(ms(p.bakedAt));
		tiers.set(p.tier, cur ? { at: Math.min(cur.at, at), healthy: minOf([cur.healthy, healthy]), baked: minOf([cur.baked, baked]) } : { at, healthy, baked });
	}
	const prod = tiers.get('prod') ?? null;
	const envs = [...tiers].filter(([t]) => t !== 'prod').sort((a, b) => rank(a[0]) - rank(b[0]) || a[1].at - b[1].at);

	/* the hold still active on the change (a place waiting right now): it names the open wait's kind; the earliest wins */
	const active = [...i.holds].filter((h) => ms(h.since) != null).sort((a, b) => (ms(a.since) as number) - (ms(b.since) as number))[0] ?? null;
	const activeAt = active ? rel(ms(active.since)) : null;

	let cursor = floor;
	envs.forEach(([tier, t], idx) => {
		/* the hand-off belongs to the stage after it: the first bar starts where Release ended (the merge, when no release instant is
		   known), a later one where the previous ended, so the rows always add up to the rollup */
		const start = idx === 0 ? floor : cursor;
		const nextAt = envs[idx + 1]?.[1].at ?? prod?.at ?? null;
		const open = nextAt == null;
		const end = Math.max(open ? now : Math.max(nextAt, start), start);
		let waitFrom: number | null = t.baked != null && t.baked < end ? Math.max(t.baked, start) : null;
		let waitKind: TtpWaitKind | undefined;
		if (open && active) {
			/* the change waits here now: the kind is known. With no bake end recorded the hold's own clock starts the wait */
			waitKind = active.kind;
			if (waitFrom == null && activeAt != null && activeAt < end) waitFrom = Math.max(activeAt, start);
		} else if (waitFrom != null) waitKind = 'wait';
		const waitMs = waitFrom != null && waitKind ? end - waitFrom : 0;
		rows.push({ key: `env:${tier}`, kind: 'env', label: tier, tier, startMs: start, durMs: end - start, waitMs, ...(waitMs > 0 ? { waitKind } : {}), open });
		cursor = end;
	});

	// held before the first deploy anywhere (a rule or a person in front of the first tier): that tier's all-hatched row, of its known kind
	if (!envs.length && !prod && active) {
		const start = floor;
		const end = Math.max(now, start);
		rows.push({ key: `env:${active.tier}`, kind: 'env', label: active.tier, tier: active.tier, startMs: start, durMs: end - start, waitMs: end - start, waitKind: active.kind, open: true });
	}

	let toProdMs: number | null = null;
	if (prod) {
		const start = envs.length ? cursor : floor;
		const healthy = prod.healthy != null && prod.healthy >= start ? prod.healthy : null;
		const end = healthy ?? Math.max(now, start);
		rows.push({ key: 'prod', kind: 'prod', label: 'prod', tier: 'prod', startMs: start, durMs: end - start, waitMs: 0, open: healthy == null });
		toProdMs = healthy;
	}

	if (!rows.length) return null;
	const spanMs = Math.max(1, ...rows.map((r) => r.startMs + r.durMs));
	return { rows, spanMs, toProdMs, sinceMs: now, readySource: mergeAt > 0 ? (i.readySource ?? null) : null };
}

/** The app card from its changes: the MEDIAN CHANGE (the lower middle by ready -> prod), drawn as it was. Its stages are measured and add
 *  up to its own total, which is the rollup; per-stage medians would not add up to the median total (R3-DES-5). */
export function medianTtp(vms: readonly TtpVM[]): { vm: TtpVM; n: number; trend: { values: number[]; latest: number; median: number } | null } | null {
	const reached = vms.filter((v) => v.toProdMs != null);
	if (!reached.length) return null;
	const totals = reached.map((v) => v.toProdMs as number);
	const mid = [...reached].sort((a, b) => (a.toProdMs as number) - (b.toProdMs as number))[(reached.length - 1) >> 1];
	const med = mid.toProdMs as number;
	const trend = totals.length >= 3 ? { values: totals, latest: totals[totals.length - 1], median: med } : null;
	return { vm: mid, n: totals.length, trend };
}

/**
 * The app card's one figure and its words (R1-DES-9, R1-DES-11): a median only when three or more changes reached prod ("median of N");
 * with fewer, the LAST change that reached prod, drawn as it was ("last change"). Never "median · 1 change".
 */
export function appTtp(vms: readonly TtpVM[]): { vm: TtpVM; qualifier: string; trend: { values: number[]; latest: number; median: number } | null } | null {
	const reached = vms.filter((v) => v.toProdMs != null);
	if (!reached.length) return null;
	if (reached.length >= 3) {
		const m = medianTtp(vms);
		return m ? { vm: m.vm, qualifier: `median of ${m.n}`, trend: m.trend } : null;
	}
	return { vm: reached[reached.length - 1], qualifier: 'last change', trend: null };
}

/** The one name of the metric, everywhere it is written (change rollup, app rollup, Home's line): only the qualifier after it changes. */
export const TTP_PHRASE = 'Ready → prod';
/** What the figure counts, said once per surface (the rollup's tooltip and the card's accessible name). */
export const TTP_COUNTS = 'From ready to merge (merge queue, auto-merge or approval) until healthy in the first prod region';
/** The Merge row's note: where "ready" came from. */
export const READY_WORD: Record<ReadySource, string> = { merge_queue: 'merge queue', auto_merge: 'auto-merge', approval: 'approved' };
/** The same, as a reader hears it: "ready from the merge queue". */
export const READY_ARIA: Record<ReadySource, string> = { merge_queue: 'from the merge queue', auto_merge: 'from auto-merge', approval: 'from the approval' };
