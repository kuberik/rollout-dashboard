import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/svelte-query';
import { fleetHydrated, installFleetPersistence, isFleetKey } from './fleet-persist';

describe('isFleetKey', () => {
	it('the list, health checks, cluster info, schedules and GitHub status; never a single rollout or a GitHub answer', () => {
		expect(isFleetKey(['rollouts', 'all'])).toBe(true);
		expect(isFleetKey(['fleet-health-checks'])).toBe(true);
		expect(isFleetKey(['cluster-info'])).toBe(true);
		expect(isFleetKey(['network-schedules', ['', 'prod']])).toBe(true);
		expect(isFleetKey(['github-status'])).toBe(true);
		expect(isFleetKey(['rollouts', 'namespace', 'dev'])).toBe(false);
		expect(isFleetKey(['rollout', 'dev', 'app', undefined])).toBe(false);
		expect(isFleetKey(['github-changes', 30, undefined])).toBe(false);
	});
});

describe('without IndexedDB (jsdom, private mode)', () => {
	it('installs, hydrates nothing and leaves the client alone', async () => {
		const client = new QueryClient();
		const stop = installFleetPersistence(client);
		await fleetHydrated();
		expect(client.getQueryData(['rollouts', 'all'])).toBeUndefined();
		client.setQueryData(['rollouts', 'all'], { rollouts: { items: [] } });
		expect(client.getQueryData(['rollouts', 'all'])).toEqual({ rollouts: { items: [] } });
		stop();
	});
});
