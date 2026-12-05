/** test/dev helper: the mock hub's /api/rollouts answer installed as the live source, so `rolloutsList` reads it as the page does */
import { respond } from '$lib/demo/respond';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import type { RolloutsListResponse } from '$lib/api/rollouts';

export function mockHubAnswer(opts: Parameters<typeof respond>[2] = {}): RolloutsListResponse {
	return JSON.parse(respond('GET', '/api/rollouts', opts).body as string) as RolloutsListResponse;
}
export function installMockSource(d: RolloutsListResponse, now: Date): void {
	installLiveSource({ rollouts: d.rollouts?.items ?? [], environments: d.environments?.items ?? [], rolloutDependencies: d.rolloutDependencies ?? null, kustomizations: [], kruiseRollouts: [], changes: [], changesState: 'not_connected', healthChecks: [], github: { configured: false, connected: false }, me: '', now } as never);
}
