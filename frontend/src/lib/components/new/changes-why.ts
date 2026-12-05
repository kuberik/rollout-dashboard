/**
 * CHANGES ?opt=why VIEW-MODEL (exp/changes-list-why, 2026-12-03; the why note: .work/review/film-restyle/CHANGES-WHY.md).
 * The question only this page answers: "where is each change on its way to prod, and if it is not moving, WHY?" The change (a PR or a
 * commit) is the unit, across every service it ships as; Home lists five of yours, /rollouts is per place, /activity per deploy.
 * Pure composition over `classifyChanges` / `plumbOf` (the same stop, state and spread every Changes surface reads); this file adds only:
 *   - ONE state word per row from app-state-word.ts (Failing / Waiting / Held / Deploying / Checking / Deployed / Not deployed),
 *   - the row's CAUSE when it is stopped: the failing check, the approval and the place it opens, the hold's own cause (home-page heldCauseOf),
 *   - the Team digest: per-stop counts, the stopped changes (capped, worst first), and the full list on demand.
 * FILM-BAR §5c: the digest is the same size at 10 or 1,000 team changes; only the opened fold grows.
 */
import { serviceOf } from './identity/identity';
import { STATE_WORD, stateKeyOf } from '$lib/view-models/app-state-word';
import { beadRank } from '$lib/view-models/severity';
import { ago, personName, NOW, inbox, heldCarriesChange, type HomeState, type TRow } from './data';
import { failedWord } from './state-words';
import { inScope } from './derivation-scope';
import { classifyChanges, type PChange } from './changes-page';
import { heldCauseOf } from './home-page';
import { isInFlight } from './in-flight';

import { STOPS, plumbOf, type PlumbKeep, type PlumbLanded } from './changes-plumb';
import type { Svc } from './change/service-spread';

export type WhyMark = 'failed' | 'held' | 'deploying' | 'checking' | 'approval' | 'approval-yours' | 'done' | 'notreached';
export type WhyRow = {
	key: string; repo: string; ref: string; title: string; href: string; col: string; state: string; mark: WhyMark; recovered: boolean;
	/** r6 (AD r5 D3): the app the glyph draws, Home's rule (home-film tracks: the change's first app, else the repo), so a change wears one glyph on both pages */
	app: string;
	/** one word, neutral ink (FILM-BAR §5a): the mark carries the hue. Empty for a change resting at its stop: the done dot and the stop say it (r2) */
	word: string;
	/** why it is not moving, short ("HighErrorRate", "your approval for prod", "deploy window"); null when it moves or rests */
	cause: string | null;
	/** the service the word belongs to, when the change ships as several and that one is not all of them */
	worst: string | null; services: Svc[] | null; noReleases: string | null;
	/** a team change's author, pretty-printed; null on your own */
	person: string | null;
	/** r4: a change resting at its stop (no word, no cause): the page counts it on the stop line and lists it only behind "N at rest" */
	rest: boolean;
	/** r4: a change an ask on Home carries (Needs you): counted apart, "10 in flight · 1 to approve", as Home */
	ask: boolean;
	/** the approval ask's place key, when this row waits on YOUR approval: "to approve" counts asks, not the changes one approval releases */
	askKey: string | null;
	age: string; since: number;
};
export type WhyStop = { col: string; rows: WhyRow[] };
export type WhyCounts = {
	/** r5 (AD r4 D5): "in flight" is what moves or is stopped on its way; a change resting at its stop is never also "in flight" (it is counted as "at rest") */
	flying: number;
	/** r5: the changes resting at their stop (the "N at rest" fold) */
	rest: number;
	stopped: number; failing: number; held: number; waiting: number; /** r4: the asks Home carries apart from "in flight" */ toApprove: number };
/** r5 (AD r4 D3): the team's stopped changes that share one where-and-why (stop, word, cause) are drawn under that line ONCE */
export type WhyGroup = { key: string; col: string; mark: WhyMark; recovered: boolean; word: string; cause: string | null; rows: WhyRow[]; /** r6: rows of this group past the cap, counted on its line */ hidden: number; /** R6-P1: those rows themselves; the line owns them, a toggle on the line lists them */ extra: WhyRow[] };
export type ChangesWhy = {
	mine: { stops: WhyStop[]; counts: WhyCounts; /** r4: the stopped and moving ones, listed in full (stop order, worst first) */ live: WhyRow[]; /** r4: the resting ones, counted on the stop line, listed behind one fold */ rest: WhyRow[] };
	landed: PlumbLanded[];
	landedToday: number;
	/** the team's changes that landed today, newest first (main's Team cards said "N landed" per repo); the page counts them in the Landed rollup (r4) */
	teamLanded: (PlumbLanded & { person: string | null })[];
	team: {
		stops: WhyStop[]; counts: WhyCounts; stopped: WhyRow[]; people: number; perStop: { col: string; n: number }[];
		/** every team change, flat, in stop order */ all: WhyRow[];
		/** r6 (AD r5 D1/P1): EVERY stopped team change, grouped by its one where-and-why line (said once per group); a group lists at most
		 *  the titles left in TEAM_STOPPED_CAP and counts the rest (`hidden`), so the digest stays one size at any volume (§5c) */ groups: WhyGroup[];
		/** r6: the in-flight team changes the groups do not list (moving ones, and stopped ones past the cap): the "N more in flight" fold */ more: WhyRow[];
		/** r6: the resting team changes, said once: the "N at rest" fold, as in Your changes */ rest: WhyRow[];
	};
};

/** how many stopped team changes the digest lists before the rest go behind the fold (§5c) */
export const TEAM_STOPPED_CAP = 3;

const STOPPED = new Set(['failed', 'held', 'approval', 'approval-yours']);
const sinceOf = (p: PChange) => p.ride.since ?? p.c.since ?? p.c.mergedAt;
const nextStop = (col: string): string | null => { const i = STOPS.indexOf(col as (typeof STOPS)[number]); return i >= 0 && i < STOPS.length - 1 ? STOPS[i + 1] : null; };
const stopName = (col: string) => (col === 'merged' ? 'released' : col);

/** the failing check's name without the repo prefix the row already prints ("search-indexer-error-rate" -> "error-rate"); the name itself, never a paraphrase */
export const checkShort = (check: string | null, repo: string): string | null => (check ? (check.startsWith(`${repo}-`) && check.length > repo.length + 1 ? check.slice(repo.length + 1) : check) : null);

/** "Held by payments-svc" -> "by payments-svc" (the hold names its cause, never a bare app); several rules are each named (r5, AD r4 P4:
 *  "+1" explained nothing on a phone, where there is no tooltip): "by Business hours · Payout sign-off" */
export function heldCause(heldBy: string): string {
	const parts = heldBy.replace(/^Held by (the )?/, '').split(/, /);
	return `by ${parts.join(' · ')}`;
}

/** the row's one word and its cause, from the one word table (app-state-word.ts) */
export function wordOf(p: Pick<PChange, 'state' | 'col'> & { c: Pick<PChange['c'], 'failure' | 'repo'> }, heldBy: string | null): { word: string; cause: string | null; mark: WhyMark } {
	const s = p.state;
	/* released and not deployed anywhere: no word of a place, unless something stops it at the door (a hold or an approval names its cause) */
	if (p.col === 'merged' && !STOPPED.has(s)) return { word: 'Not deployed', cause: null, mark: 'notreached' };
	if (s === 'failed') {
		const rec = !!p.c.failure?.recovered;
		return { word: rec ? failedWord(true) : STATE_WORD.failed, cause: checkShort(p.c.failure?.check ?? null, p.c.repo), mark: 'failed' };
	}
	if (s === 'approval' || s === 'approval-yours') {
		const n = nextStop(p.col);
		return { word: STATE_WORD.approval, cause: `${s === 'approval-yours' ? 'your approval' : 'approval'}${n ? ` for ${n}` : ''}`, mark: s };
	}
	if (s === 'held') return { word: STATE_WORD.held, cause: heldBy ? heldCause(heldBy) : null, mark: 'held' };
	const k = stateKeyOf(s);
	if (k === 'deploying' || k === 'checking') return { word: STATE_WORD[k], cause: null, mark: k };
	return { word: '', cause: null, mark: 'done' };
}

/** the approval Home's Needs you asks the viewer for on this change's app (data.ts `inbox`, the one source), when the change is stopped behind it:
 *  the change waits at one place (held) while the ask sits on the next (prod), so the match is by app AND build (the held build is this change's or carries it), not by the row the change rides */
function askOf(p: PChange, asks: TRow[]): TRow | null {
	if (p.state !== 'held' && p.state !== 'approval' && p.state !== 'approval-yours') return null;
	/* every inbox row that is not a failure is an approval the viewer can give (Home draws Approve on it), whatever its group (a window may also hold it) */
	return asks.find((a) => (p.c.apps.includes(a.app) || p.c.repo === a.app) && a.group !== 'failed' && heldCarriesChange(a.href, a.app, p.c)) ?? null; /* by BUILD (r2e B): an ask for an older held build is not this change's approval */
}

/** the other hold an approval ask names (sketch-home `alsoApprovalAsk`, the one wording): the window, promotion order, or the rule by name */
export function alsoOf(ask: Pick<TRow, 'alsoApproval'>): string | null {
	const a = ask.alsoApproval;
	if (!a) return null;
	const kind = a.kind ?? (a.persistent ? 'hold' : 'window');
	return kind === 'window' ? 'deploy window' : kind === 'order' ? 'promotion order' : `by ${a.other}`;
}

function rowOf(p: PChange, hs: HomeState, team: boolean, asks: TRow[]): WhyRow {
	const heldBy = p.state === 'held' && p.ride.row ? heldCauseOf(p.ride.row, hs) : null;
	/* r2 truth (R1 billing-edge): Home asks the viewer to Approve this change, so the row says the same: Waiting · your approval for <its env> */
	const ask = askOf(p, asks);
	const q = ask ? { ...p, state: 'approval-yours' as const } : p;
	const w0 = wordOf(q, heldBy);
	/* r4 truth (AD r3 blocker): Home's ask names BOTH holds ("Approve now; it deploys when the deploy window opens"), so the cause does too */
	const w = ask ? { ...w0, cause: [`your approval for ${ask.tier}`, alsoOf(ask)].filter(Boolean).join(' · ') } : w0;
	return {
		key: p.c.key, repo: p.c.repo, ref: p.ref, title: p.c.title, href: p.c.changeHref ?? p.c.href, col: p.col, state: q.state, mark: w.mark,
		app: serviceOf(p).app, /* identity r1: the service whose state the row shows, one rule with Home and /changes */
		recovered: p.state === 'failed' && !!p.c.failure?.recovered, word: w.word, cause: w.cause,
		worst: p.services && p.worst && p.services.some((s) => s.app !== p.worst) ? p.worst : null, services: p.services ?? null, noReleases: null,
		person: team ? personName(p.c.author ?? p.c.person) : null, age: ago(sinceOf(p)), since: Date.parse(sinceOf(p)),
		rest: w.mark === 'done',
		/* one counting rule with Home (home-film.ts tracks): a change an ask carries (Needs you) is never also "in flight" */
		ask: !!ask || (!!p.ride.row && asks.some((a) => a.key === p.ride.row!.key)),
		askKey: ask?.key ?? null
	};
}

const stopsOf = (rows: WhyRow[]): WhyStop[] =>
	STOPS.map((col) => ({ col, rows: rows.filter((r) => r.col === col).sort((a, b) => beadRank(a.state) - beadRank(b.state) || a.since - b.since) }));
const countsOf = (rows: WhyRow[]): WhyCounts => ({
	/* an ask is "to approve", never "in flight" (Home: Needs you "1 to approve"); r5 (AD r4 D5): a resting change is "at rest", never "in flight" */
	flying: rows.filter(isInFlight).length,
	rest: rows.filter((r) => !r.ask && r.rest).length,
	toApprove: new Set(rows.filter((r) => r.askKey).map((r) => r.askKey)).size,
	stopped: rows.filter((r) => STOPPED.has(r.state)).length,
	failing: rows.filter((r) => r.state === 'failed' && !r.recovered).length,
	held: rows.filter((r) => !r.ask && r.state === 'held').length,
	waiting: rows.filter((r) => !r.ask && (r.state === 'approval' || r.state === 'approval-yours')).length
});

export function changesWhy(hs: HomeState, keep: PlumbKeep = () => true): ChangesWhy {
	return inScope(() => {
		const { mineP, teamP } = classifyChanges(hs);
		const asks = inbox(hs).items.map((i) => i.row);
		const k = (p: PChange) => keep({ repo: p.c.repo, ref: p.ref, title: p.c.title });
		const plumb = plumbOf(hs, keep);
		/* "no release source" stays exactly what plumbOf says (one source) */
		const noRel = new Map<string, string>();
		for (const s of plumb.stops) for (const r of s.rows) if (r.noReleases) noRel.set(r.key, r.noReleases);
		/* R3-8: a change with no release source has reached nothing: the hollow mark, never the done dot */
		/* identity r3 (Luka ruling): Your changes holds ONLY what the viewer wrote; a change someone else wrote that waits on the viewer stays
		   with its author (team rows; Home carries it under Needs you, /changes under Attention) */
		const mineRows: WhyRow[] = mineP.filter((p) => p.authored && p.state !== 'landed' && k(p)).map((p) => {
			const r = rowOf(p, hs, false, asks);
			const nr = noRel.get(p.c.key) ?? null;
			return nr && r.mark === 'done' ? { ...r, noReleases: nr, mark: 'notreached' as const } : { ...r, noReleases: nr };
		});
		const teamAll = [...teamP, ...mineP.filter((p) => !p.authored)].filter((p) => p.state !== 'landed' && k(p)).map((p) => rowOf(p, hs, true, asks));
		const teamRows = teamAll;
		const teamStops = stopsOf(teamRows);
		/* a change that needs YOU leads, then the product's severity order */
		const stopped = teamRows.filter((r) => STOPPED.has(r.state)).sort((a, b) => beadRank(a.state) - beadRank(b.state) || a.since - b.since);
		/* r5: "landed" counts the last 24 hours, not the UTC calendar day: just after midnight the day rule said "0 yours" over rows that
		   landed 30 minutes earlier (the rows and the count now read one window) */
		const DAY = 24 * 3600000;
		const within = (iso: string | null | undefined) => { const t = Date.parse(iso ?? ''); return Number.isFinite(t) && NOW.getTime() - t < DAY; };
		const teamLanded = teamP.filter((p) => p.state === 'landed' && k(p) && within(sinceOf(p)))
			.map((p) => ({ key: p.c.key, repo: p.c.repo, ref: p.ref, title: p.c.title, href: p.c.changeHref ?? p.c.href, age: ago(sinceOf(p)), at: Date.parse(sinceOf(p)), person: personName(p.c.author ?? p.c.person) }))
			.sort((a, b) => b.at - a.at);
		const teamGroups = capped(groupsOf(stopped), TEAM_STOPPED_CAP);
		/* R6-P1: every stopped change is owned by its line (listed or behind that line's toggle); "more in flight" is only what sits under no line */
		const teamShown = new Set(teamGroups.flatMap((g) => [...g.rows, ...g.extra]));
		const mineStops = stopsOf(mineRows);
		/* plumbOf stamps `at` only on the calendar day's landings; the rest get their own clock back from the change, then newest first */
		const landedAt = new Map(mineP.filter((p) => p.authored && p.state === 'landed').map((p) => [`${p.c.repo} ${p.ref}`, Date.parse(sinceOf(p))]));
		const landed = plumb.landed.map((l) => ({ ...l, at: l.at || landedAt.get(`${l.repo} ${l.ref}`) || 0 })).sort((a, b) => b.at - a.at);
		const flat = (st: WhyStop[]) => st.flatMap((x) => x.rows);
		/* the ask first (it needs you), then stop order (released -> prod), worst first inside a stop */
		const live = flat(mineStops).filter((r) => !r.rest).sort((a, b) => Number(b.ask) - Number(a.ask));
		return {
			mine: { stops: mineStops, counts: countsOf(mineRows), live, rest: flat(mineStops).filter((r) => r.rest) },
			landed,
			landedToday: landed.filter((l) => l.at > 0 && NOW.getTime() - l.at < DAY).length,
			teamLanded,
			team: {
				stops: teamStops, counts: countsOf(teamRows), stopped,
				people: new Set(teamRows.map((r) => r.person).filter(Boolean)).size,
				perStop: teamStops.map((s) => ({ col: s.col, n: s.rows.length })),
				all: flat(teamStops),
				groups: teamGroups,
				more: flat(teamStops).filter((r) => !teamShown.has(r) && !(r.rest && !r.ask)),
				rest: flat(teamStops).filter((r) => r.rest && !r.ask)
			}
		};
	});
}

export { stopName };

/** group rows (already in their order) by stop + word + cause; a group keeps the place of its first row */
export function groupsOf(rows: WhyRow[]): WhyGroup[] {
	const out: WhyGroup[] = [];
	for (const r of rows) {
		const key = `${r.col}|${r.mark}|${r.recovered}|${r.word}|${r.cause ?? ''}`;
		const g = out.find((x) => x.key === key);
		if (g) g.rows.push(r);
		else out.push({ key, col: r.col, mark: r.mark, recovered: r.recovered, word: r.word, cause: r.cause, rows: [r], hidden: 0, extra: [] });
	}
	return out;
}
/** keep the first `cap` titles across the groups (worst first); a group past the cap keeps its line and counts what it no longer lists */
function capped(groups: WhyGroup[], cap: number): WhyGroup[] {
	let left = cap;
	return groups.map((g) => { const n = Math.max(0, Math.min(left, g.rows.length)); left -= n; return { ...g, rows: g.rows.slice(0, n), hidden: g.rows.length - n, extra: g.rows.slice(n) }; });
}

/** the card rollup: how many are in flight, then the stopped ones by their word (neutral ink, FILM-BAR §5a); "10 in flight · 1 failing · 2 held" */
export function whyRollup(c: WhyCounts, detail = true): string {
	const parts = [`${c.flying} in flight`];
	if (!detail) return parts.join(' · ');
	if (c.failing) parts.push(`${c.failing} ${STATE_WORD.failed.toLowerCase()}`);
	if (c.waiting) parts.push(`${c.waiting} ${STATE_WORD.approval.toLowerCase()}`);
	if (c.held) parts.push(`${c.held} ${STATE_WORD.held.toLowerCase()}`);
	if (c.toApprove) parts.push(`${c.toApprove} to approve`);
	return parts.join(' · ');
}
