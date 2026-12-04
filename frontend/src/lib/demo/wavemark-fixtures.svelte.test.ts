/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, describe, expect, it, vi } from 'vitest';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { fixtureSource } from '$lib/components/home/sketch/home-data';
import { placeHolds } from '$lib/components/new/data';
import { stateKeyOf } from '$lib/view-models/app-state-word';
import { respond } from './respond';
import { resetDemoState } from './state';
import { install } from './wavemark-fixtures';

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));

/* MOCK_FIXTURES=wavemark: the state the strip draws for each site (the same StateKey every surface reads: app-state-word.ts) */
const EXPECT: { app: string; dev: string; staging: string; prod: Record<string, string> }[] = [
	{ app: 'cart-pricing', dev: 'rest', staging: 'rest', prod: { 'us-east-1': 'deploying', 'eu-west-1': 'rest' } },
	{ app: 'order-router', dev: 'rest', staging: 'deploying', prod: { 'us-east-1': 'checking', 'eu-west-1': 'held', 'ap-southeast-2': 'rest' } },
	{ app: 'fraud-scorer', dev: 'rest', staging: 'approval', prod: { 'us-east-1': 'failed', 'eu-west-1': 'deploying', 'eu-central-1': 'checking', 'ap-southeast-2': 'held', 'ap-northeast-1': 'rest', 'sa-east-1': 'rest' } }
];

describe('wavemark fixtures: per-site states as the strip reads them', () => {
	install(true);
	resetDemoState('calm');
	const l = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	installLiveSource({ ...fixtureSource(), rollouts: l.rollouts.items, environments: l.environments.items, healthChecks: l.rolloutHealthChecks?.items ?? [], kustomizations: [], kruiseRollouts: [], rolloutDependencies: { items: [] } } as never);
	afterAll(() => {
		installLiveSource(null);
		install(false);
		resetDemoState('calm');
	});
	for (const c of EXPECT)
		it(`${c.app}: dev ${c.dev}, staging ${c.staging}, prod ${Object.values(c.prod).join(' / ')}`, () => {
			const ps = placeHolds(c.app, 'calm');
			const key = (tier: string, label?: string) => {
				const p = ps.find((x) => x.tier === tier && (label ? x.label === label : true))!;
				return stateKeyOf(p.state, p.bakePaused, p.rolledBack);
			};
			expect(key('dev')).toBe(c.dev);
			expect(key('staging')).toBe(c.staging);
			expect(ps.filter((p) => p.tier === 'prod')).toHaveLength(Object.keys(c.prod).length);
			for (const [site, want] of Object.entries(c.prod)) expect(key('prod', site), `${c.app} prod ${site}`).toBe(want);
		});
});
