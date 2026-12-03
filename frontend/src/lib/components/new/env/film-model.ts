/**
 * THE MATRIX (?opt=film, exp/envs-film): the apps that need a look, one row each, against the pipeline's columns (Dev, Test, Staging, Prod
 * waves). Pure over `environmentsPipeline(hs)`: nothing here keeps its own table, so the words, causes and counts are the pipeline's.
 */
import { byLook, type AppLine, type Column, type Pipeline } from './pipeline';
import { failureReason } from '../data';
import type { HoldKind } from '../apps/apps-index';

export type MCol = {
	key: string; tier: Column['tier']; wave: number | null;
	/** apps that need a look here / apps healthy here */
	adverse: number; healthy: number;
	/** the stage's own adverse counts as printed text ("2 failing"), for the phone stage list */
	counts: Column['counts'];
	/** nothing runs in this column */
	empty: boolean;
	/** index of the column's stage in the head (first column of a stage carries the chip) */
	first: boolean;
	/** how many columns the stage chip spans (on its first column) */
	span: number;
};
/** one app in one column: null = the app has no place there; `need` = it needs a look there (else a quiet healthy mark) */
export type MCell = { line: AppLine; need: boolean } | null;
export type Why = { kind: 'hold' | 'failure'; /** "payments-svc", "deploy window", "check: message" */ text: string; /** "Held by payments-svc" */ title: string; holdKind: HoldKind | null };
export type MRow = { app: string; href: string; version: string | null; worst: AppLine; cells: MCell[]; why: Why | null };
export type Matrix = { cols: MCol[]; rows: MRow[]; waves: number; empty: boolean };

/** "Held by payments-svc" -> "payments-svc"; "Held by the deploy window" -> "deploy window" */
export const causeSubject = (cause: string): string => cause.replace(/^Held by /, '').replace(/^the /, '');

/** the failure's fact without the check's resource name (the strips' room, health-failures `short`): "error rate 8.2% / 1%"; null when it only says "failing" (the cell already does) */
export const failingFact = (r: { short?: string; phrase?: string | null } | null): string | null => {
	const s = r?.short && !/^(failing|recovered)$/.test(r.short) ? r.short : r?.phrase ?? null;
	return s || null;
};

export function whyOf(cells: readonly MCell[], failing: (href: string) => string | null = (h) => failingFact(failureReason({ group: 'failed', href: h }))): Why | null {
	const need = cells.filter((c): c is { line: AppLine; need: true } => !!c?.need);
	const worst = [...need].sort((a, b) => byLook(a.line, b.line))[0]?.line;
	if (!worst) return null;
	if (worst.look === 'failing') {
		const t = failing(worst.href);
		return t ? { kind: 'failure', text: t, title: t, holdKind: null } : null;
	}
	/* the cause comes from the worst held column (a cell already says "Held"; the cause is said once, here) */
	const held = need.map((c) => c.line).find((l) => (l.key === 'held' || l.key === 'approval') && l.cause);
	if (!held?.cause || held.key === 'approval') return null;
	return { kind: 'hold', text: causeSubject(held.cause), title: held.cause, holdKind: held.causeKind ?? null };
}

export function matrixOf(P: Pipeline, failing?: (href: string) => string | null): Matrix {
	const cols: MCol[] = P.stages.flatMap((s) => s.cols.map((c, i) => ({
		key: c.key, tier: c.tier, wave: c.wave, adverse: c.look.length, healthy: c.healthy.length, counts: c.counts,
		empty: !c.look.length && !c.healthy.length, first: i === 0, span: s.cols.length
	})));
	const all = P.stages.flatMap((s) => s.cols);
	const names = [...new Set(all.flatMap((c) => c.look.map((l) => l.app)))];
	const rows = names.map((app): MRow => {
		const cells: MCell[] = all.map((c) => {
			const l = c.look.find((x) => x.app === app);
			if (l) return { line: l, need: true };
			const h = c.healthy.find((x) => x.app === app);
			return h ? { line: h, need: false } : null;
		});
		const needs = cells.map((c, i) => ({ c, i })).filter((x) => x.c?.need);
		const best = [...needs].sort((a, b) => byLook(a.c!.line, b.c!.line) || a.i - b.i)[0];
		return { app, href: best.c!.line.href, version: best.c!.line.version, worst: best.c!.line, cells, why: whyOf(cells, failing) };
	});
	const first = (r: MRow) => r.cells.findIndex((c) => c?.need);
	rows.sort((a, b) => byLook(a.worst, b.worst) || first(a) - first(b));
	return { cols, rows, waves: P.waves, empty: P.empty || !rows.length };
}

/** the column's label in words: "dev", "prod · wave 2" */
export const colLabel = (c: Pick<MCol, 'tier' | 'wave'>): string => (c.wave ? `${c.tier} · wave ${c.wave}` : c.tier);

/** past `cap` rows the in-progress rows fold to one "+N in progress" row; failing and held rows always show */
export function foldRows(rows: readonly MRow[], cap = 6): { shown: MRow[]; folded: MRow[] } {
	if (rows.length <= cap) return { shown: [...rows], folded: [] };
	const folded = rows.filter((r) => r.worst.look === 'moving');
	return { shown: rows.filter((r) => r.worst.look !== 'moving'), folded };
}
