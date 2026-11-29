import { describe, it, expect } from 'vitest';
import { gateCount } from './gate-count';

const env = (e: string) => ({ env: e });
describe('gateCount: the one gate count (canvas head, header line, card rollup)', () => {
	it('counts every upstream tile, the promote-from environment included, and every rule box; never a downstream link', () => {
		const c = gateCount({
			upstream: [
				{ state: 'clear', chainPredecessor: true, node: env('dev') },
				{ state: 'blocked', node: env('platform') },
				{ state: 'clear', node: env('identity') }
			],
			gates: [{ state: 'clear' }, { state: 'clear' }]
		});
		expect(c).toEqual({ total: 5, holding: 1, passed: 4 });
	});
	it('a green promote-from tile is passed; the same tile holds while the build waits on that stage', () => {
		const up = [{ state: 'clear' as const, chainPredecessor: true, node: env('eu-central') }];
		expect(gateCount({ upstream: up, gates: [] })).toEqual({ total: 1, holding: 0, passed: 1 });
		expect(gateCount({ upstream: up, gates: [] }, 'eu-central')).toEqual({ total: 1, holding: 1, passed: 0 });
	});
	it('an unread (unknown) gate is in the total but neither holding nor passed', () => {
		expect(gateCount({ upstream: [], gates: [{ state: 'unknown' }] })).toEqual({ total: 1, holding: 0, passed: 0 });
	});
});
