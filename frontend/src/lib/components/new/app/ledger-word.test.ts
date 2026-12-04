import { describe, it, expect } from 'vitest';
import { ledgerPlace, buildTone } from './ledger-word';

/** r5: the one source of a film ledger place's word and mark (PlaceRow and the app page's strip both read it) */
const rest = { group: 'rest', state: 'healthy' } as never;
describe('ledgerPlace', () => {
	it('a place at rest on any build is Healthy with the done mark, even with a wait', () => {
		expect(ledgerPlace(rest, { state: 'healthy' } as never, false, { on: 'staging', fact: 'x' })).toEqual({ word: 'Healthy', mark: 'done', recovered: false });
	});
	it('an approval is the compact Waiting; the mark carries yours', () => {
		const ap = { group: 'approval', state: 'held', needsYou: true } as never;
		expect(ledgerPlace(ap, { state: 'awaiting-approval' } as never, false, null)).toEqual({ word: 'Waiting', mark: 'approval-yours', recovered: false });
	});
	it('a failing place is Failing; recovered is Failed with the recovered mark', () => {
		const f = { group: 'failed', state: 'failed', failure: { recovered: true } } as never;
		expect(ledgerPlace(f, { state: 'failed' } as never, false, null)).toEqual({ word: 'Failed', mark: 'failed', recovered: true });
	});
	it('a place its order started on reads Waiting', () => {
		const d = { group: 'flight', state: 'checking' } as never;
		expect(ledgerPlace(d, { state: 'checking' } as never, false, { on: 'staging', fact: 'x' }).word).toBe('Waiting');
	});
});

describe('buildTone (AD r4 B1, Luka 2026-12-04: a waiting approval is one drawing, never a build disc)', () => {
	const v = (over: Record<string, unknown>, pinned = false) => ({ row: { group: 'rest', state: 'healthy', ...over } as never, pinned });
	it('an approval beside a place at rest: the build is done (green), not held orange', () => {
		expect(buildTone([v({ group: 'approval', needsYou: false }), v({})])).toBe('done');
	});
	it('an approval the viewer can give is still no build colour', () => {
		expect(buildTone([v({ group: 'approval', needsYou: true })])).toBe('done');
	});
	it('a failure still wins', () => {
		expect(buildTone([v({ group: 'approval' }), v({ group: 'failed' })])).toBe('failed');
	});
});
