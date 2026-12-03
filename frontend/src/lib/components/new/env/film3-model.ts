/**
 * ?opt=film3, LINE + ONE LIST (exp/envs-film). Pure model for EnvironmentsFilm3.svelte; the .svelte file only draws.
 *
 * Two objects, both read from pipeline.ts (nothing here keeps its own table of states or words):
 *   - `stripNodes`  the film's stage line: one equal node per column (Dev, Test, Staging, Prod, or Prod's waves), each with the mark of its
 *                   WORST state and ONE count line ("3 failing" in ink, else "20 healthy" muted).
 *   - `lookGroups`  the ONE list below it: every app that needs a look, grouped by cause ("Failing", "Held by payments-svc", "Held",
 *                   "Rolled back", "In progress"); one row per app per group, its places (env + wave) merged on that row.
 * A held app is grouped as held (its group title is its cause, "Held by X"), never as Deployed or Checking: `look` rows are the pipeline's own
 * needs-a-look lines, whose key comes from app-state-word, and a healthy line never enters a group.
 */
import { MARK_OF, movingWord, type AppLine, type Look, type Pipeline } from './pipeline';
import type { HoldKind } from '../apps/apps-index';
import type { TierKey } from '../data';

export type NodeMark = (typeof MARK_OF)[keyof typeof MARK_OF];
export type NodeInk = 'danger' | 'held' | null;
export type StripNode = {
	key: string; tier: TierKey; wave: number | null; href: string;
	/** the mark of the worst state here; null = no apps in this column */
	mark: NodeMark | null;
	/** the one line: the worst state's WORD ("Failing", "Held", "Deploying"; the counts live once, in the card's rollup) else "20 healthy"; "No apps" for an empty column */
	line: string;
	ink: NodeInk;
};
export type StripStage = { tier: TierKey; href: string; span: number };

/** the nodes of the line, in flow order; a node's worst state is its first needs-a-look line (the pipeline sorts worst first) */
export function stripNodes(P: Pipeline): StripNode[] {
	return P.stages.flatMap((s) => s.cols.map((c): StripNode => {
		const worst = c.look[0];
		const part = c.counts.find((x) => !/ healthy$/.test(x.text)) ?? c.counts[0];
		return {
			key: c.key, tier: c.tier, wave: c.wave, href: s.href,
			mark: worst ? MARK_OF[worst.key] : c.healthy.length ? 'newest' : null,
			line: worst ? worst.word : part ? part.text : 'No apps',
			ink: worst ? (part?.ink ?? null) : null
		};
	}));
}
export const stripStages = (P: Pipeline): StripStage[] => P.stages.map((s) => ({ tier: s.tier, href: s.href, span: s.cols.length }));

export type Place = { key: string; tier: TierKey; wave: number | null; /** named regions of this place that are in the group's state (prod's regions) */ regions: string[] };
export type LookRow = { app: string; href: string; line: AppLine; places: Place[]; version: string | null };
export type GroupKind = 'failing' | 'held' | 'rolledBack' | 'moving';
export type LookGroup = { key: string; kind: GroupKind; title: string; causeKind: HoldKind | null; ink: NodeInk | 'warning'; rows: LookRow[] };

const KIND_ORDER: GroupKind[] = ['failing', 'held', 'rolledBack', 'moving'];
const kindOf = (l: AppLine): GroupKind => (l.look === 'failing' ? 'failing' : l.key === 'rolledBack' ? 'rolledBack' : l.look === 'held' ? 'held' : 'moving');

/** what the group header says: a hold names its cause ("Held by payments-svc"), a failure its word, in-progress apps their one state or "In progress" */
export function groupTitle(l: AppLine, all: readonly AppLine[]): string {
	return l.cause ?? (l.look === 'moving' ? movingWord(all) : l.word);
}

export function lookGroups(P: Pipeline): LookGroup[] {
	const cols = P.stages.flatMap((s) => s.cols);
	const movingAll = cols.flatMap((c) => c.look).filter((l) => l.look === 'moving');
	const map = new Map<string, LookGroup>();
	for (const c of cols) for (const l of c.look) {
		if (l.look === 'healthy') continue;
		const kind = kindOf(l);
		const title = groupTitle(l, movingAll);
		const key = `${kind}|${title}`;
		let g = map.get(key);
		if (!g) map.set(key, (g = { key, kind, title, causeKind: l.causeKind ?? null, ink: kind === 'failing' ? 'danger' : kind === 'held' ? 'held' : kind === 'rolledBack' ? 'warning' : null, rows: [] }));
		const regions = l.sites.filter((s) => s.key === l.key).map((s) => s.label);
		const place: Place = { key: c.key, tier: c.tier, wave: c.wave, regions: regions.length < l.sites.length ? regions : [] };
		const row = g.rows.find((r) => r.app === l.app);
		if (row) row.places.push(place); else g.rows.push({ app: l.app, href: l.href, line: l, places: [place], version: l.version });
	}
	const out = [...map.values()];
	for (const g of out) g.rows.sort((a, b) => a.app.localeCompare(b.app));
	return out.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || Number(a.title === 'Held') - Number(b.title === 'Held') || b.rows.length - a.rows.length || a.title.localeCompare(b.title));
}

/** rows one group shows before it folds into "+N" */
export const GROUP_CAP = 3;
/** rows the whole list shows before everything else folds (density: the first screen holds about 50 text items); the worst groups spend it first */
export const ROW_BUDGET = 3;
/** how many rows each group shows by default, keyed by group; an in-progress group is folded entirely (it needs no look yet) */
export function shownCounts(groups: readonly Pick<LookGroup, 'key' | 'kind' | 'rows'>[], budget = ROW_BUDGET): Record<string, number> {
	let left = budget;
	const out: Record<string, number> = {};
	for (const g of groups) {
		const n = g.kind === 'moving' ? 0 : Math.min(g.rows.length, GROUP_CAP, left);
		out[g.key] = n; left -= n;
	}
	return out;
}

export const LOOK_OF_GROUP: Record<GroupKind, Look> = { failing: 'failing', held: 'held', rolledBack: 'held', moving: 'moving' };
