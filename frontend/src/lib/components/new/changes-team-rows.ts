/**
 * TEAM ROWS MODEL (?opt=team-rows, changes-improve r2). Pure: the team's in-flight changes (changesPage's classified `teamP`) folded to ONE
 * row per app. Role: the Team card's list, one line per app: the env strip (DEV / STAGING / PROD, each with its mark) and the counts.
 * Counts use the shared rollupParts words (the repo card's "1 failing · 2 moving"), so a word here agrees with Home and /rollouts.
 * Stopped apps (failing, waiting) first, then moving; bounded by `teamRowsSplit` (cap 12, then folds of 12).
 */
import { beadRank } from '$lib/view-models/severity';
import { rollupParts } from '$lib/view-models/repo-card';
import { waveMark, type MarkSiteState, type WaveMark } from '$lib/view-models/wave-mark';
import { TIERS } from '$lib/view-models/sites-waves';
import type { BeadState } from '$lib/view-models/bead';

export const TEAM_ROWS_CAP = 12;
type In = { state: BeadState; col: string; recovered?: boolean; noReleases?: string; apps: string[]; services?: { app: string; tier: string; state: string; recovered?: boolean }[] };
export type TeamMark = { tier: string; word: string; mark: WaveMark | null; /** the site state the env pill's dot draws */ state: MarkSiteState; recovered?: boolean };
export type TeamRow = { app: string; href: string; worst: number; flying: number; landed: number; marks: TeamMark[]; /** the worst change's state: the row's own status mark */ lead: { state: BeadState; recovered: boolean }; counts: string; stopped: boolean };

const SITE: Record<string, MarkSiteState> = { failed: 'failed', 'approval-yours': 'approval-yours', approval: 'approval', held: 'held', deploying: 'deploying', checking: 'checking', healthy: 'done', landed: 'done' };
const rankOf = (t: string) => (TIERS as readonly string[]).indexOf(t);
const stop = beadRank('deploying');

/** `ps`: PChange-shaped records (state, col, recovered, apps, services). The model reads nothing else, so it is testable without fixtures. */
export function teamRows(ps: readonly { state: BeadState; col: string; apps?: string[]; c?: { apps: string[]; failure?: { recovered?: boolean } | null }; services?: In['services']; noReleases?: string; recovered?: boolean }[]): TeamRow[] {
	const by = new Map<string, { state: BeadState; col: string; recovered: boolean; noReleases?: string }[]>();
	for (const p of ps) {
		const apps = p.c?.apps ?? p.apps ?? [];
		for (const a of apps) {
			const sv = p.services?.find((s) => s.app === a);
			const state = (sv?.state ?? p.state) as BeadState;
			const col = sv?.tier ?? p.col;
			const recovered = sv ? !!sv.recovered : p.recovered ?? !!p.c?.failure?.recovered;
			by.set(a, [...(by.get(a) ?? []), { state, col, recovered: state === 'failed' && recovered, noReleases: p.noReleases }]);
		}
	}
	const rows: TeamRow[] = [];
	for (const [app, xs] of by) {
		const fly = xs.filter((x) => x.state !== 'landed');
		if (!fly.length) continue;
		const landed = xs.length - fly.length;
		/* the tiers the app is on its way through: every tier up to the furthest one a change touches, and always prod (where it is going) */
		const furthest = Math.max(...fly.map((x) => rankOf(x.col)), -1);
		const tiers = TIERS.filter((t) => t === 'prod' || t === 'staging' || t === 'dev' || fly.some((x) => x.col === t));
		const marks: TeamMark[] = tiers.map((t) => {
			const at = fly.filter((x) => x.col === t);
			if (at.length) {
				const worst = at.reduce((a, b) => (beadRank(a.state) <= beadRank(b.state) ? a : b));
				return { tier: t, word: worst.state, state: SITE[worst.state] ?? 'done', recovered: worst.recovered, mark: waveMark([{ state: SITE[worst.state] ?? 'done', recovered: worst.recovered }]) };
			}
			return { tier: t, word: rankOf(t) < furthest ? 'passed' : 'not reached', state: rankOf(t) < furthest ? 'done' : 'notreached', mark: waveMark([{ state: rankOf(t) < furthest ? 'done' : 'notreached' }]) };
		});
		const parts = rollupParts(fly.map((x) => ({ state: x.state, recovered: x.recovered, noReleases: x.noReleases }))).map((x) => x.text);
		const worst = Math.min(beadRank('none'), ...fly.map((x) => beadRank(x.state)));
		const lw = fly.reduce((a, b) => (beadRank(a.state) <= beadRank(b.state) ? a : b));
		rows.push({ app, lead: { state: lw.state, recovered: lw.recovered }, href: `/apps/${encodeURIComponent(app)}`, worst, flying: fly.length, landed, marks, counts: [...parts, ...(landed ? [`${landed} landed`] : [])].join(' · '), stopped: worst < stop });
	}
	return rows.sort((a, b) => a.worst - b.worst || b.flying - a.flying || a.app.localeCompare(b.app));
}

/** the bounded list: stopped apps first up to the cap (at least the cap, never fewer than all the stopped ones up to 12), each fold opens one more batch */
export function teamRowsSplit<T>(rows: readonly T[], batches = 0, cap = TEAM_ROWS_CAP): { shown: T[]; more: number; next: number } {
	const n = Math.min(rows.length, cap + Math.max(0, batches) * cap);
	return { shown: rows.slice(0, n), more: rows.length - n, next: Math.min(cap, rows.length - n) };
}
