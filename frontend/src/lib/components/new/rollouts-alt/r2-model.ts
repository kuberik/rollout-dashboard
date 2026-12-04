/**
 * /rollouts r2 "By stage" model (exp/rollouts-improve, 2026-12-04). Pure composition over rolloutsList + changesList (+ the window facts heldCauses reads);
 * nothing is invented. Shapes:
 *   stages  the film pipeline order (dev, test, staging, prod; only the tiers the fleet has). Per stage: the changes AT it, one item per change,
 *           most urgent first, capped (STAGE_CAP) with a "N more" count; the apps at rest there; the stage's health mark (the worst item).
 *   queue   "Needs a person", max QUEUE_CAP: the failing lead first (it carries the page's one Roll back), then other failures, then approvals
 *           (yours first). Total + "N more" so the count is never lost.
 *   window  the next deploy window: closed with a clock, closed without one, or none.
 */
import { causeText, type Cause } from '$lib/view-models/gate-label';
import { TIERS } from '$lib/view-models/sites-waves';
import { rollouts, NOW, type HomeState } from '../data';
import { failingRow, rolloutsList, type RowAct, type StrandRow } from '../rollouts-page';
import { mergeByChange, shortReason, ageSecs, type ChangeRow, type PlaceTok } from '../rollouts/change-rows';
import type { MarkState } from '../rollout-view';

export const STAGE_CAP = 6;
export const QUEUE_CAP = 3;
export const WINDOW_CAP = 3;
/** a fold never hides one row: past CAP+1 the stage shows CAP and "N more" */
export const shown = <T,>(xs: T[], all = false): T[] => (all || xs.length <= STAGE_CAP + 1 ? xs : xs.slice(0, STAGE_CAP));

const URGENCY: Record<MarkState, number> = { failed: 0, approval: 1, held: 2, deploying: 3, checking: 4 };
const tierRank = (t: string) => { const i = (TIERS as readonly string[]).indexOf(t); return i < 0 ? 99 : i; };

export type R2Item = {
	key: string; href: string; app: string; title: string; ref: string | null; /** other changes in the same release */ more: number;
	mark: MarkState; recovered: boolean; lead: Cause | string; detail: string; age: string;
	/** "us-east-2" for one region, "x3" for several places, '' otherwise */ place: string; hover: string;
};
export type R2Stage = {
	tier: string; /** every change at the stage, most urgent first; the page shows `shown(stage)` of them */ items: R2Item[]; total: number; atRest: number;
	/** the worst mark among the items; 'done' when nothing here is doing anything */ mark: MarkState | 'done'; failing: number; waiting: number;
};
export type R2Ask = { key: string; href: string; app: string; tier: string; place: string; mark: MarkState; recovered: boolean; word: string; fact: string; age: string; act: RowAct | null };
export type R2Queue = { rows: R2Ask[]; more: number; total: number };
export type R2Window = { state: 'closed' | 'none'; name: string | null; opensAt: string | null; queued: number; tiers: string[]; apps: string[]; /** `app|tier` of every place the window holds */ places: string[]; /** the held changes (max WINDOW_CAP), from the stage rows */ items: R2Item[] };
export type R2Page = { stages: R2Stage[]; queue: R2Queue; window: R2Window; changes: number; atRest: number; empty: boolean };

/** one stage item per (change, tier): the places of the change that sit in that tier */
function itemsOf(row: ChangeRow, tier: string): R2Item | null {
	const ps = row.places.filter((p) => p.tier === tier);
	if (!ps.length) return null;
	const lead = [...ps].sort((a, b) => URGENCY[a.mark] - URGENCY[b.mark])[0];
	const useRow = ps.some((p) => p.mark === row.mark);
	const chg = row.change ?? null;
	const more = Math.max(0, (chg?.items.length ?? 0) > 1 ? (chg?.n ?? 1) - 1 : 0);
	const one = ps.length === 1 && lead.place && !/^\d+ regions?$/.test(lead.place) ? lead.place : '';
	const m = ps.length > 1 ? `×${ps.length}` : '';
	return {
		key: `${row.key}|${tier}`, href: lead.href, app: row.app, title: chg?.title || row.app,
		ref: chg?.head?.pr && !more ? chg.head.ref : null, more,
		mark: lead.mark, recovered: !!row.row.failure?.recovered && lead.mark === 'failed',
		lead: useRow ? row.lead : lead.word, detail: useRow ? (row.detail ?? '') : '', age: row.age,
		place: one || m,
		hover: ps.map((p: PlaceTok) => `${[p.tier, p.place].filter(Boolean).join(' ')}: ${p.word}`).join('\n')
	};
}

const rank = (i: R2Item) => URGENCY[i.mark];

export function windowOf(hs: HomeState, now: number = NOW.getTime()): R2Window {
	const R = rollouts(hs);
	const held = new Map<string, { label: string; opensAt: string | null; tier: string; app: string }>();
	const ny = R.c.m.fleet.needsYou;
	for (const n of ny) {
		const w = (n.facts as { window?: { label: string; opensAt: string | null } } | undefined)?.window;
		if (!w) continue;
		const row = R.rows.find((r) => `${r.app}@${r.tier}` === `${n.app}@${n.env}` || r.key === `${n.app}@${n.env}`);
		held.set(`${n.app}@${n.env}`, { label: w.label, opensAt: w.opensAt, tier: row?.tier ?? String(n.env).split('-')[0], app: n.app });
	}
	const all = [...held.values()];
	if (!all.length) return { state: 'none', name: null, opensAt: null, queued: 0, tiers: [], apps: [], places: [], items: [] };
	const future = all.filter((w) => w.opensAt && Date.parse(w.opensAt) > now).sort((a, b) => Date.parse(a.opensAt!) - Date.parse(b.opensAt!));
	const next = future[0] ?? all[0];
	const same = all.filter((w) => w.opensAt === next.opensAt && w.label === next.label);
	return {
		state: 'closed', name: next.label || null, opensAt: next.opensAt, queued: same.length,
		tiers: [...new Set(same.map((w) => w.tier))].sort((a, b) => tierRank(a) - tierRank(b)),
		apps: [...new Set(same.map((w) => w.app))], places: same.map((w) => `${w.app}|${w.tier}`), items: []
	};
}

/** "1h 12m" / "12m" / "2d 3h": the opening clock, two units at most */
export function countdown(opensAt: string | null, now: number = NOW.getTime()): string | null {
	if (!opensAt) return null;
	const ms = Date.parse(opensAt) - now;
	if (!Number.isFinite(ms)) return null;
	if (ms <= 0) return 'now';
	const m = Math.floor(ms / 60_000), h = Math.floor(m / 60), d = Math.floor(h / 24);
	if (d >= 1) return h % 24 ? `${d}d ${h % 24}h` : `${d}d`;
	if (h >= 1) return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
	return `${Math.max(1, m)}m`;
}

const askOf = (sr: StrandRow): R2Ask => {
	const failing = sr.mark === 'failed';
	const recovered = failing && !!sr.row.failure?.recovered;
	return {
		key: sr.key, href: sr.href, app: sr.app, tier: sr.tier, place: sr.place ?? '', mark: sr.mark, recovered,
		word: causeText(sr.lead),
		fact: failing ? shortReason(sr.app, sr.check ?? null, sr.rest) : sr.change?.title ?? sr.detail ?? '',
		age: sr.age, act: failing ? sr.act ?? null : null
	};
};

export function r2Page(hs: HomeState): R2Page {
	const P = rolloutsList(hs);
	const lead = P.banner ? failingRow(P.banner.row, hs) : null;
	const all: StrandRow[] = [...(lead ? [lead] : []), ...P.groups.flatMap((g) => g.rows)];
	const rows = mergeByChange(all);
	/* the queue: the failing lead, the other failures, then approvals (the viewer's first) */
	const asks = [
		...(lead ? [lead] : []),
		...(P.groups.find((g) => g.key === 'failing')?.rows ?? []),
		...[...(P.groups.find((g) => g.key === 'waiting')?.rows ?? [])].sort((a, b) => Number(b.yours) - Number(a.yours))
	].map(askOf);
	const queue: R2Queue = { rows: asks.slice(0, QUEUE_CAP), more: Math.max(0, asks.length - QUEUE_CAP), total: asks.length };

	const restBy = new Map<string, Set<string>>();
	for (const r of P.rest) { const s = restBy.get(r.tier) ?? new Set(); s.add(r.app); restBy.set(r.tier, s); }
	const tiers = [...new Set([...rows.flatMap((r) => r.places.map((p) => p.tier)), ...restBy.keys()])].sort((a, b) => tierRank(a) - tierRank(b));
	const stages: R2Stage[] = tiers.map((tier) => {
		const items = rows.map((r) => itemsOf(r, tier)).filter((x): x is R2Item => !!x)
			.sort((a, b) => rank(a) - rank(b) || ageSecs(a.age) - ageSecs(b.age));
		const worst = items.length ? items.reduce((w, i) => (rank(i) < URGENCY[w] ? i.mark : w), items[0].mark) : 'done';
		return {
			tier, items, total: items.length, atRest: restBy.get(tier)?.size ?? 0, mark: worst,
			failing: items.filter((i) => i.mark === 'failed').length, waiting: items.filter((i) => i.mark === 'approval').length
		};
	});
	const W0 = windowOf(hs);
	const held = stages.flatMap((s) => s.items.filter((i) => i.mark === 'held' && W0.places.includes(`${i.app}|${s.tier}`)));
	const window: R2Window = { ...W0, queued: W0.state === 'closed' ? held.length || W0.queued : 0, items: held.slice(0, WINDOW_CAP) };
	return { stages, queue, window, changes: rows.length, atRest: new Set(P.rest.map((r) => r.app)).size, empty: P.empty };
}
