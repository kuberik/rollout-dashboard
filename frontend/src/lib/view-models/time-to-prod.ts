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
 *   approval  waiting for a person: its own hatched row, from when the build reached the gate to when it moved on.
 *   prod      a tick at the FIRST prod deploy (the moment users have it), with the regions that have it as a count.
 *
 * "First prod" and not "every prod region": that is when the change is serving users; fan-out speed is a different question.
 * An app's card is the MEDIAN of its recent changes' stages (no mean: one build parked over a weekend would own the number).
 */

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
	kind: 'review' | 'release' | 'env' | 'approval' | 'prod';
	label: string;
	tier?: string;
	/** ms after the merge the bar starts (review: 0, drawn outside the scale) */
	startMs: number;
	durMs: number;
	/** the hatched share at the END of the row (an approval row is all hatch) */
	waitMs: number;
	waitWhat: string | null;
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

/** "6h 52m", "20h", "2d 4h", "<1m": one spelling for every figure of the card */
export function fmtSpan(x: number): string {
	const m = Math.round(x / 60_000);
	if (m < 1) return '<1m';
	if (m < 60) return `${m}m`;
	if (m < 1440) {
		const h = Math.floor(m / 60);
		const r = m % 60;
		return r ? `${h}h ${String(r).padStart(2, '0')}m` : `${h}h`;
	}
	const d = Math.floor(m / 1440);
	const h = Math.round((m % 1440) / 60);
	return h ? `${d}d ${h}h` : `${d}d`;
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

	// holds: an approval is its own row; any other hold is the hatched tail of the row it blocks
	/* an approval for a LATER prod region (first prod already landed) waits on the fan-out, not on the time to prod: it is not a stage of it */
	const approval = i.holds.filter((h) => h.kind === 'approval' && ms(h.since) != null && !(h.tier === 'prod' && prodArr != null)).sort((a, b) => (ms(a.since) ?? 0) - (ms(b.since) ?? 0))[0] ?? null;
	const approvalAt = approval ? rel(approval.since) : null;
	const held = i.holds.filter((h) => h.kind === 'held' && ms(h.since) != null);

	const endOf = (idx: number): number => {
		const next = envs[idx + 1];
		const after = next ? next[1] : prodArr;
		return after ?? (approvalAt != null && approvalAt > envs[idx][1] ? approvalAt : nowRel);
	};
	envs.forEach(([tier, start], idx) => {
		let end = endOf(idx);
		// an approval that began inside this stage cuts it where the approval starts
		if (approvalAt != null && approvalAt > start && approvalAt < end) end = approvalAt;
		const open = (idx === envs.length - 1) && prodArr == null && !(approvalAt != null && approvalAt > start);
		const holdsHere = held.map((h) => ({ at: rel(h.since) as number, what: h.what ?? null })).filter((h) => h.at >= start && h.at < end).sort((a, b) => a.at - b.at)[0];
		rows.push({ key: `env:${tier}`, kind: 'env', label: tier, tier, startMs: start, durMs: Math.max(end - start, 0), waitMs: holdsHere ? Math.max(end - holdsHere.at, 0) : 0, waitWhat: holdsHere?.what ?? null, open });
	});

	// a tier the change is only HELD in (a rule, nothing deployed there yet): its hatched row from when the hold began, so a change stuck before its first deploy still shows where
	const heldOnly = new Map<string, { at: number; what: string | null }>();
	for (const h of held) {
		if (byTier.has(h.tier)) continue;
		const at = rel(h.since) as number;
		const prev = heldOnly.get(h.tier);
		if (!prev || at < prev.at) heldOnly.set(h.tier, { at, what: h.what ?? null });
	}
	for (const [tier, h] of [...heldOnly].sort((a, b) => rank(a[0]) - rank(b[0]))) {
		if (tier === 'prod' && prodArr != null) continue;
		rows.push({ key: `env:${tier}`, kind: 'env', label: tier, tier, startMs: h.at, durMs: Math.max(nowRel - h.at, 0), waitMs: Math.max(nowRel - h.at, 0), waitWhat: h.what, open: true });
	}

	if (approvalAt != null) {
		const end = prodArr != null && prodArr > approvalAt ? prodArr : nowRel;
		rows.push({ key: 'approval', kind: 'approval', label: 'Approval', startMs: approvalAt, durMs: Math.max(end - approvalAt, 0), waitMs: Math.max(end - approvalAt, 0), waitWhat: null, open: !(prodArr != null && prodArr > approvalAt) });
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
	const ORDER = (k: string) => (k === 'review' ? -1 : k === 'release' ? 0 : k.startsWith('env:') ? 1 + rank(k.slice(4)) : k === 'approval' ? 5.5 : 9);
	keys.sort((a, b) => ORDER(a) - ORDER(b));
	const rows: TtpRow[] = [];
	for (const k of keys) {
		const rs = vms.flatMap((v) => v.rows.filter((r) => r.key === k));
		const base = rs[0];
		const m = (f: (r: TtpRow) => number) => median(rs.map(f)) ?? 0;
		rows.push({ ...base, startMs: m((r) => r.startMs), durMs: base.kind === 'prod' ? 0 : m((r) => r.durMs), /* a median draws the first-prod tick only: the open fan-out tail is one change's */ waitMs: m((r) => r.waitMs), waitWhat: null, open: false, regions: undefined });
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
