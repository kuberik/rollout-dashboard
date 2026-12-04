import { describe, it, expect, afterEach } from 'vitest';
import { render } from '@testing-library/svelte';
import WithQueryClient from '$lib/testing/WithQueryClient.svelte';
import Home from './Home.svelte';
import { installEdge, uninstallEdge } from '$lib/testing/edge-source';

/** Home's Spotlight offers Roll back on a failing-now ask, and its app name links to the rollout. */
afterEach(uninstallEdge);

describe('the Home Spotlight, rendered', () => {
	it('a failing-now ask has Roll back, and its title (the change, or the app when there is none) is the link to the rollout', () => {
		installEdge();
		const c = render(WithQueryClient, { props: { component: Home as never, props: { state: 'incident' } } }).container;
		expect(c.querySelectorAll('[data-spotlight] [data-action="rollback"]').length).toBeGreaterThan(0);
		expect(c.querySelector('[data-spotlight] a.tap-link')?.getAttribute('href')).toMatch(/^\/rollouts\//);
	});
});
