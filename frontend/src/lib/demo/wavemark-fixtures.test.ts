import { afterAll, describe, expect, it } from 'vitest';
import { extraEnvironments, extraRollouts } from './extra-fixtures';
import { install } from './wavemark-fixtures';

/* MOCK_FIXTURES=wavemark: the three apps whose prod node has several sites in mixed states (the strip's one-mark-per-node options) */
const EXPECT: { app: string; dev: string; staging: string; prod: Record<string, string>; waves: Record<string, number> }[] = [
	{
		app: 'cart-pricing', dev: 'rest', staging: 'rest',
		prod: { 'us-east-1': 'deploying', 'eu-west-1': 'rest' },
		waves: { 'us-east-1': 1, 'eu-west-1': 2 }
	},
	{
		app: 'order-router', dev: 'rest', staging: 'deploying',
		prod: { 'us-east-1': 'checking', 'eu-west-1': 'held', 'ap-southeast-2': 'rest' },
		waves: { 'us-east-1': 1, 'eu-west-1': 2, 'ap-southeast-2': 2 }
	},
	{
		app: 'fraud-scorer', dev: 'rest', staging: 'approval',
		prod: { 'us-east-1': 'failed', 'eu-west-1': 'deploying', 'eu-central-1': 'checking', 'ap-southeast-2': 'held', 'ap-northeast-1': 'rest', 'sa-east-1': 'rest' },
		waves: { 'us-east-1': 1, 'eu-west-1': 2, 'eu-central-1': 2, 'ap-southeast-2': 3, 'ap-northeast-1': 3, 'sa-east-1': 3 }
	}
];

describe('wavemark fixtures', () => {
	install(true);
	afterAll(() => {
		install(false);
		});

	for (const c of EXPECT) {
		it(`${c.app}: prod namespaces are <app>-prod-<site> and the Environment carries each site's wave`, () => {
			const envs = extraEnvironments().filter((e) => (e.metadata as { name: string }).name === c.app) as unknown as { metadata: { namespace: string }; spec: { environment: string; site: string; wave?: number } }[];
			for (const [site, wave] of Object.entries(c.waves)) {
				const e = envs.find((x) => x.metadata.namespace === `${c.app}-prod-${site}`)!;
				expect(e.spec.environment).toBe('prod');
				expect(e.spec.wave).toBe(wave);
			}
			expect(envs.filter((e) => e.spec.environment !== 'prod')).toHaveLength(2);
		});
	}

	it('heads: bake status and gates per site', () => {
		type R = { metadata: { namespace: string }; status: { history: { bakeStatus: string }[]; gates: { kind: string; passing: boolean }[] } };
		const rs = extraRollouts() as unknown as R[];
		const at = (ns: string) => rs.find((r) => r.metadata.namespace === ns)!;
		const bake = (ns: string) => at(ns).status.history[0].bakeStatus;
		expect(['cart-pricing-prod-us-east-1', 'cart-pricing-prod-eu-west-1'].map(bake)).toEqual(['Deploying', 'Succeeded']);
		expect(['order-router-staging', 'order-router-prod-us-east-1', 'order-router-prod-eu-west-1', 'order-router-prod-ap-southeast-2'].map(bake)).toEqual(['Deploying', 'InProgress', 'Succeeded', 'Succeeded']);
		expect(['fraud-scorer-prod-us-east-1', 'fraud-scorer-prod-eu-west-1', 'fraud-scorer-prod-eu-central-1'].map(bake)).toEqual(['Failed', 'Deploying', 'InProgress']);
		/* held by a rule: a closed deploy window; held by a person: staging's approval gate */
		for (const ns of ['order-router-prod-eu-west-1', 'fraud-scorer-prod-ap-southeast-2']) expect(at(ns).status.gates.some((g) => g.kind === 'schedule' && !g.passing), ns).toBe(true);
		expect(at('fraud-scorer-staging').status.gates.some((g) => g.kind === 'approval' && !g.passing)).toBe(true);
	});

	it('ledger-sync: 12 prod sites, 10 auto-rolled back (AutoRollback head over the failed build), 2 healthy', () => {
		type R = { metadata: { name: string; namespace: string }; status: { history: { bakeStatus: string; deployKind?: string; rollbackOf?: number; id?: number }[]; conditions?: { type: string; reason: string }[] } };
		const prod = (extraRollouts() as unknown as R[]).filter((r) => r.metadata.name === 'ledger-sync' && r.metadata.namespace.startsWith('ledger-sync-prod-'));
		expect(prod).toHaveLength(12);
		const back = prod.filter((r) => r.status.history[0].deployKind === 'AutoRollback');
		expect(back).toHaveLength(10);
		for (const r of back) {
			expect(r.status.history[1].bakeStatus).toBe('Failed');
			expect(r.status.history[0].rollbackOf).toBe(r.status.history[1].id);
			expect(r.status.conditions?.some((c) => c.type === 'AutoRollback' && c.reason === 'RolledBack')).toBe(true);
		}
	});
});
