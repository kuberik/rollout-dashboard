import { describe, test, expect } from 'vitest';
import { render } from '@testing-library/svelte';
import AppPulse from './AppPulse.svelte';
import LedgerMark from '../../LedgerMark.svelte';

/** Luka 2026-12-05 21:08 picked bars2: under ?opt=film Last 7 days is the 6-hour bar chart, never label/value rows */
describe('AppPulse film: the week is a chart', () => {
	test('bars2, no rows', () => {
		const { container } = render(AppPulse, { film: true, days: 7, rollouts: [] });
		expect(container.querySelectorAll('.rec-row, [data-app-record]').length).toBe(0);
		expect(container.querySelector('[data-app-week]')?.getAttribute('data-app-week')).toBe('bars2');
		expect(container.querySelector('[data-week-sentence]')?.textContent).toBe('No deploys in 7 days');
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
