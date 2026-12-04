/**
 * ?opt=why, THE ENVIRONMENT AS AN OBJECT (envs-r10, 2026-12-03; .work/review/film-restyle/ENVIRONMENTS-WHY.md). Luka: "ask yourself why
 * would user even want to visit environments page". Apps and Rollouts answer "how is my app"; this page answers questions about the
 * ENVIRONMENT itself, per env:
 *   1. can things go in right now? (its deploy window and next change, its gates, a wave mid-flight)            -> `entry`
 *   2. is it healthy as a place? (which places / regions have trouble)                                           -> `places`, `waves`
 *   3. what is waiting to enter it? (apps on a newer build in the previous env, and what holds each)             -> `waiting`
 *   4. how is it set up? (places, wave order, rules), one click away                                             -> `setup`
 * FILM-BAR §5c: every part is a count, a state or "what's next"; nothing grows with the number of deploys, and `waiting` is listed only
 * on demand. Truth sources: `placeHolds` (places, waves, builds), `appLine` (each app's state word and cause at a place, the pipeline's own),
 * `gatesOf` (the rules), `heldCauses` (a window's opening clock), `appOrder` (the catalogue order that says which build is newer).
 * Pure over the data layer, so it is unit-tested (why-model.test.ts); EnvsWhy.svelte only draws.
 */
import { apps, placeHolds, heldCauses, rollouts, windowOpens, gatesOf, appOrder, TIERS, TIER_NAME, type HomeState, type TierKey, type PlaceHold } from '../data';
import { appLine, causeIndex, byLook, type AppLine, type Causes } from './pipeline';
import { formatTimeAgoCompact } from '$lib/utils';
import { tallies, partsOf, type Tally, type Parts, type StageMark } from './stage-model';
import { MARK_OF } from './pipeline';
import { STATE_WORD } from '$lib/view-models/app-state-word';
import { windowNameOf } from '$lib/view-models/window-words';

export type WhyPlace = {
	key: string; tier: TierKey;
	/** the place's name: the env's own name for a one-place env, the region otherwise */
	label: string;
	wave: number | null;
	/** the env page of the place (`/envs/prod-<region>` for a prod region, `/envs/<tier>` otherwise) */
	href: string;
	/** apps that run here */
	total: number;
	parts: Parts;
	/** apps here that need a PERSON: failing, rolled back, or held by a cause other than the deploy window (a window-held app waits on the clock, not on anyone) */
	person: number;
	/** the apps here that need a look (the place's lines after ruleLine(), never the healthy ones), worst first (pipeline `byLook`); the env page's tile drawer lists them */
	apps: AppLine[];
	/** the mark of the worst app here; 'passed' when every app is healthy */
	mark: StageMark | null;
	tallies: Tally[];
	/** ONE word for the tile with its count, the worst state of the place ("3 failing", "2 deploying", "Rolled back", "Healthy") and the mark that state uses everywhere else */
	word: PlaceWord;
};
export type PlaceWord = { text: string; kind: Tally['kind']; mark: StageMark };
export type WhyWave = { wave: number; places: WhyPlace[]; mark: StageMark | null; /** one word: "Healthy", "3 failing", "2 deploying" */ word: string; moving: boolean };
/** A COLUMN of the canvas (an env, or one wave of Prod): the places that need a look as tiles, worst first, the healthy ones folded to one count. */
export type WhyColumn = {
	key: string; tier: TierKey; wave: number | null;
	/** every place of the column */
	total: number;
	/** every place that needs a look (failing, held, rolled back, moving), worst first: a column with ONE place always lists it, healthy or not */
	lookAll: WhyPlace[];
	/** the first LOOK_CAP of `lookAll`: the tiles drawn; the rest fold to "N more need a look" (`more`), so the column is the same height at 23 or 214 apps */
	look: WhyPlace[];
	more: number;
	/** healthy places folded to one tile (0 when the single place of the column is itself listed) */
	healthy: number;
	/** places in `lookAll` that are not merely the healthy single place */
	needLook: number;
	/** places that need a PERSON: failing, held or rolled back (deploying / checking places are moving on their own and are not counted) */
	attn: number;
	/** no place needs a look: the connector out of the column draws green */
	clean: boolean;
};
export const LOOK_CAP = 4;
/** the env page draws up to this many tiles per column (the index keeps LOOK_CAP) */
export const PAGE_LOOK_CAP = 8;
/** "in 7h": how long until a window opens, in the product's compact units (`formatTimeAgoCompact` read forwards; formatWhen's `relative` only speaks of the past); null when the instant is unknown or not in the future */
export function opensInOf(opensAt: string | null | undefined, now: Date = new Date()): string | null {
	if (!opensAt) return null;
	const t = new Date(opensAt);
	if (Number.isNaN(t.getTime()) || t.getTime() <= now.getTime()) return null;
	return `in ${formatTimeAgoCompact(now.toISOString(), t)}`;
}
export type Rule = { kind: 'schedule' | 'approval' | 'dependency' | 'promotion' | 'other'; name: string; /** apps it holds in this env right now */ holding: number };
export type Entry = {
	/** the env's deploy window: null when no place here has one (deploys any time) */
	window: { name: string; open: boolean; /** "opens Mon 09:00 UTC", when the controller published the transition */ opens: string | null; /** the relative half of the opening instant ("in 7h"); null when unknown */ opensIn: string | null } | null;
	/** apps here waiting for a person's approval, and apps held by a rule a person must clear (dependency, check, a failure upstream); never the window alone (r7) */
	approvals: number; held: number;
	/** a wave mid-flight (prod with waves): "Wave 2 of 3" and its moving word; null when no wave moves */
	wave: { n: number; of: number; word: string } | null;
	/** ONE short line under the env tag: "Closed to new deploys · opens <clock>", "Open", or "Any time" when no place here has a window */
	line: string;
	/** the same line as two one-line rows: row 1 the state ("Closed to new deploys", "Open", "Any time"), row 2 the clock ("opens Mon 09:00 UTC"), null when none */
	l1: string; l2: string | null;
	/** the held (pause) mark is drawn beside the line only when the window is closed */
	closed: boolean;
};
export type Waiting = { app: string; /** the build in the previous env */ from: string | null; /** the build here */ to: string | null; /** what holds it here, in the pipeline's words; null = it is simply next in line */ cause: string | null; href: string; mark: StageMark; /** the app is rolled back here: drawn with the undo mark, like the tile */ rolledBack: boolean };
export type WhyEnv = {
	tier: TierKey; title: string; href: string;
	/** the env before this one in flow order (where `waiting` comes from); null for the first */
	prev: TierKey | null;
	places: WhyPlace[];
	/** prod's waves in order (each a sub-step); [] when the env has one wave */
	waves: WhyWave[];
	/** the canvas columns: one, or one per wave of Prod */
	columns: WhyColumn[];
	/** place basis (an app is counted once per place it runs in), the SAME basis as every tile: the sum of the tiles' counts is the env's count */
	counts: { failing: number; held: number; rolledBack: number; moving: number; needLook: number; attn: number };
	total: number; tallies: Tally[]; mark: StageMark | null;
	entry: Entry;
	waiting: Waiting[];
	setup: { places: number; waves: number; rules: Rule[] };
};

const worstMark = (ls: readonly AppLine[]): StageMark | null => { const w = [...ls].sort(rankOf)[0]; return !ls.length ? null : w.look === 'healthy' ? 'passed' : MARK_OF[w.key]; };
const LOOK_RANK = ['failing', 'held', 'moving', 'healthy'];
const rankOf = (a: AppLine, b: AppLine) => LOOK_RANK.indexOf(a.look) - LOOK_RANK.indexOf(b.look);

/**
 * ONE MEANING OF "HELD" (envs-r10 round 7, coordinator's binding decision): the deploy window is drawn ONLY on the env's window line
 * ("Closed to new deploys · opens …"). An app held by the window alone waits on the clock, not on a person: on the tiles it counts as at rest (it
 * runs its current build healthily), and in the waiting list it reads "Next in line". A tile's "held" is a hold a PERSON must clear (approval,
 * dependency, check, a failure upstream in its wave), so the tiles and the rollup agree.
 */
export const windowOnly = (l: AppLine): boolean => l.key === 'held' && l.causeKind === 'schedule';
const ruleLine = (l: AppLine): AppLine => (windowOnly(l) ? { ...l, key: 'rest', look: 'healthy', word: 'Deployed', cause: null, causeKind: null } : l);
export const APPROVAL_WORD = 'Needs approval';

const isAttn = (p: WhyPlace) => (p.person ?? 0) > 0;
const isLook = (p: WhyPlace) => p.parts.failing + p.parts.held + p.parts.rolledBack + p.parts.moving > 0;
/** worst first: failing, then held / rolled back, then moving; the bigger count first, then by name */
const placeRank = (p: WhyPlace) => (p.parts.failing ? 0 : p.parts.held || p.parts.rolledBack ? 1 : 2);
const placeWeight = (p: WhyPlace) => p.parts.failing + p.parts.held + p.parts.rolledBack + p.parts.moving;
export function columnOf(tier: TierKey, wave: number | null, ps: WhyPlace[], cap = LOOK_CAP): WhyColumn {
	const solo = ps.length === 1;
	const lookAll = ps.filter((p) => solo || isLook(p)).sort((a, b) => placeRank(a) - placeRank(b) || placeWeight(b) - placeWeight(a) || a.label.localeCompare(b.label));
	return {
		key: wave ? `${tier}-w${wave}` : tier, tier, wave, total: ps.length, lookAll, look: lookAll.slice(0, cap), more: Math.max(0, lookAll.length - cap),
		healthy: ps.filter((p) => !isLook(p)).length - (solo && !isLook(ps[0]) ? 1 : 0),
		needLook: ps.filter(isLook).length, attn: ps.filter(isAttn).length, clean: !ps.some(isLook)
	};
}

/**
 * The tile's ONE word (FILM-BAR 6): the worst tally of the place, in the product's state words (STATE_WORD). A moving place never says "in progress": it
 * takes the dominant moving key's word (Deploying, else Checking) and that key's mark, the same on every estate; one rolled-back app reads "Rolled back".
 */
export function placeWord(ls: readonly AppLine[]): PlaceWord {
	const t = tallies(ls)[0];
	if (!t) return { text: 'No apps', kind: 'healthy', mark: 'passed' };
	if (t.kind === 'healthy') return { text: 'Healthy', kind: 'healthy', mark: 'passed' };
	if (t.kind === 'rolledBack') return { text: t.n === 1 ? STATE_WORD.rolledBack : t.text, kind: t.kind, mark: t.mark };
	if (t.kind === 'moving') {
		const mv = ls.filter((l) => l.look === 'moving');
		const n = (k: string) => mv.filter((l) => l.key === k).length;
		const key = (n('deploying') >= n('checking') && n('deploying') > 0 ? 'deploying' : n('checking') > 0 ? 'checking' : mv[0]?.key ?? 'deploying') as 'deploying' | 'checking';
		return { text: `${n(key)} ${STATE_WORD[key].toLowerCase()}`, kind: t.kind, mark: MARK_OF[key] };
	}
	if (t.kind === 'held') {
		/* HELD says its cause kind: held for approval = "Needs approval" with the approval mark (never "waiting": that word is the connector's queue); any other rule hold (a dependency, a check) = "N held" with the pause mark. Window-only holds never reach here (ruleLine). */
		const hold = ls.filter((l) => l.look === 'held' && l.key !== 'rolledBack');
		const ap = hold.filter((l) => l.key === 'approval').length;
		if (ap > 0 && ap === hold.length) return { text: ap === 1 ? APPROVAL_WORD : `${ap} need approval`, kind: t.kind, mark: 'approval' };
	}
	return { text: t.text, kind: t.kind, mark: t.mark };
}

/**
 * THE ROLLUP, traceable: it names the places it counts, in tile order (env order, column order, worst first). A place counts when a PERSON must act on it
 * (`person`: failing, rolled back, held by approval / dependency / check, never held by the deploy window alone). The text counts them in ONE noun
 * ("1 place needs a look", "5 places need a look"); zero: "No place needs a look" while something moves, else "Every place healthy".
 */
export function rollupOf(E: readonly WhyEnv[]): { places: string[]; text: string } {
	const places = E.flatMap((e) => e.columns.flatMap((c) => c.lookAll.filter((p) => p.person > 0).map((p) => p.label)));
	const moving = E.some((e) => e.counts.needLook > 0);
	/* ONE noun (r7): the card's rollup counts places; the tiles below name them */
	const text = places.length === 0 ? (moving ? 'No place needs a look' : 'Every place healthy') : places.length === 1 ? '1 place needs a look' : `${places.length} places need a look`;
	return { places, text };
}

/** the catalogue index of a build (oldest first); -1 when it is not in the catalogue */
const idx = (order: string[], b: string | null) => (b ? order.indexOf(b) : -1);

export function whyEnvs(hs: HomeState, cap = LOOK_CAP): WhyEnv[] {
	const causes: Causes = causeIndex(hs);
	const all = apps(hs).items.map((a) => ({ app: a.app, places: placeHolds(a.app, hs) }));
	const tiers = (TIERS as readonly TierKey[]).filter((t) => all.some((a) => a.places.some((p) => p.tier === t)));
	const gates = all.map((a) => ({ app: a.app, gates: gatesOf(a.app, hs) }));
	/* a window's opening clock per env, from the model's own needs-you facts (`window.opensAt`, the schedule's nextTransition), read per ROW: heldCauses keeps only the first
	   row's clock per cause and a prod row held by approval AND the window carries its clock on the same fact, so reading every row finds prod's. */
	const R = rollouts(hs);
	const ny = new Map(R.c.m.fleet.needsYou.map((n) => [`${n.app}@${n.env}`, n]));
	const windowClock = new Map<string, string>();
	const windowIn = new Map<string, string | null>();
	for (const r of R.rows) {
		if (windowClock.has(r.tier)) continue;
		const n = ny.get(r.key) ?? r.regions.map((g) => ny.get(`${r.app}@${r.tier}-${g}`)).find((x) => !!x);
		const win = n?.facts.window;
		const opens = win ? windowOpens(win) : null;
		if (opens) { windowClock.set(r.tier, opens); windowIn.set(r.tier, opensInOf(win!.opensAt)); }
	}
	for (const t of tiers) if (!windowClock.has(t)) windowClock.set(t, heldCauses(hs, t).find((h) => h.window?.opens)?.window?.opens ?? '');

	return tiers.map((tier, ti): WhyEnv => {
		const here = all.map((a) => ({ app: a.app, all: a.places, places: a.places.filter((p) => p.tier === tier) })).filter((a) => a.places.length);
		/* each app once, on its worst state across this env's places */
		const lines = here.map((a) => appLine(a.app, a.places, causes, a.all));
		/* PLACES: every distinct place label of this env, with the apps that run there */
		const byPlace = new Map<string, { p: PlaceHold; rows: { app: string; p: PlaceHold; all: PlaceHold[] }[] }>();
		for (const a of here) for (const p of a.places) {
			const k = p.label;
			const e = byPlace.get(k) ?? { p, rows: [] };
			e.rows.push({ app: a.app, p, all: a.all });
			byPlace.set(k, e);
		}
		const places: WhyPlace[] = [...byPlace.entries()].map(([label, e]) => {
			const ls = e.rows.map((r) => ruleLine(appLine(r.app, [r.p], causes, r.all)));
			const one = byPlace.size === 1;
			return { key: `${tier}:${label}`, tier, label: one || label === 'default' ? tier : label, wave: tier === 'prod' ? (e.rows.find((r) => r.p.wave?.multi)?.p.wave?.wave ?? 1) : null, href: !one && tier === 'prod' ? `/envs/prod-${label}` : `/envs/${tier}`, total: ls.length, parts: partsOf(ls), person: ls.filter((l) => l.look === 'failing' || l.look === 'held').length, apps: ls.filter((l) => l.look !== 'healthy').sort(byLook), mark: worstMark(ls), tallies: tallies(ls), word: placeWord(ls) };
		}).sort((a, b) => (a.wave ?? 0) - (b.wave ?? 0) || a.label.localeCompare(b.label));
		/* WAVES (prod): sub-steps in order */
		const waveNs = [...new Set(places.map((p) => p.wave).filter((w): w is number => w != null))].sort((a, b) => a - b);
		const waves: WhyWave[] = waveNs.length > 1 ? waveNs.map((w) => {
			const ls = here.flatMap((a) => { const ps = a.places.filter((p) => (p.wave?.wave ?? 1) === w); return ps.length ? [ruleLine(appLine(a.app, ps, causes, a.all))] : []; });
			const t = tallies(ls)[0];
			return { wave: w, places: places.filter((p) => p.wave === w), mark: worstMark(ls), word: t ? (t.kind === 'healthy' ? 'Healthy' : t.text) : 'No apps', moving: ls.some((l) => l.look === 'moving') };
		}) : [];
		/* ENTRY: the window, the gates, the wave in flight */
		const envGates = gates.flatMap((g) => g.gates.map((x) => ({ app: g.app, g: x })));
		const placeNames = new Set(here.flatMap((a) => a.places.map((p) => p.place)));
		const inTier = (ps: string[]) => ps.some((p) => placeNames.has(p));
		const sched = envGates.filter((x) => x.g.kind === 'schedule' && inTier(x.g.places));
		const winHeld = lines.filter((l) => l.causeKind === 'schedule').length;
		const window = sched.length ? { name: windowNameOf(sched[0].g.name) ?? sched[0].g.name, open: winHeld === 0 && !sched.some((x) => inTier(x.g.holdsAt)), opens: windowClock.get(tier) || null, opensIn: windowIn.get(tier) ?? null } : null;
		const movingWave = waves.find((w) => w.moving);
		/* ONE line under the env tag (designer r3): closed -> "Closed to new deploys · opens <clock>" (true beside places still deploying: the tiles already say Deploying), open -> "Open", no window -> "Any time" */
		const closed = !!window && !window.open;
		const line = !window ? 'Any time' : window.open ? 'Open' : window.opens ? `Closed to new deploys · ${window.opens}` : 'Closed to new deploys';
		const entry: Entry = {
			window, line, closed, l1: !window ? 'Any time' : window.open ? 'Open' : 'Closed to new deploys', l2: window && !window.open ? window.opens : null,
			approvals: lines.filter((l) => l.key === 'approval').length,
			held: places.reduce((n, p) => n + p.parts.held, 0),
			wave: movingWave ? { n: movingWave.wave, of: waves.length, word: movingWord(here, movingWave.wave, causes) } : null
		};
		/* WAITING TO ENTER: apps whose build in the previous env is newer than the one here */
		const prev = ti > 0 ? tiers[ti - 1] : null;
		const waiting: Waiting[] = [];
		if (prev) for (const a of here) {
			const before = a.all.filter((p) => p.tier === prev);
			if (!before.length) continue;
			/* an app already entering (deploying / checking at any place here) is on the tiles, not waiting */
			if (a.places.some((p) => appLine(a.app, [p], causes, a.all).look === 'moving')) continue;
			const order = appOrder(a.app, hs);
			const newestBefore = before.map((p) => p.deployedBuild).sort((x, y) => idx(order, y) - idx(order, x))[0] ?? null;
			const oldestHere = a.places.map((p) => p.deployedBuild).sort((x, y) => idx(order, x) - idx(order, y))[0] ?? null;
			if (idx(order, newestBefore) <= idx(order, oldestHere)) continue;
			const l = appLine(a.app, a.places, causes, a.all);
			/* the word, in priority: the app's own adverse state here (it keeps the newer build out) > a hold a person must clear ("Needs approval", or the pipeline's
			   words for a dependency / check) > "Next in line" (null). The closed window is NOT a cause here: the window line above already says it (r7). */
			const r = ruleLine(l);
			const adverse = r.look === 'failing' || r.key === 'rolledBack';
			const cause0 = adverse ? (r.cause ?? r.word) : r.key === 'approval' ? APPROVAL_WORD : r.look === 'held' ? (r.cause ?? r.word) : null;
			waiting.push({ app: a.app, from: newestBefore, to: oldestHere, cause: cause0, href: l.href, mark: r.look === 'healthy' || r.look === 'moving' ? 'passed' : MARK_OF[r.key], rolledBack: r.key === 'rolledBack' });
		}
		waiting.sort((x, y) => Number(!x.cause) - Number(!y.cause) || x.app.localeCompare(y.app));
		/* SETUP: the rules guarding this env, each once */
		const rules = new Map<string, Rule>();
		for (const x of envGates) {
			if (!inTier(x.g.places)) continue;
			const name = x.g.kind === 'schedule' ? (windowNameOf(x.g.name) ?? x.g.name) : x.g.label?.kind === 'named' ? x.g.label.text : x.g.name;
			const k = `${x.g.kind}|${name}`;
			const r = rules.get(k) ?? { kind: x.g.kind, name, holding: 0 };
			if (inTier(x.g.holdsAt)) r.holding += 1;
			rules.set(k, r);
		}
		const columns = waves.length > 1 ? waves.map((w) => columnOf(tier, w.wave, w.places, cap)) : [columnOf(tier, null, places, cap)];
		const sum = (f: (p: WhyPlace) => number) => places.reduce((n, p) => n + f(p), 0);
		const counts = { failing: sum((p) => p.parts.failing), held: sum((p) => p.parts.held), rolledBack: sum((p) => p.parts.rolledBack), moving: sum((p) => p.parts.moving), needLook: columns.reduce((n, c) => n + c.needLook, 0), attn: columns.reduce((n, c) => n + c.attn, 0) };
		return {
			tier, title: TIER_NAME[tier] ?? tier, href: `/envs/${tier}`, prev, places, waves, columns, counts,
			total: lines.length, tallies: tallies(lines), mark: worstMark(lines), entry, waiting,
			setup: { places: places.length, waves: Math.max(1, waves.length), rules: [...rules.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)) }
		};
	});
}

/** the moving word of one wave ("Deploying", "Checking", or "In progress" when mixed), from app-state-word */
function movingWord(here: { app: string; places: PlaceHold[]; all: PlaceHold[] }[], w: number, causes: Causes): string {
	const ks = new Set(here.flatMap((a) => { const ps = a.places.filter((p) => (p.wave?.wave ?? 1) === w); return ps.length ? [appLine(a.app, ps, causes, a.all)] : []; }).filter((l) => l.look === 'moving').map((l) => l.key));
	return ks.size === 1 ? STATE_WORD[[...ks][0] as 'deploying'] : 'In progress';
}
