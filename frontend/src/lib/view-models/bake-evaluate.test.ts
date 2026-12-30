import { describe, expect, it } from 'vitest';
import cases from './testdata/bake-cases.json';
import { evaluateMs, bakeLength, evaluateCheck, readerFresh, isReset } from './bake-evaluate';
import type { HealthCheck } from '../../types';

// The cases are generated from rollout-controller pkg/bake TestEvaluate/TestLength and ALSO run against the Go Evaluate by
// rollout-dashboard pkg/kubernetes/bake_cases_test.go: one fixture, two implementations.
describe('evaluateMs (shared fixture with pkg/bake)', () => {
	it('has the whole Go table', () => expect(cases.evaluate.length).toBe(67));
	for (const c of cases.evaluate) {
		it(c.name, () => {
			const st = c.status as Parameters<typeof evaluateMs>[0];
			const got = evaluateMs(st, c.spec as Parameters<typeof evaluateMs>[1], c.cutoffMs, c.percent, c.nowMs, (c as { reader?: Parameters<typeof evaluateMs>[5] }).reader ?? null);
			expect({ baked: got.baked, failed: got.failed, notApplicable: got.notApplicable, reason: got.reason, remainingMs: got.remainingMs }).toEqual({
				baked: c.want.baked,
				failed: c.want.failed,
				notApplicable: c.want.notApplicable,
				reason: c.want.reason,
				remainingMs: c.want.remainingMs
			});
			if (c.want.lengthMs) expect(got.lengthMs).toBe(c.want.lengthMs);
		});
	}
});

describe('bakeLength (shared fixture)', () => {
	for (const c of cases.length) it(c.name, () => expect(bakeLength(c.spec, c.percent)).toBe(c.wantMs));
});

describe('evaluateCheck on a HealthCheck as the API returns it', () => {
	const T0 = Date.parse('2026-12-22T12:00:00Z');
	const iso = (ms: number) => new Date(T0 + ms).toISOString();
	const hc = (status: Partial<NonNullable<HealthCheck['status']>>, bake = { time: '10m' }): HealthCheck =>
		({ metadata: { name: 'pods', namespace: 'prod' }, spec: { bake }, status }) as HealthCheck;

	it('parses RFC3339 and Go durations', () => {
		const r = evaluateCheck(hc({ status: 'Healthy', healthySince: iso(120_000), lastEvaluatedTime: iso(300_000) }), T0 + 60_000, null, new Date(T0 + 300_000));
		expect(r).toMatchObject({ reason: 'Baking', remainingMs: 420_000, lengthMs: 600_000 });
	});
	it('a patch scales the length', () => {
		const r = evaluateCheck(hc({ status: 'Healthy', healthySince: iso(120_000), lastEvaluatedTime: iso(240_000) }), T0 + 60_000, 25, new Date(T0 + 240_000));
		expect(r.lengthMs).toBe(150_000);
	});
	it('an unparsable time is unset, never now', () => {
		const r = evaluateCheck(hc({ status: 'Healthy', healthySince: 'nonsense', lastEvaluatedTime: iso(0) }), T0 + 60_000, null, new Date(T0 + 900_000));
		expect(r.reason).toBe('Pending');
	});
	// the check was reset for this reader's own (deployment, attempt): fresh without a newer lastEvaluatedTime
	const reader = { namespace: 'prod', name: 'api', deploymentId: 41, attempt: 1 };
	const entry = (deploymentId: number, attempt: number) => [{ namespace: 'prod', name: 'api', deploymentId, attempt }];
	it('a reading answering the reader\'s own (deployment, attempt) is fresh, whatever its lastEvaluatedTime', () => {
		const st = { status: 'Healthy', healthySince: iso(0), lastEvaluatedTime: iso(0), observedRollouts: entry(41, 1) };
		expect(evaluateCheck(hc(st), T0 + 60_000, null, new Date(T0 + 12 * 60_000), reader)).toMatchObject({ baked: true });
		expect(evaluateCheck(hc(st), T0 + 60_000, null, new Date(T0 + 12 * 60_000))).toMatchObject({ baked: false, reason: 'Pending' });
	});
	it('attempt 1 of deployment 41 is not attempt 1 of deployment 40: both numbers must match', () => {
		const st = (e: ReturnType<typeof entry>) => hc({ status: 'Healthy', healthySince: iso(0), lastEvaluatedTime: iso(0), observedRollouts: e });
		expect(evaluateCheck(st(entry(40, 1)), T0 + 60_000, null, new Date(T0 + 12 * 60_000), reader).baked).toBe(false);
		expect(evaluateCheck(st(entry(41, 2)), T0 + 60_000, null, new Date(T0 + 12 * 60_000), reader).baked).toBe(false);
		expect(evaluateCheck(st(entry(41, 1)), T0 + 60_000, null, new Date(T0 + 12 * 60_000), reader).baked).toBe(true);
	});
	it('the reset (Pending, "Re-check for ...") is never a fresh reading', () => {
		const st = { status: 'Pending' as const, message: 'Re-check for prod/api attempt 1', observedRollouts: entry(41, 1) };
		expect(isReset({ status: st.status, message: st.message })).toBe(true);
		expect(readerFresh({ status: st.status, message: st.message, observedRollouts: st.observedRollouts }, reader)).toBe(false);
		expect(readerFresh({ status: 'Pending', message: 'waiting', observedRollouts: st.observedRollouts }, reader)).toBe(true);
	});
	it('no check: Pending, no length', () => expect(evaluateCheck(null, T0, null, new Date(T0))).toMatchObject({ baked: false, failed: false, lengthMs: 0 }));
});
