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
import { apps, placeHolds, heldCauses, gatesOf, appOrder, TIERS, TIER_NAME, type HomeState, type TierKey, type PlaceHold } from '../data';
import { appLine, causeIndex, type AppLine, type Causes } from './pipeline';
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
	/** the mark of the worst app here; 'passed' when every app is healthy */
	mark: StageMark | null;
	tallies: Tally[];
};
export type WhyWave = { wave: number; places: WhyPlace[]; mark: StageMark | null; /** one word: "Healthy", "3 failing", "2 deploying" */ word: string; moving: boolean };
export type Rule = { kind: 'schedule' | 'approval' | 'dependency' | 'promotion' | 'other'; name: string; /** apps it holds in this env right now */ holding: number };
export type Entry = {
	/** the env's deploy window: null when no place here has one (deploys any time) */
	window: { name: string; open: boolean; /** "opens Mon 09:00 UTC", when the controller published the transition */ opens: string | null } | null;
	/** apps here waiting for a person's approval, and apps held by a rule (window, dependency, check) */
	approvals: number; held: number;
	/** a wave mid-flight (prod with waves): "Wave 2 of 3" and its moving word; null when no wave moves */
	wave: { n: number; of: number; word: string } | null;
};
export type Waiting = { app: string; /** the build in the previous env */ from: string | null; /** the build here */ to: string | null; /** what holds it here, in the pipeline's words; null = it is simply next in line */ cause: string | null; href: string; mark: StageMark };
export type WhyEnv = {
	tier: TierKey; title: string; href: string;
	/** the env before this one in flow order (where `waiting` comes from); null for the first */
	prev: TierKey | null;
	places: WhyPlace[];
	/** prod's waves in order (each a sub-step); [] when the env has one wave */
	waves: WhyWave[];
	total: number; tallies: Tally[]; mark: StageMark | null;
	entry: Entry;
	waiting: Waiting[];
	setup: { places: number; waves: number; rules: Rule[] };
};

const worstMark = (ls: readonly AppLine[]): StageMark | null => { const w = [...ls].sort(rankOf)[0]; return !ls.length ? null : w.look === 'healthy' ? 'passed' : MARK_OF[w.key]; };
const LOOK_RANK = ['failing', 'held', 'moving', 'healthy'];
const rankOf = (a: AppLine, b: AppLine) => LOOK_RANK.indexOf(a.look) - LOOK_RANK.indexOf(b.look);

/** the catalogue index of a build (oldest first); -1 when it is not in the catalogue */
const idx = (order: string[], b: string | null) => (b ? order.indexOf(b) : -1);

export function whyEnvs(hs: HomeState): WhyEnv[] {
	const causes: Causes = causeIndex(hs);
	const all = apps(hs).items.map((a) => ({ app: a.app, places: placeHolds(a.app, hs) }));
	const tiers = (TIERS as readonly TierKey[]).filter((t) => all.some((a) => a.places.some((p) => p.tier === t)));
	const gates = all.map((a) => ({ app: a.app, gates: gatesOf(a.app, hs) }));
	const windowClock = new Map<string, string>();
	for (const h of heldCauses(hs)) if (h.window?.opens) for (const r of h.rows) if (!windowClock.has(r.tier)) windowClock.set(r.tier, h.window.opens);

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
			const ls = e.rows.map((r) => appLine(r.app, [r.p], causes, r.all));
			const one = byPlace.size === 1;
			return { key: `${tier}:${label}`, tier, label: one || label === 'default' ? tier : label, wave: tier === 'prod' ? (e.rows.find((r) => r.p.wave?.multi)?.p.wave?.wave ?? 1) : null, href: !one && tier === 'prod' ? `/envs/prod-${label}` : `/envs/${tier}`, total: ls.length, parts: partsOf(ls), mark: worstMark(ls), tallies: tallies(ls) };
		}).sort((a, b) => (a.wave ?? 0) - (b.wave ?? 0) || a.label.localeCompare(b.label));
		/* WAVES (prod): sub-steps in order */
		const waveNs = [...new Set(places.map((p) => p.wave).filter((w): w is number => w != null))].sort((a, b) => a - b);
		const waves: WhyWave[] = waveNs.length > 1 ? waveNs.map((w) => {
			const ls = here.flatMap((a) => { const ps = a.places.filter((p) => (p.wave?.wave ?? 1) === w); return ps.length ? [appLine(a.app, ps, causes, a.all)] : []; });
			const t = tallies(ls)[0];
			return { wave: w, places: places.filter((p) => p.wave === w), mark: worstMark(ls), word: t ? (t.kind === 'healthy' ? 'Healthy' : t.text) : 'No apps', moving: ls.some((l) => l.look === 'moving') };
		}) : [];
		/* ENTRY: the window, the gates, the wave in flight */
		const envGates = gates.flatMap((g) => g.gates.map((x) => ({ app: g.app, g: x })));
		const placeNames = new Set(here.flatMap((a) => a.places.map((p) => p.place)));
		const inTier = (ps: string[]) => ps.some((p) => placeNames.has(p));
		const sched = envGates.filter((x) => x.g.kind === 'schedule' && inTier(x.g.places));
		const winHeld = lines.filter((l) => l.causeKind === 'schedule').length;
		const window = sched.length ? { name: windowNameOf(sched[0].g.name) ?? sched[0].g.name, open: winHeld === 0 && !sched.some((x) => inTier(x.g.holdsAt)), opens: windowClock.get(tier) ?? null } : null;
		const movingWave = waves.find((w) => w.moving);
		const entry: Entry = {
			window,
			approvals: lines.filter((l) => l.key === 'approval').length,
			held: lines.filter((l) => l.key === 'held').length,
			wave: movingWave ? { n: movingWave.wave, of: waves.length, word: movingWord(here, movingWave.wave, causes) } : null
		};
		/* WAITING TO ENTER: apps whose build in the previous env is newer than the one here */
		const prev = ti > 0 ? tiers[ti - 1] : null;
		const waiting: Waiting[] = [];
		if (prev) for (const a of here) {
			const before = a.all.filter((p) => p.tier === prev);
			if (!before.length) continue;
			const order = appOrder(a.app, hs);
			const newestBefore = before.map((p) => p.deployedBuild).sort((x, y) => idx(order, y) - idx(order, x))[0] ?? null;
			const oldestHere = a.places.map((p) => p.deployedBuild).sort((x, y) => idx(order, x) - idx(order, y))[0] ?? null;
			if (idx(order, newestBefore) <= idx(order, oldestHere)) continue;
			const l = appLine(a.app, a.places, causes, a.all);
			waiting.push({ app: a.app, from: newestBefore, to: oldestHere, cause: l.look === 'held' || l.look === 'failing' ? (l.cause ?? l.word) : l.look === 'moving' ? l.word : null, href: l.href, mark: l.look === 'healthy' ? 'passed' : MARK_OF[l.key] });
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
		return {
			tier, title: TIER_NAME[tier] ?? tier, href: `/envs/${tier}`, prev, places, waves,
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
