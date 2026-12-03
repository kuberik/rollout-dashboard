/**
 * ?opt=e1 / ?opt=e2, THE FOUR STAGES (exp/envs-r8, Luka 2026-12-03: "environments just look bland. and waves shouldn't take up as much
 * space as the entire environment"). Pure model; the .svelte files only draw.
 *
 * Dev, Test, Staging and Prod are the four PEERS: one `StageSummary` each, the same shape whatever the tier. Prod's waves are NOT stages:
 * they are `waves` inside the Prod summary (a sub-part of its band / ring), so no wave ever gets the width or weight of an environment.
 *
 * Per stage: the apps that run there (each app counted ONCE, on its worst state across the stage's places and waves), split by what they
 * need (failing, held, rolled back, moving, settled) for the stage's band / ring; the one mark of its worst state; its TALLIES (a mark
 * and a count per adverse state, in the pipeline's own words, `countParts` <- app-state-word). Failing, held and rolled-back tallies are
 * never dropped (AD r1: a rolled-back Prod app had been sliced away). Colours come from the one tone table (state-tone.ts `TONE`).
 * Truth source: `environmentsPipeline` (pipeline.ts). Nothing here keeps its own table of states or words.
 */
import { MARK_OF, byLook, countParts, type AppLine, type CountPart, type Pipeline, type Column } from './pipeline';
import { TONE } from '$lib/view-models/state-tone';
import type { TierKey } from '../data';

export type Parts = { failing: number; held: number; rolledBack: number; moving: number; healthy: number };
export type StageMark = (typeof MARK_OF)[keyof typeof MARK_OF] | 'passed';
export type TallyKind = 'failing' | 'recovered' | 'held' | 'rolledBack' | 'moving' | 'healthy';
/** one count with its mark: "3 failing" drawn as [failed mark] 3 failing */
export type Tally = { kind: TallyKind; n: number; text: string; mark: StageMark };
export type WaveSummary = { wave: number; total: number; parts: Parts; mark: StageMark | null; word: string; /** every count, for the hover ("3 failing · 1 held · 6 deploying") */ counts: string };
export type StageSummary = {
	tier: TierKey; href: string;
	/** apps that run in this stage (each once) */
	total: number;
	parts: Parts;
	/** the mark of the stage's worst state; 'passed' when every app here is healthy */
	mark: StageMark | null;
	/** every adverse tally, worst first (failing, held, rolled back, moving); the healthy tally only when nothing needs a look */
	tallies: Tally[];
	/** the apps that need a look here, worst first, each once */
	look: AppLine[];
	/** Prod's waves (sub-parts of the band / ring); [] for every other stage and for a prod with one wave */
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
	const n = (f: (l: AppLine) => boolean) => lines.filter(f).length;
	return {
		failing: n((l) => l.look === 'failing'), held: n((l) => l.look === 'held' && l.key !== 'rolledBack'), rolledBack: n((l) => l.key === 'rolledBack'),
		moving: n((l) => l.look === 'moving'), healthy: n((l) => l.look === 'healthy')
	};
}
const markOf = (lines: readonly AppLine[]): StageMark | null => {
	const w = lines.find((l) => l.look !== 'healthy');
	return w ? MARK_OF[w.key] : lines.length ? 'passed' : null;
};

/** a count part's kind, read from the pipeline's own count (its ink and its word) */
function kindOf(p: CountPart): TallyKind {
	if (/ healthy$/.test(p.text)) return 'healthy';
	if (p.ink === 'danger') return 'failing';
	if (p.ink === 'held') return / rolled back$/.test(p.text) ? 'rolledBack' : 'held';
	return / failed$/.test(p.text) ? 'recovered' : 'moving';
}
/** the stage's tallies: every adverse count with its mark (never sliced); the healthy count alone when nothing needs a look */
export function tallies(lines: readonly AppLine[]): Tally[] {
	const moving = lines.find((l) => l.look === 'moving');
	const MARK: Record<TallyKind, StageMark> = { failing: 'failed', recovered: 'failed', held: 'held', rolledBack: 'held', moving: moving ? MARK_OF[moving.key] : 'deploying', healthy: 'passed' };
	const all = countParts(lines).map((p): Tally => { const kind = kindOf(p); return { kind, n: parseInt(p.text, 10), text: p.text, mark: MARK[kind] }; });
	const adverse = all.filter((t) => t.kind !== 'healthy');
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
				return { wave: c.wave ?? 1, total: ls.length, parts: partsOf(ls), mark: markOf(ls), word: w ? w.word : ls.length ? `${ls.length} healthy` : 'No apps', counts: countParts(ls).map((x) => x.text).join(' · ') || 'No apps' };
			})
			: [];
		const live = lines.some((l) => l.look === 'failing' && !l.recovered);
		const focal = live && !focalTaken;
		if (focal) focalTaken = true;
		return { tier: s.tier, href: s.href, total: lines.length, parts: partsOf(lines), mark: markOf(lines), tallies: tallies(lines), look: lines.filter((l) => l.look !== 'healthy'), waves, focal };
	});
}

/** the band's segments in drawing order: settled first, then moving, then what holds, then what fails; empty parts dropped */
export const SEGMENTS = ['healthy', 'moving', 'rolledBack', 'held', 'failing'] as const;
export type Segment = { kind: (typeof SEGMENTS)[number]; n: number };
export const segmentsOf = (p: Parts): Segment[] => SEGMENTS.map((kind) => ({ kind, n: p[kind] })).filter((s) => s.n > 0);
/**
 * a segment's colour, from the ONE tone table: settled spends NO hue (the design language's "healthy spends no hue"), at fg-subtle weight so a
 * settled ring reads full and finished, never the film's hollow "Not reached" (AD r2), so the only colour on the drawing is where something needs a look. A rollback shares the held hue (its banner's).
 */
export const SEG_COLOR: Record<Segment['kind'], string> = {
	healthy: 'var(--k-fg-subtle)', moving: TONE.deploying.solid, rolledBack: TONE.held.solid, held: TONE.held.solid, failing: TONE.failed.solid
};
/** a small mark's fill (a wave's dot): the tone of its worst state; a settled wave is the done green, as StatusMark's check */
export const markColor = (m: StageMark | null): string =>
	!m ? 'var(--k-fg-disabled)' : m === 'passed' || m === 'newest' ? TONE.done.solid : m === 'failed' ? TONE.failed.solid : m === 'stuck' ? TONE.stuck.solid : m === 'deploying' ? TONE.deploying.solid : m === 'checking' ? TONE.checking.solid : TONE.held.solid;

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
