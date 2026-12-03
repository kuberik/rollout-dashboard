import { describe, it, expect } from 'vitest';
import { matrixOf, foldRows, whyOf, causeSubject, type MCell } from './film-model';
import { environmentsPipeline, type AppLine } from './pipeline';
import { STATE_WORD } from '$lib/view-models/app-state-word';
import type { HomeState } from '../data';

const STATES: HomeState[] = ['incident', 'calm'];
const line = (o: Partial<AppLine>): AppLine => ({ app: 'a', href: '/h', key: 'held', look: 'held', word: 'Held', cause: null, version: '1.0', recovered: false, sites: [], ...o });

describe('film matrix', () => {
	for (const hs of STATES) {
		it(`${hs}: every row needs a look somewhere, one cell per column, columns match the pipeline`, () => {
			const P = environmentsPipeline(hs), M = matrixOf(P);
			expect(M.cols.length).toBe(P.stages.flatMap((s) => s.cols).length);
			for (const r of M.rows) {
				expect(r.cells.length).toBe(M.cols.length);
				expect(r.cells.some((c) => c?.need)).toBe(true);
			}
			expect(new Set(M.rows.map((r) => r.app)).size).toBe(M.rows.length);
		});
		it(`${hs}: column counts are the pipeline's, and cells agree with them`, () => {
			const P = environmentsPipeline(hs), M = matrixOf(P);
			const cols = P.stages.flatMap((s) => s.cols);
			M.cols.forEach((c, i) => {
				expect(c.healthy).toBe(cols[i].healthy.length);
				expect(M.rows.filter((r) => r.cells[i]?.need).length).toBe(cols[i].look.length);
			});
		});
		it(`${hs}: a held app's cell word is never Deployed or Checking`, () => {
			for (const r of matrixOf(environmentsPipeline(hs)).rows) for (const c of r.cells) {
				if (c?.need && c.line.look === 'held') {
					expect(c.line.word).not.toBe('Deployed');
					expect(c.line.word).not.toBe(STATE_WORD.checking);
				}
			}
		});
		it(`${hs}: rows are ordered worst first`, () => {
			const rank = ['failing', 'held', 'moving'];
			const r = matrixOf(environmentsPipeline(hs)).rows.map((x) => rank.indexOf(x.worst.look));
			expect(r).toEqual([...r].sort((a, b) => a - b));
		});
	}
	it('a held row names its cause subject once, with the full cause as title', () => {
		const cells: MCell[] = [{ line: line({ cause: 'Held by payments-svc', causeKind: 'dependency' }), need: true }];
		expect(whyOf(cells)).toEqual({ kind: 'hold', text: 'payments-svc', title: 'Held by payments-svc', holdKind: 'dependency' });
		expect(causeSubject('Held by the deploy window')).toBe('deploy window');
	});
	it('a failing row shows the failure reason; none known = empty', () => {
		const cells: MCell[] = [{ line: line({ key: 'failed', look: 'failing', word: 'Failing' }), need: true }];
		expect(whyOf(cells, () => 'err-rate: 8%')?.text).toBe('err-rate: 8%');
		expect(whyOf(cells, () => null)).toBeNull();
	});
	it('healthy cells never give a why', () => {
		expect(whyOf([{ line: line({ key: 'rest', look: 'healthy', word: 'Deployed' }), need: false }])).toBeNull();
	});
	it('folding keeps every failing and held row, loses none', () => {
		for (const hs of STATES) {
			const rows = matrixOf(environmentsPipeline(hs)).rows;
			const f = foldRows(rows, 0);
			expect(f.shown.length + f.folded.length).toBe(rows.length);
			expect(f.folded.every((r) => r.worst.look === 'moving')).toBe(true);
		}
	});
});
