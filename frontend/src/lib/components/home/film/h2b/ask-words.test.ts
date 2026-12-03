import { describe, it, expect } from 'vitest';
import { bareAge, asksRollup } from './ask-words';

describe('ask words (exp/home-h2)', () => {
	it('one bare age style', () => {
		expect([bareAge('for 12m'), bareAge('20m ago'), bareAge('3h'), bareAge(null)]).toEqual(['12m', '20m', '3h', '']);
	});
	it('the rollup never says both failing and failed', () => {
		const r = asksRollup([{ failed: true, recovered: false }, { failed: true, recovered: true }, { failed: false, recovered: false }]);
		expect(r).toBe('1 failing · 1 recovered · 1 to approve');
		expect(r).not.toMatch(/failed/);
		expect(asksRollup([])).toBe('All clear');
	});
});
