import { describe, test, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor } from '@testing-library/svelte';
import WithQueryClient from '$lib/testing/WithQueryClient.svelte';

/* The Changes tabs are drawn from /api/github/changes, which answers seconds after the fleet list. Until it does, both tabs show
   placeholders, never an empty ledger ("Nothing shipped yet") or a filter that matched nothing. */
const state = vi.hoisted(() => ({
	page: {
		params: {} as Record<string, string>,
		url: new URL('http://localhost/changes/shipped'),
		route: { id: null as string | null },
		status: 200,
		error: null,
		data: {},
		form: null
	}
}));
vi.mock('$app/state', () => state);
vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	afterNavigate: () => {},
	beforeNavigate: () => {}
}));
import Shipped from './shipped/+page.svelte';
import InFlight from './+page.svelte';

afterEach(() => vi.unstubAllGlobals());

function stub(status: object, changes: 'never' | 'unauthorized') {
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: RequestInfo | URL) => {
			const url = String(input);
			if (url.includes('/auth/github/status'))
				return new Response(JSON.stringify(status), { status: 200 });
			if (url.includes('/api/github/changes')) {
				if (changes === 'never') return new Promise<Response>(() => {});
				return new Response(JSON.stringify({ error: 'github_not_connected' }), { status: 401 });
			}
			return new Response(
				JSON.stringify({
					rollouts: { items: [] },
					environments: { items: [] },
					rolloutDependencies: { items: [] },
					clusters: [],
					clusterErrors: []
				}),
				{ status: 200 }
			);
		})
	);
}

describe('Changes tabs while the GitHub changes are on their way', () => {
	test('History draws placeholders, not "Nothing shipped yet"', async () => {
		state.page.url = new URL('http://localhost/changes/shipped');
		stub({ configured: true, connected: true, login: 'someone' }, 'never');
		render(WithQueryClient, { props: { component: Shipped } } as never);
		await waitFor(
			() =>
				expect(
					document.querySelector('[data-shipped][data-loading] [data-skel-list]')
				).not.toBeNull(),
			{ timeout: 4000 }
		);
		expect(screen.queryByText('Nothing shipped yet')).not.toBeInTheDocument();
	});
	test('In flight draws placeholders, not "No changes match this filter"', async () => {
		state.page.url = new URL('http://localhost/changes');
		stub({ configured: true, connected: true, login: 'someone' }, 'never');
		render(WithQueryClient, { props: { component: InFlight } } as never);
		await waitFor(
			() =>
				expect(
					document.querySelector('[data-plumb][data-loading] [data-skel-list]')
				).not.toBeNull(),
			{ timeout: 4000 }
		);
		expect(screen.queryByText('No changes match this filter.')).not.toBeInTheDocument();
		expect(screen.queryByText('Nothing has landed yet.')).not.toBeInTheDocument();
	});
	test('History with GitHub not connected says so and offers Connect', async () => {
		state.page.url = new URL('http://localhost/changes/shipped');
		stub({ configured: true, connected: false }, 'unauthorized');
		render(WithQueryClient, { props: { component: Shipped } } as never);
		await waitFor(() => expect(screen.getByText('Changes need GitHub')).toBeInTheDocument(), {
			timeout: 4000
		});
		expect(screen.queryByText('Nothing shipped yet')).not.toBeInTheDocument();
		expect(screen.getAllByRole('button', { name: /Connect GitHub/i }).length).toBeGreaterThan(0);
	});
});
