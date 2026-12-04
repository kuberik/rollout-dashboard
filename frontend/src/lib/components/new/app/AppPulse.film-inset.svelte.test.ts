import { describe, test, expect } from 'vitest';
import { render } from '@testing-library/svelte';
import AppPulse from './AppPulse.svelte';

/** ?opt=film AD r4 N1: under Holding, Last 7 days starts its labels on Holding's text edge (44px), so the side column shares one left edge */
describe('AppPulse film: one left edge with Holding', () => {
	test('inset rows start at 44px (pl-11); without Holding they keep the card pad', () => {
		const a = render(AppPulse, { film: true, inset: true, days: 7, rollouts: [] });
		const rows = [...a.container.querySelectorAll('.rec-row')];
		expect(rows.length).toBe(3);
		for (const r of rows) expect(r.className).toContain('pl-11');
		a.unmount();
		const b = render(AppPulse, { film: true, days: 7, rollouts: [] });
		for (const r of b.container.querySelectorAll('.rec-row')) { expect(r.className).toContain('px-4'); expect(r.className).not.toContain('pl-11'); }
	});
});
