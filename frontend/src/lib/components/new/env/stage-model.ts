/**
 * ?opt=e1 / ?opt=e2, THE FOUR STAGES (exp/envs-r8, Luka 2026-12-03: "environments just look bland. and waves shouldn't take up as much
 * space as the entire environment"). Pure model; the .svelte files only draw.
 *
 * Dev, Test, Staging and Prod are the four PEERS: one `StageSummary` each, the same shape whatever the tier. Prod's waves are NOT stages:
 * they are `waves` inside the Prod summary (a sub-part of its band), so no wave ever gets the width or weight of an environment.
 *
 * Per stage: the apps that run there (each app counted ONCE, on its worst state across the stage's places and waves), split by what they
 * need (failing, held, moving, healthy) for the stage's proportion band; the one mark of its worst state; its counts in the pipeline's own
 * words (`countParts`, which takes its words from app-state-word); and the apps that need a look there, worst first (their glyphs).
 * Truth source: `environmentsPipeline` (pipeline.ts). Nothing here keeps its own table of states or words.
 */
import { MARK_OF, byLook, countParts, type AppLine, type CountPart, type Pipeline, type Column } from './pipeline';
import type { TierKey } from '../data';

export type Parts = { failing: number; held: number; moving: number; healthy: number };
export type StageMark = (typeof MARK_OF)[keyof typeof MARK_OF] | 'passed';
export type WaveSummary = { wave: number; total: number; parts: Parts; mark: StageMark | null; word: string };
export type StageSummary = {
	tier: TierKey; href: string;
	/** apps that run in this stage (each once) */
	total: number;
	parts: Parts;
	/** the mark of the stage's worst state; 'passed' when every app here is healthy */
	mark: StageMark | null;
	/** at most TWO counts, worst first ("3 failing", "3 held"), or the healthy count when nothing needs a look; the band shows the rest */
	counts: CountPart[];
	/** every count, for the block's title */
	allCounts: CountPart[];
	/** the apps that need a look here, worst first, each once */
	look: AppLine[];
	/** Prod's waves (sub-parts of the band); [] for every other stage and for a prod with one wave */
	waves: WaveSummary[];
	/** true for the first stage (flow order) with a live failure: the page's one focal point */
	focal: boolean;
};

/** each app once, on its worst line */
function worstPerApp(lines: readonly AppLine[]): AppLine[] {
	const by = new Map<string, AppLine>();
	for (const l of [...lines].sort(byLook)) if (!by.has(l.app)) by.set(l.app, l);
	return [...by.values()].sort(byLook);
}
export function partsOf(lines: readonly AppLine[]): Parts {
	const n = (k: AppLine['look']) => lines.filter((l) => l.look === k).length;
	return { failing: n('failing'), held: n('held'), moving: n('moving'), healthy: n('healthy') };
}
const markOf = (lines: readonly AppLine[]): StageMark | null => {
	const w = lines.find((l) => l.look !== 'healthy');
	return w ? MARK_OF[w.key] : lines.length ? 'passed' : null;
};
/** the stage's words: its adverse counts, else "N healthy" (never "Deployed" for a place that is held: countParts counts held as held) */
export function stageCounts(lines: readonly AppLine[]): CountPart[] {
	const all = countParts(lines);
	const adverse = all.filter((p) => !/ healthy$/.test(p.text));
	return adverse.length ? adverse : all;
}
const colLines = (c: Column): AppLine[] => [...c.look, ...c.healthy];

export function stageSummaries(P: Pipeline): StageSummary[] {
	let focalTaken = false;
	return P.stages.map((s): StageSummary => {
		const lines = worstPerApp(s.cols.flatMap(colLines));
		const waves: WaveSummary[] = s.cols.length > 1
			? s.cols.map((c) => {
				const ls = worstPerApp(colLines(c));
				const w = ls.find((l) => l.look !== 'healthy');
				return { wave: c.wave ?? 1, total: ls.length, parts: partsOf(ls), mark: markOf(ls), word: w ? w.word : ls.length ? `${ls.length} healthy` : 'No apps' };
			})
			: [];
		const live = lines.some((l) => l.look === 'failing' && !l.recovered);
		const focal = live && !focalTaken;
		if (focal) focalTaken = true;
		return {
			tier: s.tier, href: s.href, total: lines.length, parts: partsOf(lines), mark: markOf(lines),
			counts: stageCounts(lines).slice(0, 2), allCounts: stageCounts(lines), look: lines.filter((l) => l.look !== 'healthy'), waves, focal
		};
	});
}

/** the band's segments in drawing order: done first (the progress), then what is moving, then what holds, then what fails; empty parts dropped */
export const SEGMENTS = ['healthy', 'moving', 'held', 'failing'] as const;
export type Segment = { kind: (typeof SEGMENTS)[number]; n: number };
export const segmentsOf = (p: Parts): Segment[] => SEGMENTS.map((kind) => ({ kind, n: p[kind] })).filter((s) => s.n > 0);

/**
 * the arcs of a ring gauge (e2), as SVG stroke-dasharray pairs on a circle of circumference `C`: each segment its share of the ring,
 * a `gap` between segments (none when only one). Returns [length, offset] per segment, in drawing order, starting at 12 o'clock.
 */
export function arcsOf(p: Parts, C: number, gap = 2): { kind: Segment['kind']; len: number; offset: number }[] {
	const segs = segmentsOf(p), total = segs.reduce((n, s) => n + s.n, 0);
	if (!total) return [];
	const g = segs.length > 1 ? gap : 0;
	let at = 0;
	return segs.map((s) => {
		const full = (s.n / total) * C;
		const len = Math.max(0.5, full - g);
		const out = { kind: s.kind, len, offset: -at };
		at += full;
		return out;
	});
}
