/**
 * NOW MOVING model (Home h3, lane A). Which ONE live rollout the card draws, and the calm state when none moves.
 * Set: the apps Fleet counts as "Moving" (fleetStates: an app counted once, on its worst state; moving = nothing worse anywhere), so
 * pick + more === Fleet's Moving figure by construction (tested on demo and stress).
 * Choice, in order: (1) a COHERENT app first: the canvas's release (the build still in flight) is also the newest build any place
 * runs, so no tile says "On <newer build>" and the rollup's build is the build the canvas is moving; (2) the most places drawn (a
 * 5-place pipeline with waves beats a 2-place one: the canvas is the focal object); (3) the viewer's own change; (4) the most
 * recently started; (5) name.
 * The drawing itself is the product's Progress canvas (`stagesOf({kind:'app'})`); this file only decides which app.
 */
import { rollouts, type HomeState } from '$lib/components/new/data';
import { environmentsPipeline } from '$lib/components/new/env/pipeline';
import { stagesOf, type Stages } from '$lib/components/new/stages/stages-model';
import type { HomeFilm } from '../home-film';
import { fleetMovingApps } from './fleet-moving';

export type MovingApp = { app: string; places: number; since: number; mine: boolean; coherent: boolean; /** places the canvas draws */ size: number; /** most places stacked in one tile (the canvas's height) */ rows: number };
export type Calm = { app: string; age: string; href: string } | null;
export type NowMoving = { pick: MovingApp | null; /** the other apps Fleet counts as moving */ more: number; calm: Calm };

type Row = { app: string; group: string; regions: string[]; since: string | null; change: { mine: boolean } | null };

/** pure: choose among the candidate apps (exported for the test); `rows` gives places, start and ownership, `coherent` says which apps tell one story */
export function chooseMoving(candidates: readonly string[], rows: readonly Row[], info: (app: string) => { coherent: boolean; size: number; rows: number } = () => ({ coherent: true, size: 0, rows: 1 })): { pick: MovingApp | null; more: number } {
	const by = new Map<string, MovingApp>(candidates.map((a) => [a, { app: a, places: 0, since: 0, mine: false, ...info(a) }]));
	for (const r of rows) {
		const cur = by.get(r.app);
		if (!cur || r.group !== 'moving') continue;
		const t = r.since ? Date.parse(r.since) : 0;
		cur.places += Math.max(1, r.regions.length);
		cur.since = Math.max(cur.since, Number.isNaN(t) ? 0 : t);
		cur.mine = cur.mine || !!r.change?.mine;
	}
	const all = [...by.values()].sort((a, b) => Number(b.coherent) - Number(a.coherent) || b.size - a.size || Number(b.mine) - Number(a.mine) || b.places - a.places || b.since - a.since || a.app.localeCompare(b.app));
	return { pick: all[0] ?? null, more: Math.max(0, all.length - 1) };
}

/** what the canvas draws for the app's default release: is it one story (no place on a newer build), how many places, how tall the tallest tile */
function infoOf(app: string, hs: HomeState) {
	const cells = stagesOf({ kind: 'app', app, release: null }, hs).lanes[0]?.cells ?? [];
	const ps = cells.flatMap((c) => c?.places ?? []);
	return { coherent: !ps.some((p) => p.ahead), size: ps.length, rows: Math.max(1, ...cells.map((c) => c?.places.length ?? 0)) };
}

export function nowMoving(hs: HomeState, F: HomeFilm): NowMoving {
	const apps = fleetMovingApps(environmentsPipeline(hs));
	const { pick, more } = chooseMoving(apps, rollouts(hs).rows as unknown as Row[], (a) => infoOf(a, hs));
	const d = F.fleet.deploys.find((x) => !x.failing) ?? F.fleet.deploys[0];
	return { pick, more, calm: d ? { app: d.app, age: d.age, href: d.href } : null };
}

/**
 * Home draws ONLY the env where the release is moving now (the Spotlight above already draws the env strip): the tier of the live place,
 * else of the first place in flight, else the last tier. Same shape back (columns and lane cells filtered), so Stages is untouched.
 * `lone` = that env is one place named like the env: the tile says it, so no env tag is drawn over it.
 */
export function movingEnvOnly(st: Stages): { stages: Stages; lone: boolean } {
	const inFlight = (s: string) => s === 'deploying' || s === 'checking' || s === 'paused' || s === 'held' || s === 'approval' || s === 'failed';
	const at = (f: (p: { live: boolean; state: string }) => boolean) => st.columns.findIndex((_, i) => st.lanes.some((l) => l.cells[i]?.places.some(f)));
	let ci = at((p) => p.live);
	if (ci < 0) ci = at((p) => inFlight(p.state));
	if (ci < 0) ci = st.columns.length - 1;
	const tier = st.columns[ci]?.tier;
	const keep = st.columns.map((c, i) => (c.tier === tier ? i : -1)).filter((i) => i >= 0);
	/* r4 density: no "Wave N" labels on Home; the wave gap between tiles and the next wave's "Starts in" countdown say it (Progress keeps them) */
	const columns = keep.map((i) => ({ ...st.columns[i], multi: false }));
	const lanes = st.lanes.map((l) => ({ ...l, cells: keep.map((i) => l.cells[i]) }));
	const places = lanes.flatMap((l) => l.cells.flatMap((c) => c?.places ?? []));
	const lone = places.length === 1 && places[0].name === tier;
	return { stages: { ...st, columns, lanes }, lone };
}

/**
 * r4: the hrefs of the NEXT wave's waiting places in the drawn tier: the first wave column whose places are all not reached, after a column
 * that has started. Their tiles carry Up next's "Next wave" countdown (one fact once; Up next drops that row on h3a).
 */
export function nextWaveHrefs(st: Stages, tier: string): Set<string> {
	const cols = st.columns.map((c, i) => ({ c, i })).filter((x) => x.c.tier === tier);
	const placesAt = (i: number) => st.lanes.flatMap((l) => l.cells[i]?.places ?? []);
	let started = false;
	for (const { i } of cols) {
		const ps = placesAt(i);
		if (!ps.length) continue;
		if (ps.every((p) => p.state === 'notreached')) { if (started) return new Set(ps.map((p) => p.href)); continue; }
		started = true;
	}
	return new Set();
}
