/**
 * ?opt=film, THE LINE + ONE LIST (exp/envs-film, the lead after AD round 1). Pure model for EnvsFilmLine.svelte; the .svelte file only draws.
 *
 * Two objects, both read from pipeline.ts (nothing here keeps its own table of states or words):
 *   - `stripNodes`  the film's stage line: one equal node per column (Dev, Test, Staging, Prod, or Prod's waves): the mark of its worst
 *                   state and ONE word ("Failing", "Held") or the healthy count.
 *   - `lookRows`    the ONE list under it: ONE row per app, on its worst state (like Home), worst first. The other states it also has are
 *                   a muted "+N" (their words in the title); the places it needs a look in are env chips (prod adds its wave).
 *                   Failing, held and rolled-back apps are never folded; only in-progress rows fold (`splitRows`), to one row that opens in place.
 * A held app is worded as held (the pipeline's own word, from app-state-word), never Deployed or Checking. When a hold keeps a build back,
 * the version shown is that held build (`heldBuild`), else the one running.
 */
import { MARK_OF, byLook, countParts, type AppLine, type CountPart, type Pipeline } from './pipeline';
import type { HoldKind } from '../apps/apps-index';
import type { TierKey } from '../data';

export type NodeMark = (typeof MARK_OF)[keyof typeof MARK_OF] | 'passed';
export type NodeInk = 'danger' | 'held' | null;
export type StripNode = {
	key: string; tier: TierKey; wave: number | null; href: string;
	/** the mark of the worst state here ('passed' = all healthy); null = no apps in this column */
	mark: NodeMark | null;
	/** the one word: the worst state's word ("Failing", "Held", "Deploying") else "20 healthy"; "No apps" for an empty column */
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
			mark: worst ? MARK_OF[worst.key] : c.healthy.length ? 'passed' : null,
			line: worst ? worst.word : part ? part.text : 'No apps',
			ink: worst ? (part?.ink ?? null) : null
		};
	}));
}
export const stripStages = (P: Pipeline): StripStage[] => P.stages.map((s) => ({ tier: s.tier, href: s.href, span: s.cols.length }));

export type Place = { key: string; tier: TierKey; wave: number | null; /** the app's state at this place (app-state-word's key) and its word, when known */ state?: AppLine['key']; word?: string };
export type LookRow = {
	app: string; href: string;
	/** the app's worst line: its mark, word and cause */
	line: AppLine;
	/** the cause without the "Held by " lead (the word already says Held): "payments-svc", "deploy window"; null when the hold names none */
	cause: string | null;
	causeKind: HoldKind | null;
	/** the other states the app is also in (words or causes, each once): "+N", their words in the title */
	others: string[];
	/** every place the app needs a look in, flow order, the worst state's places first */
	places: Place[];
	/** how many of `places` (the first ones) carry the worst state itself (exp/envs-r8: a row names every place its word is true of) */
	lead?: number;
	/** what is shown after the name: the held build when a hold keeps one back, else the running build */
	version: string | null;
	versionHeld: boolean;
	/** a failing row's one-fact reason ("error rate 8.2% / 1%"), when the data has it */
	reason: string | null;
};

const stateWord = (l: AppLine): string => l.cause ?? l.word;
/** the hold's cause with its "Held by " lead taken off ("Held by payments-svc" -> "payments-svc"); a bare "Held" / "Waiting for approval" says nothing more */
export const causeOf = (l: AppLine): string | null => (l.cause ? l.cause.replace(/^(Held by (the )?|Waiting for |Needs your )/, '') : null);

export type RowDeps = {
	/** the build a hold keeps back at this place (data.ts PlaceHold.heldBuilds), null when the data has none */
	heldBuild?: (app: string, tier: TierKey, wave: number | null) => string | null;
	/** a failing place's one-fact reason */
	reason?: (href: string) => string | null;
};

/** ONE row per app, on its worst state; worst first, then by cause (so equal causes sit together), then by name */
export function lookRows(P: Pipeline, deps: RowDeps = {}): LookRow[] {
	const by = new Map<string, { col: Pipeline['stages'][number]['cols'][number]; l: AppLine }[]>();
	for (const s of P.stages) for (const c of s.cols) for (const l of c.look) {
		if (l.look === 'healthy') continue;
		by.set(l.app, [...(by.get(l.app) ?? []), { col: c, l }]);
	}
	const rows: LookRow[] = [];
	for (const [app, items] of by) {
		const worst = [...items].sort((a, b) => byLook(a.l, b.l))[0];
		const line = worst.l;
		const same = items.filter((x) => x.l.key === line.key && stateWord(x.l) === stateWord(line));
		const rest = items.filter((x) => !same.includes(x));
		const others = [...new Set(rest.map((x) => stateWord(x.l)).filter((w) => w !== stateWord(line)))];
		const places: Place[] = [...same, ...rest].map((x) => ({ key: x.col.key, tier: x.col.tier, wave: x.col.wave, state: x.l.key, word: x.l.cause ?? x.l.word }));
		const held = line.look === 'held' && line.key !== 'rolledBack' ? deps.heldBuild?.(app, worst.col.tier, worst.col.wave) ?? null : null;
		rows.push({
			app, href: line.href, line, cause: causeOf(line), causeKind: line.causeKind ?? null, others, places, lead: same.length,
			version: held ?? line.version, versionHeld: !!held,
			reason: line.look === 'failing' ? deps.reason?.(line.href) ?? null : null
		});
	}
	return rows.sort((a, b) => byLook(a.line, b.line) || (a.cause ?? '').localeCompare(b.cause ?? '') || a.app.localeCompare(b.app));
}

/** the places a row draws: at most `max` chips, the rest named in the "+N" title */
export function placeChips(places: readonly Place[], max = 2): { shown: Place[]; more: Place[] } {
	return { shown: places.slice(0, max), more: places.slice(max) };
}
export const placeName = (p: Place): string => (p.wave ? `${p.tier} wave ${p.wave}` : p.tier);

/**
 * Only in-progress rows may fold (round 5): failing, held and rolled-back rows always show. Two or more in-progress rows fold to ONE
 * "+N in progress" row that opens in place; a single one is shown (a fold of one saves nothing).
 */
export function splitRows(rows: readonly LookRow[]): { shown: LookRow[]; folded: LookRow[] } {
	const moving = rows.filter((r) => r.line.look === 'moving');
	if (moving.length < 2) return { shown: [...rows], folded: [] };
	return { shown: rows.filter((r) => r.line.look !== 'moving'), folded: moving };
}
/** the fold's label: "+6 in progress", or its one word when they all share it ("+3 deploying") */
export const foldWord = (folded: readonly LookRow[]): string => {
	const w = new Set(folded.map((r) => r.line.word));
	return `+${folded.length} ${w.size === 1 ? [...w][0].toLowerCase() : 'in progress'}`;
};

/** the card's rollup counts APPS, not places: each app counted once on its worst state; only the failing and held parts carry ink */
export function appRollup(rows: readonly LookRow[]): CountPart[] {
	return countParts(rows.map((r) => r.line)).filter((p) => p.ink);
}

/* app-state-word's precedence, worst first (pipeline.ts RANK), to pick a tier's state when its waves differ */
const PLACE_RANK: AppLine['key'][] = ['failed', 'stuck', 'approval', 'held', 'deploying', 'paused', 'checking', 'rolledBack', 'rest'];
export type TierChip = {
	tier: TierKey;
	/** the app's worst state in this environment */
	state: AppLine['key'] | null;
	/** true when that state is NOT the row's own (word and cause): the chip then carries its own mark, so it says what is true there */
	differs: boolean;
	/** hover: each place with its state ("prod wave 1: Checking") */
	title: string;
};
/**
 * envs-r8 (coordinator: "a held row's PROD chip can sit where Prod is in a different state"): ONE chip per environment the row needs a
 * look in, flow order as the places come. A chip whose environment is in the row's own state needs nothing more (the row's mark says it);
 * one in another state is marked with that state, so no chip borrows the row's word.
 */
export function tierChips(row: Pick<LookRow, 'places' | 'line' | 'cause'>): TierChip[] {
	const m = new Map<TierKey, Place[]>();
	for (const p of row.places) m.set(p.tier, [...(m.get(p.tier) ?? []), p]);
	const own = row.line.cause ?? row.line.word;
	return [...m.entries()].map(([tier, xs]) => {
		const worst = [...xs].sort((a, b) => PLACE_RANK.indexOf(a.state ?? 'rest') - PLACE_RANK.indexOf(b.state ?? 'rest'))[0];
		const differs = xs.every((x) => x.state !== row.line.key || (x.word ?? '') !== own);
		return { tier, state: worst.state ?? null, differs, title: xs.map((x) => (x.word ? [placeName(x), x.word].join(': ') : placeName(x))).join(', ') };
	});
}
