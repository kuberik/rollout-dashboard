/**
 * HOME FILM VIEW-MODEL (exp/home-film, round 8; brief: FILM-BAR.md + the coordinator's "Home up to film standards").
 * Pure composition over `homePage` (the same asks / fleet every page agrees on) and `classifyChanges` (the same change classification
 * Changes reads). Nothing is invented here; this only reshapes the facts into the film's one-line rows:
 *   needs    one row per ask: mark, app, tier, the state word (state-words.ts), the change it is about, how long, the one action
 *   tracks   one row per change of yours in flight (not already an ask): where it is on its app's environments, drawn as stops
 *   fleet    homePage's fleet (trouble elsewhere + the last deploys), unchanged
 * A track's stops: every tier before the change's column is `done`; the column is `here` in the change's state (a healthy change resting
 * there: `here` with the done dot); a change WAITING
 * (approval / held) has reached its column and the gate sits on the connector AFTER it (the film's Progress draws the held gate between
 * staging and prod, not on a place). Tiers after are `next`.
 */
import { serviceOf } from '$lib/components/new/identity/identity';
import { yourChanges } from '$lib/components/new/your-changes';
import { changesLoading } from './loading';
import { opensAtForHref } from './window-clock';
import { homePage, heldCauseOf, type HomePage, type FleetTrouble, type FleetDeploy } from '$lib/components/new/home-page';
import { classifyChanges, type PChange } from '$lib/components/new/changes-page';
import { TIERS } from '$lib/components/new/change-view';
import { approvalTarget, ago, isViewer, personName, rollouts, buildInQuestionFacts, waitClock, type HomeState, type ApprovalTarget } from '$lib/components/new/data';
import { failedWord, approvalWord, stateWord } from '$lib/components/new/state-words';
import { STATE_WORD } from '$lib/view-models/app-state-word';
import type { BeadState } from '$lib/view-models/bead';
import { beadRank } from '$lib/view-models/severity';

export type Mark = 'failed' | 'approval' | 'approval-yours' | 'held' | 'deploying' | 'checking' | 'done' | 'notreached';
export type Stop = { tier: string; kind: 'done' | 'here' | 'next'; mark: Mark };
export type Track = { stops: Stop[]; /** index of the stop the gate follows (-1 = before the first stop); null when nothing waits */ gateAfter: number | null; gateMark: Mark | null };

export type NeedRow = {
	key: string; app: string; tier: string; place: string; mark: Mark; recovered: boolean; word: string;
	ref: string | null; title: string | null; cause: string | null; age: string | null; ageAt: string | null;
	/** who wrote the change ('you' for the viewer); why it waits beyond the approval (the gate's own sentence), as main's ask card printed them */
	person: string | null; why: string | null;
	/** identity (exp/identity): the change's author LOGIN (null for the viewer), its repo and the PR/commit URL, so the meta line is ChangeIdentity's */
	author: string | null; repo: string | null; refHref: string | null;
	/** exp/home-h2: a failure in the product's own short phrase (FailureReason short / phrase / line), never the raw query the fact line quotes */
	failPhrase: string | null;
	/** the build this ask is about, printed only when the same app also has a Fleet row (each row then names its build); null = not printed */
	build: string | null;
	/** the instant the deploy window holding this place opens (ms), from the ONE clock Up next reads (window-clock.ts); null = no window holds it */
	opensAt: number | null;
	href: string; rollbackHref: string | null; approve: ApprovalTarget | null; failed: boolean; track: Track;
};
export type TrackRow = { key: string; ref: string; title: string; repo: string; app: string; /** the other services the change ships (identity serviceOf: "+N") */ more: number; href: string; /** identity (exp/identity): the PR number and the PR or commit URL the meta line links */ prNumber: number | null; refHref: string | null; mark: Mark; recovered: boolean; word: string; age: string; track: Track; where: string };
export type HomeFilm = { /** Fleet row key -> its build, for the rows whose app is also an ask on a different build (see NeedRow.build) */ fleetBuilds: Record<string, string>; needs: NeedRow[]; tracks: TrackRow[]; fleet: { trouble: FleetTrouble[]; deploys: FleetDeploy[] }; landedToday: HomePage['landedToday']; calm: boolean; /** the viewer's GitHub changes are still loading: draw skeletons, no count, no "Nothing" (loading.ts) */ loading: boolean;
	counts: { needs: number; failing: number; toApprove: number; tracks: number; elsewhereFailing: number; elsewhereHeld: number; elsewhereMoving: number } };

const tierRank = (t: string) => TIERS.indexOf(t as never);
const ordered = (ts: readonly string[]): string[] => [...new Set(ts)].filter((t) => tierRank(t) >= 0).sort((a, b) => tierRank(a) - tierRank(b));
const markOf = (s: BeadState | string, recovered = false): Mark =>
	s === 'failed' ? 'failed' : s === 'approval-yours' ? 'approval-yours' : s === 'approval' ? 'approval' : s === 'held' ? 'held' : s === 'deploying' ? 'deploying' : s === 'checking' ? 'checking' : recovered ? 'failed' : 'done';
const WAITS = new Set(['approval', 'approval-yours', 'held']);

/** the stops of a change in `tiers`, at `col` ('merged' or a tier) in `state` (see the file comment) */
export function trackOf(tiers: readonly string[], col: string, state: BeadState | string): Track {
	const ts = ordered(tiers.length ? tiers : TIERS);
	const at = col === 'merged' ? -1 : ts.indexOf(col);
	const waits = WAITS.has(state);
	const stops: Stop[] = ts.map((tier, i) => {
		if (i < at || (waits && i === at)) return { tier, kind: 'done', mark: 'done' };
		/* healthy where it is, moving on later: that stop is still where the change IS (named, raised), with the done dot */
		if (i === at && state === 'healthy') return { tier, kind: 'here', mark: 'done' };
		if (i === at) return { tier, kind: 'here', mark: markOf(state) };
		return { tier, kind: 'next', mark: 'notreached' };
	});
	return waits ? { stops, gateAfter: at, gateMark: markOf(state) } : { stops, gateAfter: null, gateMark: null };
}

/** a change's one word: the product's state words (state-words.ts / app-state-word.ts), never a private table */
export function wordOf(p: Pick<PChange, 'state' | 'ride'>, hs: HomeState, recovered: boolean): string {
	switch (p.state) {
		case 'failed': return failedWord(recovered);
		case 'approval-yours': return approvalWord(true);
		case 'approval': return approvalWord(false);
		case 'held': { const r = p.ride.row; return (r && heldCauseOf(r as never, hs)) ?? STATE_WORD.held; }
		case 'deploying': return STATE_WORD.deploying;
		case 'checking': return STATE_WORD.checking;
		default: return stateWord('done') ?? 'Deployed';
	}
}

export function homeFilm(hs: HomeState): HomeFilm {
	const P = homePage(hs);
	const { mineP, teamP } = classifyChanges(hs);
	const byRow = new Map<string, PChange>();
	for (const p of [...mineP, ...teamP]) if (p.ride.row && !byRow.has(p.ride.row.key)) byRow.set(p.ride.row.key, p);

	const Roll = rollouts(hs);
	/* An approval releases the change(s) behind its gate, and /changes lists THOSE changes (Attention). Home names the one the ask itself names (r2 D3: Attention's head is the same change), so one ask is the same ref, title and person on both pages (stress: "#46 Paul Stevens", not the build's #70). */
	const askedBy = (key: string, ref: string | null | undefined): PChange | null => { const riders = [...mineP, ...teamP].filter((p) => p.state !== 'landed' && p.ride.row?.key === key); return riders.find((p) => !ref || p.ref === ref) ?? riders[0] ?? null; };
	const needs: NeedRow[] = P.asks.map((a) => {
		const p = byRow.get(a.key);
		const by = a.failed ? null : askedBy(a.key, a.id.ref);
		/* the app's OWN environments (the rollouts it has), never a tier it lacks: a strip draws only what exists */
		const own = ordered(Roll.rows.filter((r) => r.app === a.app).map((r) => r.tier));
		const tiers = own.length ? own : p?.c.tiers?.length ? p.c.tiers : TIERS.slice(0, tierRank(a.row.tier) + 1);
		const recovered = a.failed && !!a.row.failure?.recovered;
		const track = a.failed ? trackOf(tiers, a.row.tier, 'failed') : trackOf(tiers, p?.col ?? 'merged', 'approval-yours');
		return {
			key: a.key, app: a.app, tier: a.row.tier, place: a.model.place, failed: a.failed, recovered,
			mark: a.failed ? 'failed' : 'approval-yours',
			word: a.failed ? failedWord(recovered) : approvalWord(true),
			ref: a.id.ref ?? by?.ref ?? null, title: by ? by.c.title : (a.id.title ?? null),
			cause: a.failed ? (a.model.fact?.name ?? null) : null,
			person: a.id.you ? 'you' : (a.id.person ?? null), why: a.model.fact?.message ?? null, build: null,
			author: a.id.you ? null : (a.id.login ?? a.id.person ?? null), repo: by ? by.c.repo : (p?.c.repo ?? null),
			refHref: by ? (by.c.prHref ?? by.c.commitHref ?? null) : p && p.ref === a.id.ref ? (p.c.prHref ?? p.c.commitHref ?? null) : null,
			failPhrase: a.failed ? (a.row.failure?.line ?? a.row.failure?.phrase ?? a.row.failure?.check ?? null) : null,
			age: a.model.forAge, /* an approval's clock is the wait clock its "for 1h" is printed from (home-page.ts askOf), so askUrgency can order the longest wait first */
			ageAt: a.model.forAgeAt ?? (a.failed ? null : (waitClock(a.row, hs) ?? null)),
			opensAt: a.failed ? null : opensAtForHref(a.href),
			href: a.href, rollbackHref: a.rollbackHref, approve: a.failed ? null : approvalTarget(a.row, hs), track
		};
	});

	const askKeys = new Set(P.asks.map((a) => a.key));
	/* ONE rule with /changes (new/in-flight.ts, over changes-why's rows): not an ask, not resting at its stop */
	const flying = yourChanges(hs).inFlight; /* identity r3: the one Your changes model (new/your-changes.ts), shared with /changes */
	/* identity r3: Your changes = what the viewer wrote (changes-page.ts yourChangesP's rule) */
	const live = mineP.filter((p) => p.authored && p.state !== 'landed' && !(p.ride.row && askKeys.has(p.ride.row.key)) && flying.has(p.c.key));
	const tracks: TrackRow[] = live
		/* what is doing something first (failing, waiting, moving: the product's one severity order), then the newest */
		.sort((a, b) => beadRank(a.state) - beadRank(b.state) || Date.parse(b.c.mergedAt) - Date.parse(a.c.mergedAt))
		.map((p) => {
			const recovered = p.state === 'failed' && !!p.c.failure?.recovered;
			return {
				key: p.c.key, ref: p.ref, title: p.c.title, repo: p.c.repo, ...serviceOf(p), prNumber: p.c.prNumber ?? null, refHref: p.c.prHref ?? p.c.commitHref ?? null,
				href: p.c.changeHref ?? p.c.href, mark: markOf(p.state, recovered), recovered, word: wordOf(p, hs, recovered), age: ago(p.c.mergedAt) ?? '',
				track: trackOf(p.c.tiers ?? [], p.col, p.state), where: p.c.where ?? ''
			};
		});

	const t = P.fleet.trouble;
	/* An app that is both an ask and a Fleet row (billing-edge: 5.8.0-62 waits for your prod approval AND is held in staging by Business hours,
	   which still runs 5.7.1-61): each row names its build, so the two read as one build in two places, not one place saying two things.
	   And the ask's track only claims the tiers that RUN the build: a tier on another build is ahead (or held, when it holds this build). */
	const fleetBuilds: Record<string, string> = {};
	const R = rollouts(hs);
	const buildAt = (row: { app: string; href: string; version?: string | null }) => buildInQuestionFacts(row)?.build ?? row.version ?? null;
	for (const n of needs) {
		const ask = P.asks.find((a) => a.key === n.key)!;
		const askBuild = n.failed ? (ask.row.version ?? null) : (n.approve?.build ?? buildAt(ask.row));
		if (!askBuild) continue;
		n.track = { ...n.track, stops: n.track.stops.map((st) => {
			if (st.kind !== 'done') return st;
			const here = R.rows.filter((r) => r.app === n.app && r.tier === st.tier);
			if (!here.length || here.some((r) => r.version === askBuild)) return st;
			return here.some((r) => buildAt(r) === askBuild) ? { ...st, kind: 'next' as const, mark: 'held' as const } : { ...st, kind: 'next' as const, mark: 'notreached' as const };
		}) };
		for (const f of t.filter((x) => x.app === n.app)) {
			const row = R.rows.find((r) => r.href === f.href) ?? null;
			const fb = row ? (row.group === 'failed' ? row.version : buildAt(row)) : null;
			if (fb) { n.build = askBuild; fleetBuilds[f.key] = fb; }
		}
	}
	return {
		fleetBuilds,
		needs, tracks, fleet: P.fleet, landedToday: P.landedToday, calm: P.calm, loading: changesLoading(),
		counts: {
			needs: needs.length, failing: P.counts.failing, toApprove: P.counts.toApprove, tracks: tracks.length,
			elsewhereFailing: t.filter((x) => x.mark === 'failed' && !x.recovered).length,
			elsewhereHeld: t.filter((x) => x.mark === 'held' || x.mark === 'approval').length,
			elsewhereMoving: t.filter((x) => x.mark === 'deploying' || x.mark === 'checking').length
		}
	};
}

/**
 * exp/home-h2 (Luka 2026-12-03, "what happens when several things need attention at once"): THE ASK URGENCY ORDER, one function.
 *   0 a live failure in prod · 1 a live failure anywhere else · 2 an approval, the one waiting longest first · 3 a failure whose checks are OK again
 * Ties keep the input order (homePage's, itself the roster's urgency). The Spotlight is `askUrgency(needs)[0]`.
 */
export function askRank(n: Pick<NeedRow, 'failed' | 'recovered' | 'tier'>): number {
	if (n.failed && !n.recovered) return n.tier === 'prod' ? 0 : 1;
	return n.failed ? 3 : 2;
}
export function askUrgency<T extends Pick<NeedRow, 'failed' | 'recovered' | 'tier' | 'ageAt'>>(needs: readonly T[]): T[] {
	const since = (n: T) => (n.ageAt ? Date.parse(n.ageAt) : Number.POSITIVE_INFINITY);
	return needs.map((n, i) => ({ n, i })).sort((a, b) => askRank(a.n) - askRank(b.n) || (askRank(a.n) === 2 ? since(a.n) - since(b.n) : 0) || a.i - b.i).map((x) => x.n);
}

/**
 * exp/home-h2 (Luka: "your changes section looks a bit buggy cramming those environments in"): a change's progress as a METER, no env
 * labels per row. One segment per environment of its app, in flow order: `passed` (reached and left behind), `at` (where the change is
 * now: the place it runs in, or the place a gate keeps it out of), `ahead`. `where` names the one environment the row prints; `word` is
 * the state word (title / aria only: the row's mark already draws it). Model: `trackOf`'s stops, unchanged.
 */
export type MeterSeg = { tier: string; kind: 'passed' | 'at' | 'ahead' };
export type Meter = { segs: MeterSeg[]; where: string; reached: number; total: number };
export function meterOf(track: Track): Meter {
	const s = track.stops;
	/* a waiting change sits AT the place its gate guards (the stop after gateAfter); otherwise at its `here` stop, else past the last done stop */
	let at = track.gateAfter !== null ? track.gateAfter + 1 : s.findIndex((x) => x.kind === 'here');
	if (at < 0) { const lastDone = s.map((x) => x.kind).lastIndexOf('done'); at = lastDone; }
	at = Math.min(Math.max(at, 0), s.length - 1);
	const segs = s.map((x, i): MeterSeg => ({ tier: x.tier, kind: i === at ? 'at' : i < at && x.kind === 'done' ? 'passed' : i < at ? 'ahead' : 'ahead' }));
	return { segs, where: s[at]?.tier ?? '', reached: segs.filter((x) => x.kind !== 'ahead').length, total: s.length };
}
