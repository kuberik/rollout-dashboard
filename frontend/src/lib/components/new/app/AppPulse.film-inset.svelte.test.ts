import { describe, test, expect } from 'vitest';
import { render } from '@testing-library/svelte';
import AppPulse from './AppPulse.svelte';
import LedgerMark from '../../LedgerMark.svelte';

/** ?opt=film AD r4 N1 / r5 N2: Last 7 days starts its labels on the side column's text edge (Holding's, 44px), with or without Holding */
describe('AppPulse film: one left edge, one inset', () => {
	test('every row starts at 44px (pl-11)', () => {
		const { container } = render(AppPulse, { film: true, days: 7, rollouts: [] });
		const rows = [...container.querySelectorAll('.rec-row')];
		expect(rows.length).toBe(4); // r5b AD B2: Median to healthy is the fourth row
		for (const r of rows) { expect(r.className).toContain('pl-11'); expect(r.className).not.toContain('px-4'); }
	});
});

/** AD r5 N1: the strip's healthy family is the ledger's 5px rest dot (PlaceRow .pl-ok), not WaveMark's 10px disc */
describe('LedgerMark healthy', () => {
	test('done draws the 5px rest dot; recovered keeps WaveMark', () => {
		const a = render(LedgerMark, { state: 'done', label: 'prod' });
		expect(a.container.querySelector('[data-ledger-mark="done"] .lm-ok')).not.toBeNull();
		a.unmount();
		const b = render(LedgerMark, { state: 'done', recovered: true, label: 'prod' });
		expect(b.container.querySelector('.lm-ok')).toBeNull();
	});
});
