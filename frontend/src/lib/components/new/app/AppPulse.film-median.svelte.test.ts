import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import AppPulse from './AppPulse.svelte';

/** ?opt=film r5b AD B2 (too minimal): the default page's Median to healthy stays on the film page, as one more Last 7 days row. */
describe('AppPulse film: Median to healthy', () => {
	it('is the fourth row, after Deploys, Failed and Rolled back', () => {
		const { container } = render(AppPulse, { props: { film: true, days: 7, rollouts: [] as never } });
		const labels = [...container.querySelectorAll('[data-app-record] dt')].map((d) => d.textContent);
		expect(labels).toEqual(['Deploys', 'Failed', 'Rolled back', 'Median to healthy']);
		expect(container.querySelectorAll('[data-app-record] dd')[3].textContent).toBe('—');
	});
});
