import { it, expect } from 'vitest';
import { teamRows, teamRowsSplit } from './changes-team-rows';

const p = (app: string, state: string, col: string, extra: object = {}) => ({ state, col, apps: [app], ...extra }) as never;

it('one row per app, stopped first, counts in the shared words', () => {
	const rows = teamRows([p('b', 'deploying', 'dev'), p('b', 'deploying', 'staging'), p('a', 'failed', 'staging'), p('c', 'approval', 'prod'), p('c', 'landed', 'landed')]);
	expect(rows.map((r) => r.app)).toEqual(['a', 'c', 'b']);
	expect(rows[0].counts).toBe('1 failing');
	expect(rows[0].lead.state).toBe('failed');
	expect(rows[1].counts).toBe('1 waiting · 1 landed');
	expect(rows[2].counts).toBe('2 moving');
	expect(rows.map((r) => r.stopped)).toEqual([true, true, false]);
});
it('apps with nothing in flight get no row', () => {
	expect(teamRows([p('x', 'landed', 'landed')])).toEqual([]);
});
it('marks: the tier a change is at carries its state, earlier tiers are passed, later ones not reached', () => {
	const [r] = teamRows([p('a', 'checking', 'staging')]);
	expect(r.marks.map((m) => [m.tier, m.word])).toEqual([['dev', 'passed'], ['staging', 'checking'], ['prod', 'not reached']]);
});
it('a service of a multi-service change reads at its own tier', () => {
	const rows = teamRows([{ state: 'failed', col: 'dev', apps: ['a', 'b'], services: [{ app: 'a', tier: 'prod', state: 'healthy' }, { app: 'b', tier: 'dev', state: 'failed' }] } as never]);
	expect(rows.map((r) => [r.app, r.counts])).toEqual([['b', '1 failing'], ['a', '1 moving']]);
});
it('split: cap 12 then batches of 12, bounded', () => {
	const xs = Array.from({ length: 40 }, (_, i) => i);
	expect(teamRowsSplit(xs)).toEqual({ shown: xs.slice(0, 12), more: 28, next: 12 });
	expect(teamRowsSplit(xs, 3).more).toBe(0);
	expect(teamRowsSplit(xs.slice(0, 5)).more).toBe(0);
});
