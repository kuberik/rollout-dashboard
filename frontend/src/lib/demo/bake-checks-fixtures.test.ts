import { describe, it, expect, afterAll } from 'vitest';
import { install } from './bake-checks-fixtures';
import { extraRollouts, extraManaged, extraOverviewHealthChecks } from './extra-fixtures';
import { releaseBake, stageBake, parseStepStart, STEP_START_ANNOTATION, bakeFailures, checkBakes, currentAttempt, bakeCutoffMs, type BakeRollout } from '../view-models/bake-checks';
import type { HealthCheck } from '../../types';

install(true);
afterAll(() => install(false));
const get = (app: string) => extraRollouts().find((r) => (r.metadata as { name: string; namespace: string }).name === app && (r.metadata as { namespace: string }).namespace.includes('-prod-')) as unknown as BakeRollout;
const checksOf = (ns: string) => (extraOverviewHealthChecks(ns) as { healthChecks: HealthCheck[] }).healthChecks;
const now = () => new Date();

describe('bake fixtures read through the view model', () => {
	it('no rollout carries bake rows', () => {
		for (const app of ['catalog-api', 'payments-api', 'search-api']) expect((get(app) as { status: Record<string, unknown> }).status.bakes).toBeUndefined();
	});
	it('catalog-api: the stage the gate saw 2m36s ago reads the pod check, half baked; the Deployment check does not gate', () => {
		const kr = extraManaged('catalog-api-prod-us-east-1')![0].object as { metadata: { annotations: Record<string, string> } };
		const start = parseStepStart(kr.metadata.annotations[STEP_START_ANNOTATION])!;
		expect([start.step, start.attempt]).toEqual([2, '1.1']);
		const st = stageBake(checksOf('catalog-api-prod-us-east-1'), start.seenAt, null, now())!;
		expect(st.phase).toBe('baking');
		expect(st.ready).toBe(false);
		expect(st.totalMs).toBe(5 * 60_000);
		expect(st.fraction).toBeGreaterThan(0.4);
		expect(st.fraction).toBeLessThan(0.6);
		expect(st.checks.map((c) => c.name)).toEqual(['catalog-api-pods']);
	});
	it('payments-api: attempt 2, the cutoff is the retry, the pod check crashed and its record is read off the check', () => {
		const r = get('payments-api');
		const cs = checksOf('payments-api-prod-us-east-1');
		expect(currentAttempt(r)).toBe('1.2');
		// the retry (11m ago) is the cutoff, not the deploy 18m ago
		expect(Date.now() - bakeCutoffMs(r)!).toBeGreaterThan(10.9 * 60_000);
		expect(Date.now() - bakeCutoffMs(r)!).toBeLessThan(11.2 * 60_000);
		const f = bakeFailures(r, cs, now());
		expect(f).toHaveLength(1);
		expect(f[0]).toMatchObject({ check: 'payments-api-pods', reason: 'unhealthy' });
		expect(f[0].message).toContain('restarted 6 times');
		const b = releaseBake(r, cs, now())!;
		expect(b.phase).toBe('failed');
		// the clock stops where the controller stopped it: 4m of the 10m bake
		expect(Math.round(b.elapsedMs / 60_000)).toBe(4);
	});
	it('search-api: a patch bakes at scaled length (30m -> 3m) and the latency alert, Pending, is waited for while its clock runs', () => {
		const r = get('search-api');
		const cs = checksOf('search-api-prod-eu-west-1');
		const s = releaseBake(r, cs, now())!;
		expect(s.source).toBe('checks');
		expect(s.totalMs).toBe(3 * 60_000);
		const alert = checkBakes(r, cs, now()).find((c) => c.name === 'search-api-high-latency')!;
		expect(alert.totalMs).toBe(90_000);
		// Healthy since 72s ago, nothing subtracted for the 24s it has been Pending
		expect(Math.round(alert.elapsedMs / 1000)).toBe(72);
		expect(checkBakes(r, cs, now()).find((c) => c.name === 'search-api-kustomization')!.phase).toBe('Baked');
	});
});
