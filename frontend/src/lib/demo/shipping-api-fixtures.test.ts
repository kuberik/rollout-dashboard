import { afterAll, describe, expect, it } from 'vitest';
import { extraEnvironments, extraOverviewHealthChecks, extraRollouts } from './extra-fixtures';
import { install, SHIPPING_APP } from './shipping-api-fixtures';

type H = { version: { version: string }; bakeStatus: string; deployKind?: string; rollbackOf?: number; failedHealthChecks?: { name: string }[] };
type R = { metadata: { namespace: string; name: string }; spec: Record<string, unknown>; status: { history: H[]; gates: { kind: string; passing: boolean; allowedVersions: string[] }[]; availableReleases: unknown[] } };

describe('shipping-api fixture (MOCK_FIXTURES=film-app)', () => {
	install(true);
	afterAll(() => install(false));
	const rs = () => extraRollouts().filter((r) => (r.metadata as R['metadata']).name === SHIPPING_APP) as unknown as R[];
	const at = (key: string) => rs().find((r) => r.metadata.namespace === `${SHIPPING_APP}-${key}`)!;
	const head = (key: string) => at(key).status.history[0];

	it('has nine releases and seven places', () => {
		expect(at('dev').status.availableReleases).toHaveLength(9);
		expect(extraEnvironments().filter((e) => (e.metadata as { name: string }).name === SHIPPING_APP)).toHaveLength(7);
	});

	it('heads: dev checking, staging failed, prod waves', () => {
		expect([head('dev').version.version, head('dev').bakeStatus]).toEqual(['3.28.0', 'InProgress']);
		expect([head('staging').version.version, head('staging').bakeStatus]).toEqual(['3.27.0', 'Failed']);
		expect([head('prod-us-east-1').version.version, head('prod-us-east-1').bakeStatus]).toEqual(['3.26.0', 'Succeeded']);
		expect([head('prod-eu-west-1').version.version, head('prod-eu-west-1').bakeStatus]).toEqual(['3.26.0', 'Succeeded']);
		expect([head('prod-us-east-2').version.version, head('prod-us-east-2').bakeStatus]).toEqual(['3.26.0', 'Succeeded']);
		for (const k of ['prod-ap-southeast-2', 'prod-eu-central-1']) expect([head(k).version.version, head(k).bakeStatus]).toEqual(['3.24.0', 'Succeeded']);
	});

	it('staging failed on HighErrorRate, one of three checks, and did not opt into autoRollback', () => {
		expect(head('staging').failedHealthChecks?.[0].name).toBe('shipping-api-high-error-rate');
		expect(at('staging').spec.autoRollback).toBeUndefined();
		const checks = (extraOverviewHealthChecks('shipping-api-staging')!.healthChecks as { metadata: { name: string }; status: { status: string } }[]).map((c) => [c.metadata.name, c.status.status]);
		expect(checks).toEqual([['shipping-api-kustomization', 'Healthy'], ['shipping-api-high-latency', 'Healthy'], ['shipping-api-high-error-rate', 'Unhealthy']]);
	});

	it('prod us-east-1 rolled 3.25.0 back to 3.24.0 automatically, then 3.26.0 succeeded', () => {
		const h = at('prod-us-east-1').status.history;
		expect(at('prod-us-east-1').spec.autoRollback).toBeTruthy();
		expect(h[1]).toMatchObject({ deployKind: 'AutoRollback', rollbackOf: 6 });
		expect(h[1].version.version).toBe('3.24.0');
		expect(h[2].version.version).toBe('3.25.0');
		expect(h[2].bakeStatus).toBe('Failed');
		expect(h[2].failedHealthChecks?.[0].name).toBe('shipping-api-high-error-rate');
	});

	it('wave 3 holds 3.26.0 behind an approval gate', () => {
		for (const k of ['prod-ap-southeast-2', 'prod-eu-central-1']) {
			const g = at(k).status.gates.find((x) => x.kind === 'approval')!;
			expect(g.passing).toBe(false);
			expect(g.allowedVersions).not.toContain('sa-26');
		}
	});

	it('wave 3: the leader (ap-southeast-2) is held by the approval; its follower (eu-central-1) waits for the leader, as upstreamOf says', () => {
		const promo = (k: string) => at(k).status.gates.find((x) => x.kind === 'promotion')!;
		const cand = (k: string) => (at(k).status as unknown as { candidates: { blockedBy: string[] }[] }).candidates[0].blockedBy;
		/* the leader's promotion gate (wave 2 done) lets 3.26.0 through: only the approval refuses it */
		expect(promo('prod-ap-southeast-2').allowedVersions).toContain('sa-26');
		/* the follower takes its version from the leader (sites-waves.ts upstreamOf): its promotion gate allows only what the leader ran */
		expect(promo('prod-eu-central-1').allowedVersions).not.toContain('sa-26');
		for (const k of ['prod-ap-southeast-2', 'prod-eu-central-1']) expect(cand(k)).toContain('approval-gate-shipping-api');
	});

	it('every place has three health checks', () => {
		for (const k of ['dev', 'staging', 'prod-us-east-1', 'prod-eu-west-1', 'prod-us-east-2', 'prod-ap-southeast-2', 'prod-eu-central-1']) expect(extraOverviewHealthChecks(`shipping-api-${k}`)?.healthChecks).toHaveLength(3);
	});
});
