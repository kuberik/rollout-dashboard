/**
 * NOW MOVING model (Home h3, lane A). Which ONE live rollout the card draws, and the calm state when none moves.
 * Truth: `rollouts(hs)` rows in the `moving` group (state deploying / checking), the same rows /rollouts?state=in-flight lists.
 * Choice (SPEC 1): the viewer's own change that is moving; else the moving app with the most places; ties go to the most recently started.
 * The drawing itself is the product's Progress canvas (`stagesOf({kind:'app'})`); this file only decides which app, and the rollup words.
 */
import { rollouts, type HomeState } from '$lib/components/new/data';
import type { HomeFilm } from '../home-film';

export type MovingApp = { app: string; places: number; since: number; mine: boolean };
export type Calm = { app: string; age: string; href: string } | null;
export type NowMoving = { pick: MovingApp | null; /** other apps moving besides the pick */ more: number; calm: Calm };

type Row = { app: string; group: string; regions: string[]; since: string | null; change: { mine: boolean } | null };

/** pure: group the moving rows by app and choose (exported for the test) */
export function chooseMoving(rows: readonly Row[]): { pick: MovingApp | null; more: number } {
	const by = new Map<string, MovingApp>();
	for (const r of rows) {
		if (r.group !== 'moving') continue;
		const t = r.since ? Date.parse(r.since) : 0;
		const cur = by.get(r.app) ?? { app: r.app, places: 0, since: 0, mine: false };
		cur.places += Math.max(1, r.regions.length);
		cur.since = Math.max(cur.since, Number.isNaN(t) ? 0 : t);
		cur.mine = cur.mine || !!r.change?.mine;
		by.set(r.app, cur);
	}
	const all = [...by.values()].sort((a, b) => Number(b.mine) - Number(a.mine) || b.places - a.places || b.since - a.since || a.app.localeCompare(b.app));
	return { pick: all[0] ?? null, more: Math.max(0, all.length - 1) };
}

export function nowMoving(hs: HomeState, F: HomeFilm): NowMoving {
	const { pick, more } = chooseMoving(rollouts(hs).rows as unknown as Row[]);
	const d = F.fleet.deploys.find((x) => !x.failing) ?? F.fleet.deploys[0];
	return { pick, more, calm: d ? { app: d.app, age: d.age, href: d.href } : null };
}

/** "4 of 7 places on 4.46.0" (Stages' rollup) → the card's rollup: `build` and the two counts; null when it reads otherwise (no releases) */
export function placesRollup(text: string | undefined): { n: number; m: number; build: string } | null {
	const m = /^(\d+) of (\d+) places? on (\S+)/.exec(text ?? '');
	return m ? { n: +m[1], m: +m[2], build: m[3] } : null;
}
