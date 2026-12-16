/**
 * TIME TO PROD: where the time between "merged" and "first in prod" went, as a waterfall of stages.
 *
 * MEASURED, NEVER MODELLED. Every instant is one the page already holds (GitHub's opened/merged, the release's created, a place's first
 * deploy, the clock a waiting place started). No new recorder, no storage. A stage that cannot be evidenced is left out, not guessed.
 *
 * STAGES, in the order a change lives them:
 *   review    opened -> merged. Drawn left of the merge line and NOT to scale (it is days, the rest is hours).
 *   release   merged -> the build's release exists.
 *   env       one per tier the change reached (dev, staging, ...): from its first deploy there to the next stage's start. A hold on leaving
 *             it (a rule, a dependency) is the HATCHED tail of the same row: the wait is inside the stage it blocks.
 *   approval  waiting for a person: the HATCHED tail of the stage it delayed (the tier the build sat in), never a row of its own, so every
 *             row is a place and the label column is one shape (R1-DES-12). With no earlier stage, the gated tier's own all-hatched row.
 *   prod      a tick at the FIRST prod deploy (the moment users have it), with the regions that have it as a count.
 *
 * "First prod" and not "every prod region": that is when the change is serving users; fan-out speed is a different question.
 * An app's card is the MEDIAN of its recent changes' stages (no mean: one build parked over a weekend would own the number).
 */

import { span } from '$lib/components/new/change-view';

export type TtpHold = { tier: string; kind: 'approval' | 'held'; since: string; what?: string | null };

export type TtpInput = {
	openedAt?: string | null;
	mergedAt: string;
	releasedAt?: string | null;
	/** the first deploy of the change in each tier it reached (ISO) */
	tiers: { tier: string; at: string }[];
	/** places still waiting, or that waited before moving on, with when the wait started */
	holds: TtpHold[];
	/** the instant the change first reached a prod place, when it did */
	prodAt?: string | null;
	prod?: { done: number; of: number } | null;
	now: number;
};

export type TtpRow = {
	key: string;
	kind: 'review' | 'release' | 'env' | 'prod';
	label: string;
	tier?: string;
	/** ms after the merge the bar starts (review: 0, drawn outside the scale) */
	startMs: number;
	durMs: number;
	/** the hatched share at the END of the row (a hold or an approval that kept the build in this stage) */
	waitMs: number;
	waitWhat: string | null;
	/** what the hatch waited on: a person (approval) or a rule / dependency (held) */
	waitKind?: 'approval' | 'held';
	/** still running: the bar ends at "now" */
	open: boolean;
	regions?: { done: number; of: number };
};

export type TtpVM = {
	rows: TtpRow[];
	/** the scale: merge to the end of the last bar */
	spanMs: number;
	/** merge -> first prod, null when prod was not reached */
	toProdMs: number | null;
	/** merge -> now while prod is not reached */
	sinceMergeMs: number;
};

const RANK: Record<string, number> = { dev: 0, test: 1, staging: 2, prod: 3 };
const rank = (t: string) => RANK[t] ?? 1.5;
const ms = (iso: string | null | undefined): number | null => {
	if (!iso) return null;
	const n = Date.parse(iso);
	return Number.isFinite(n) ? n : null;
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
	const t0 = ms(i.mergedAt);
	if (t0 == null) return null;
	const rel = (iso: string | null | undefined): number | null => {
		const v = ms(iso);
		return v == null ? null : Math.max(0, v - t0);
	};
	const nowRel = Math.max(0, i.now - t0);
	const rows: TtpRow[] = [];

	// review: opened -> merged
	const opened = ms(i.openedAt);
	if (opened != null && opened < t0) rows.push({ key: 'review', kind: 'review', label: 'Review', startMs: 0, durMs: t0 - opened, waitMs: 0, waitWhat: null, open: false });

	// first deploy per tier, earliest wins, never before the merge
	const byTier = new Map<string, number>();
	for (const t of i.tiers) {
		const r = rel(t.at);
		if (r == null) continue;
		const prev = byTier.get(t.tier);
		if (prev === undefined || r < prev) byTier.set(t.tier, r);
	}
	const prodArr = i.prodAt ? rel(i.prodAt) : (byTier.get('prod') ?? null);
	if (prodArr != null) byTier.set('prod', prodArr);
	const envs = [...byTier].filter(([t]) => t !== 'prod').sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]);

	// release: merged -> released (open until the first deploy when the release is not known to exist yet)
	const released = i.releasedAt ? rel(i.releasedAt) : null;
	const firstDeploy = envs.length ? envs[0][1] : prodArr;
	if (released != null) rows.push({ key: 'release', kind: 'release', label: 'Release', startMs: 0, durMs: Math.max(released, 0), waitMs: 0, waitWhat: null, open: false });

	// holds: every wait (a person or a rule) is the hatched tail of the stage it kept the build in
	/* an approval for a LATER prod region (first prod already landed) waits on the fan-out, not on the time to prod: it is not a stage of it */
	const approval = i.holds.filter((h) => h.kind === 'approval' && ms(h.since) != null && !(h.tier === 'prod' && prodArr != null)).sort((a, b) => (ms(a.since) ?? 0) - (ms(b.since) ?? 0))[0] ?? null;
	const approvalAt = approval ? rel(approval.since) : null;
	const held = i.holds.filter((h) => h.kind === 'held' && ms(h.since) != null);

	const endOf = (idx: number): number => {
		const next = envs[idx + 1];
		const after = next ? next[1] : prodArr;
		return after ?? nowRel;
	};
	/* the stage an approval delayed: the last tier the build reached before the gate opened */
	const approvalIn = approvalAt == null ? -1 : envs.reduce((acc, [, start], idx) => (start <= approvalAt ? idx : acc), -1);
	envs.forEach(([tier, start], idx) => {
		const end = endOf(idx);
		const open = idx === envs.length - 1 && prodArr == null;
		const holdsHere = held.map((h) => ({ at: rel(h.since) as number, what: h.what ?? null })).filter((h) => h.at >= start && h.at < end).sort((a, b) => a.at - b.at)[0];
		const apHere = idx === approvalIn && approvalAt != null && approvalAt < end ? approvalAt : null;
		/* the earlier wait owns the hatch; an approval and a rule on one stage are one wait from where it began */
		const waitAt = [holdsHere?.at, apHere].filter((v): v is number => v != null).sort((a, b) => a - b)[0];
		const waitKind = waitAt == null ? undefined : waitAt === apHere ? ('approval' as const) : ('held' as const);
		rows.push({ key: `env:${tier}`, kind: 'env', label: tier, tier, startMs: start, durMs: Math.max(end - start, 0), waitMs: waitAt != null ? Math.max(end - waitAt, 0) : 0, waitWhat: waitKind === 'held' ? (holdsHere?.what ?? null) : null, waitKind, open });
	});

	// a tier the change is only HELD in (a rule or a person, nothing deployed there yet): its hatched row from when the hold began, so a change stuck before its first deploy still shows where
	const heldOnly = new Map<string, { at: number; what: string | null; kind: 'approval' | 'held' }>();
	const onlyHolds = [...held.map((h) => ({ h, kind: 'held' as const })), ...(approval && approvalIn < 0 ? [{ h: approval, kind: 'approval' as const }] : [])];
	for (const { h, kind } of onlyHolds) {
		if (byTier.has(h.tier)) continue;
		const at = rel(h.since) as number;
		const prev = heldOnly.get(h.tier);
		if (!prev || at < prev.at) heldOnly.set(h.tier, { at, what: h.what ?? null, kind });
	}
	for (const [tier, h] of [...heldOnly].sort((a, b) => rank(a[0]) - rank(b[0]))) {
		if (tier === 'prod' && prodArr != null) continue;
		const end = tier !== 'prod' && prodArr != null && prodArr > h.at ? prodArr : nowRel;
		rows.push({ key: `env:${tier}`, kind: 'env', label: tier, tier, startMs: h.at, durMs: Math.max(end - h.at, 0), waitMs: Math.max(end - h.at, 0), waitWhat: h.what, waitKind: h.kind, open: end === nowRel });
	}

	if (prodArr != null) {
		const tail = i.prod && i.prod.of > 1 && i.prod.done < i.prod.of ? Math.max(nowRel - prodArr, 0) : 0;
		rows.push({ key: 'prod', kind: 'prod', label: 'prod', tier: 'prod', startMs: prodArr, durMs: tail, waitMs: 0, waitWhat: null, open: tail > 0, ...(i.prod && i.prod.of > 1 ? { regions: i.prod } : {}) });
	}

	const scaled = rows.filter((r) => r.kind !== 'review');
	if (!scaled.length && !rows.length) return null;
	const spanMs = Math.max(1, ...scaled.map((r) => r.startMs + r.durMs), firstDeploy ?? 0);
	return { rows, spanMs, toProdMs: prodArr, sinceMergeMs: nowRel };
}

/** The median of several changes' stages: the card an app shows. Rows are matched by key; a stage keeps the median of the changes that lived it. */
export function medianTtp(vms: readonly TtpVM[]): { vm: TtpVM; n: number; trend: { values: number[]; latest: number; median: number } | null } | null {
	if (!vms.length) return null;
	const keys: string[] = [];
	for (const v of vms) for (const r of v.rows) if (!keys.includes(r.key)) keys.push(r.key);
	const ORDER = (k: string) => (k === 'review' ? -1 : k === 'release' ? 0 : k.startsWith('env:') ? 1 + rank(k.slice(4)) : 9);
	keys.sort((a, b) => ORDER(a) - ORDER(b));
	const rows: TtpRow[] = [];
	for (const k of keys) {
		const rs = vms.flatMap((v) => v.rows.filter((r) => r.key === k));
		const base = rs[0];
		const m = (f: (r: TtpRow) => number) => median(rs.map(f)) ?? 0;
		rows.push({ ...base, startMs: m((r) => r.startMs), durMs: base.kind === 'prod' ? 0 : m((r) => r.durMs), /* a median draws the first-prod tick only: the open fan-out tail is one change's */ waitMs: m((r) => r.waitMs), waitWhat: null, waitKind: rs.find((r) => r.waitKind)?.waitKind, open: false, regions: undefined });
	}
	// keep the median bars in the order they start, so a stage never begins before the one it follows
	const reached = vms.filter((v) => v.toProdMs != null);
	const totals = reached.map((v) => v.toProdMs as number);
	const med = median(totals);
	const scaled = rows.filter((r) => r.kind !== 'review');
	const spanMs = Math.max(1, ...scaled.map((r) => r.startMs + r.durMs));
	const trend = totals.length >= 3 && med != null ? { values: totals, latest: totals[totals.length - 1], median: med } : null;
	return { vm: { rows, spanMs, toProdMs: med, sinceMergeMs: 0 }, n: totals.length, trend };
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
	const last = reached[reached.length - 1];
	/* the card reads first prod; the fan-out tail and region dots are the change page's */
	const rows = last.rows.map((r) => (r.kind === 'prod' ? { ...r, durMs: 0, open: false, regions: undefined } : r));
	const spanMs = Math.max(1, ...rows.filter((r) => r.kind !== 'review').map((r) => r.startMs + r.durMs));
	return { vm: { ...last, rows, spanMs }, qualifier: 'last change', trend: null };
}

/** The one name of the metric, everywhere it is written (change rollup, app rollup, Home's line): only the qualifier after it changes. */
export const TTP_PHRASE = 'Merge → prod';
