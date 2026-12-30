import { describe, it, expect } from 'vitest';
import {
	bakeCutoffMs,
	bakePercent,
	legacyCheckSpec,
	checkBake,
	checkBakes,
	releaseBake,
	stageBake,
	generatedStepChecks,
	mergeChecks,
	selectorMatches,
	STEP_CHECK_ROLLOUT_LABEL,
	stepCheckRolloutSelector,
	stageCutoff,
	parseStepStart,
	parseLatchedPercent,
	bakeFailures,
	deployLeftMs,
	hasChecks,
	failureWord,
	currentAttempt,
	type BakeRollout
} from './bake-checks';
import type { HealthCheck } from '../../types';

const T0 = Date.parse('2026-12-22T12:00:00Z');
const MIN = 60_000;
const iso = (ms: number) => new Date(T0 + ms).toISOString();
/** minutes after T0 */
const at = (m: number) => iso(m * MIN);
const now = (m: number) => new Date(T0 + m * MIN);

/** a check as the API returns it; times are minutes after T0 */
type St = { status: string; healthySince?: number; evaluated?: number; error?: number; change?: number; message?: string };
const check = (name: string, st: St, bake?: Record<string, string>, extra: Record<string, unknown> = {}): HealthCheck =>
	({
		metadata: { name, namespace: 'prod' },
		spec: { class: 'kstatus', ...(bake ? { bake } : {}), ...extra },
		status: {
			status: st.status,
			message: st.message ?? '',
			...(st.change != null ? { lastChangeTime: at(st.change) } : {}),
			...(st.healthySince != null ? { healthySince: at(st.healthySince) } : {}),
			...(st.evaluated != null ? { lastEvaluatedTime: at(st.evaluated) } : {}),
			...(st.error != null ? { lastErrorTime: at(st.error) } : {})
		}
	}) as HealthCheck;

/** a Rollout whose attempt began at minute 1 */
const rollout = (over: Record<string, unknown> = {}, head: Record<string, unknown> = {}): BakeRollout =>
	({ spec: {}, status: { history: [{ attempt: 1, timestamp: at(1), ...head }] }, ...over }) as BakeRollout;

describe('the Rollout inputs', () => {
	it('cutoff is the later of the deploy and the last retry', () => {
		expect(bakeCutoffMs(rollout())).toBe(T0 + MIN);
		expect(bakeCutoffMs(rollout({}, { lastRetryTimestamp: at(4) }))).toBe(T0 + 4 * MIN);
		// a retry stamp older than the deploy cannot pull the cutoff back
		expect(bakeCutoffMs(rollout({}, { lastRetryTimestamp: at(0) }))).toBe(T0 + MIN);
	});
	it('no history: no cutoff, no per-check bake', () => {
		expect(bakeCutoffMs({ status: { history: [] } })).toBeNull();
		expect(bakeCutoffMs(null)).toBeNull();
		expect(checkBake({ status: {} }, check('a', { status: 'Healthy' }), now(5))).toBeNull();
	});
	it('scale: bakePercent only when the deployed release is a patch', () => {
		const spec = { patches: { bakePercent: 25 } };
		expect(bakePercent(rollout({ spec }))).toBeNull();
		expect(bakePercent(rollout({ spec }, { version: { patches: '1.2.0' } }))).toBe(25);
		expect(bakePercent(rollout({ spec: {} }, { version: { patches: '1.2.0' } }))).toBeNull();
	});
	it('a legacy bakeTime/deployTimeout becomes the spec of a check that has none', () => {
		expect(legacyCheckSpec(rollout())).toBeNull();
		expect(legacyCheckSpec(rollout({ spec: { bakeTime: '10m', deployTimeout: '15m' } }))).toEqual({ time: 10 * MIN, timeout: 25 * MIN }); // bakeTime + deployTimeout, absolute
		expect(legacyCheckSpec(rollout({ spec: { deployTimeout: '15m' } }))).toEqual({ time: null, timeout: 15 * MIN });
	});
	it('currentAttempt', () => {
		expect(currentAttempt(rollout())).toBe('0.1');
		expect(currentAttempt({ status: { history: [{}] } })).toBe('0.0');
		// the attempt counts the tries of one deployment: it takes the deployment too to name a try
		expect(currentAttempt({ status: { history: [{ id: 41, attempt: 1 }] } })).toBe('41.1');
		expect(currentAttempt({ status: { history: [{ id: 40, attempt: 3 }] } })).not.toBe(currentAttempt({ status: { history: [{ id: 41, attempt: 3 }] } }));
	});
});

describe('checkBake: one check against the attempt', () => {
	const r = rollout();
	it('Healthy for part of the length is Baking, with counted time and time left', () => {
		const b = checkBake(r, check('pods', { status: 'Healthy', healthySince: 2, evaluated: 5 }, { time: '10m' }), now(5))!;
		expect(b).toMatchObject({ phase: 'Baking', totalMs: 10 * MIN, elapsedMs: 3 * MIN, leftMs: 7 * MIN, started: true });
		expect(b.fraction).toBeCloseTo(0.3);
	});
	it('Healthy since before the cutoff counts from the cutoff', () => {
		const b = checkBake(r, check('pods', { status: 'Healthy', healthySince: 0.5, evaluated: 5 }, { time: '10m' }), now(5))!;
		expect(b.elapsedMs).toBe(4 * MIN);
	});
	it('Healthy for the whole length is Baked and whole', () => {
		const b = checkBake(r, check('pods', { status: 'Healthy', healthySince: 2, evaluated: 13 }, { time: '10m' }), now(13))!;
		expect(b).toMatchObject({ phase: 'Baked', elapsedMs: 10 * MIN, leftMs: 0, fraction: 1 });
	});
	it('a Pending check is waited for and its clock keeps running : nothing is subtracted', () => {
		// Healthy since 2, Pending since 6, now 9: 7m counted of 10m; the deadline (cutoff 1 + absolute timeout 15m = 16) runs
		const b = checkBake(r, check('pods', { status: 'Pending', healthySince: 2, change: 6, evaluated: 9 }, { time: '10m', timeout: '15m' }), now(9))!;
		expect(b).toMatchObject({ phase: 'Waiting', elapsedMs: 7 * MIN, started: true, startLeftMs: 7 * MIN });
		expect(b.failure).toBeNull();
	});
	it('a Pending stretch in the middle costs nothing', () => {
		// Healthy since 2, Pending 6..9, Healthy again, now 11: 11 - 2 = 9m
		const b = checkBake(r, check('pods', { status: 'Healthy', healthySince: 2, change: 9, evaluated: 11 }, { time: '10m' }), now(11))!;
		expect(b).toMatchObject({ phase: 'Baking', elapsedMs: 9 * MIN });
	});
	it('Pending past cutoff + length + timeout fails the bake: TimedOut', () => {
		const b = checkBake(r, check('pods', { status: 'Pending', healthySince: 2, change: 6, evaluated: 17 }, { time: '10m', timeout: '15m' }), now(17))!;
		expect(b).toMatchObject({ phase: 'Failed', failure: 'TimedOut' });
	});
	it('Pending with no timeout has no countdown', () => {
		const b = checkBake(r, check('pods', { status: 'Pending', healthySince: 2, change: 6, evaluated: 9 }, { time: '10m' }), now(9))!;
		expect(b.startLeftMs).toBeNull();
	});
	it('an error after the cutoff fails the bake: Unhealthy, even after recovery', () => {
		const b = checkBake(r, check('pods', { status: 'Healthy', healthySince: 6, error: 4, evaluated: 7 }, { time: '10m' }), now(7))!;
		expect(b).toMatchObject({ phase: 'Failed', failure: 'Unhealthy' });
	});
	it('an error from before the cutoff belongs to an earlier attempt', () => {
		const b = checkBake(r, check('pods', { status: 'Healthy', healthySince: 2, error: 0.5, evaluated: 5 }, { time: '10m' }), now(5))!;
		expect(b.phase).toBe('Baking');
	});
	it('a stale Healthy reading (evaluated before the cutoff) has counted nothing', () => {
		const b = checkBake(r, check('pods', { status: 'Healthy', healthySince: 0.2, evaluated: 0.5 }, { time: '10m' }), now(5))!;
		expect(b).toMatchObject({ phase: 'Waiting', elapsedMs: 0, started: false });
	});
	it('never Baked in time fails the bake: TimedOut; before that it counts down to the deadline', () => {
		const spec = { time: '10m', timeout: '15m' };
		expect(checkBake(r, check('pods', { status: 'Pending', evaluated: 2 }, spec), now(3))!).toMatchObject({ phase: 'Waiting', startLeftMs: 13 * MIN });
		expect(checkBake(r, check('pods', { status: 'Pending', evaluated: 2 }, spec), now(17))!).toMatchObject({ phase: 'Failed', failure: 'TimedOut' });
	});
	it('a check with no spec.bake takes the Rollout legacy bakeTime, scaled for a patch', () => {
		const legacy = rollout({ spec: { bakeTime: '20m', patches: { bakePercent: 25 } } }, { version: { patches: '1.0.0' } });
		const c = check('kustomization', { status: 'Healthy', healthySince: 2, evaluated: 4 });
		expect(checkBake(legacy, c, now(4))!.totalMs).toBe(5 * MIN);
		// with no bakeTime at all it is Baked at the first fresh Healthy reading
		expect(checkBake(r, c, now(4))!).toMatchObject({ phase: 'Baked', totalMs: 0 });
	});
	it('the check spec wins over the Rollout legacy bakeTime', () => {
		const legacy = rollout({ spec: { bakeTime: '20m' } });
		const b = checkBake(legacy, check('pods', { status: 'Healthy', healthySince: 2, evaluated: 4 }, { time: '10m' }), now(4))!;
		expect(b.totalMs).toBe(10 * MIN);
	});
	it('a patch scales the length and the minTime floors it', () => {
		const patch = rollout({ spec: { patches: { bakePercent: 10 } } }, { version: { patches: '1.0.0' } });
		const c = (min?: string) => check('pods', { status: 'Healthy', healthySince: 2, evaluated: 3 }, { time: '30m', ...(min ? { minTime: min } : {}) });
		expect(checkBake(patch, c(), now(3))!.totalMs).toBe(3 * MIN);
		expect(checkBake(patch, c('5m'), now(3))!.totalMs).toBe(5 * MIN);
		expect(checkBake(r, c(), now(3))!.totalMs).toBe(30 * MIN);
	});
});

describe('releaseBake: the release across its checks', () => {
	const r = rollout();
	const pods = (over: Partial<St> = {}) => check('pods', { status: 'Healthy', healthySince: 2, evaluated: 5, ...over }, { time: '10m' });
	const alert = (over: Partial<St> = {}) => check('alert', { status: 'Healthy', healthySince: 3, evaluated: 5, ...over }, { time: '5m' });
	it('the check that finishes last sets the pace', () => {
		const s = releaseBake(r, [pods(), alert()], now(5))!;
		expect(s.source).toBe('checks');
		expect(s.phase).toBe('baking');
		expect(s.totalMs).toBe(10 * MIN);
		expect(s.leftMs).toBe(7 * MIN);
		expect(s.elapsedMs).toBe(3 * MIN);
	});
	it('baked only when every check is Baked', () => {
		expect(releaseBake(r, [pods({ evaluated: 13 }), alert({ evaluated: 13 })], now(13))!.phase).toBe('baked');
		expect(releaseBake(r, [pods({ evaluated: 13 }), alert({ status: 'Pending', healthySince: undefined, evaluated: 13 })], now(13))!.phase).toBe('waiting'); // one check has not started, so the release is not baked and nothing is counting
	});
	it('a Pending lead check keeps counting', () => {
		const s = releaseBake(r, [pods({ status: 'Pending', change: 4, evaluated: 6 })], now(6))!;
		expect(s.elapsedMs).toBe(4 * MIN);
	});
	it('any failed check fails the release', () => {
		expect(releaseBake(r, [pods({ error: 4 }), alert()], now(5))!.phase).toBe('failed');
	});
	it('a failed bake stops where the controller stopped it (the entry start and end)', () => {
		const failed = rollout({}, { bakeStartTime: at(2), bakeEndTime: at(6) });
		const s = releaseBake(failed, [pods({ error: 5, status: 'Unhealthy', healthySince: undefined })], now(30))!;
		expect(s.phase).toBe('failed');
		expect(s.elapsedMs).toBe(4 * MIN);
		expect(s.leftMs).toBe(6 * MIN);
	});
	it('nothing started: waiting', () => {
		expect(releaseBake(r, [check('pods', { status: 'Pending', evaluated: 3 }, { time: '10m' })], now(4))!.phase).toBe('waiting');
	});
	it('LEGACY: no checks to read falls back to spec.bakeTime and the entry fields', () => {
		const legacy = rollout({ spec: { bakeTime: '10m' } }, { bakeStartTime: at(2) });
		const s = releaseBake(legacy, [], now(5))!;
		expect(s).toMatchObject({ source: 'legacy', phase: 'baking', totalMs: 10 * MIN, elapsedMs: 3 * MIN, leftMs: 7 * MIN });
		expect(releaseBake(legacy, undefined, now(5))!.source).toBe('legacy');
		expect(releaseBake(rollout(), [], now(5))).toBeNull();
	});
	it('LEGACY: the hold fields an older controller left on an entry are ignored', () => {
		const held = rollout({ spec: { bakeTime: '10m' } }, { bakeStartTime: at(2), bakeHoldStartTime: at(4) });
		const s = releaseBake(held, null, now(6))!;
		expect(s.elapsedMs).toBe(4 * MIN);
	});
});

describe('stageBake: a Kruise stage, the step gate rule', () => {
	const rhc = { apiVersion: 'kuberik.com/v1alpha1', kind: 'ResourceHealthCheck', name: 'pods' };
	const pod = (st: Partial<St> = {}, bake: Record<string, string> = { time: '5m' }) => check('pods', { status: 'Healthy', healthySince: 2, evaluated: 6, ...st }, bake, { sourceRef: rhc });
	const seen = at(3);
	it('counts from the step the gate saw: Healthy since before it counts from it', () => {
		const s = stageBake([pod()], seen, null, now(6))!;
		expect(s).toMatchObject({ source: 'checks', phase: 'baking', totalMs: 5 * MIN, elapsedMs: 3 * MIN, ready: false });
	});
	it('a check whose entry equals the try the gate read counts although its reading is not newer than the step start; one with another entry does not', () => {
		const withEntry = (attempt: number) => {
			const hc = pod({ status: 'Healthy', healthySince: 4, evaluated: 1 }, { time: '1m' });
			(hc.status as { observedRollouts?: unknown }).observedRollouts = [{ namespace: 'prod', name: 'api', deploymentId: 41, attempt }];
			return hc;
		};
		const reader = { namespace: 'prod', name: 'api', deploymentId: 41, attempt: 2 };
		expect(stageBake([withEntry(1)], seen, null, now(9), null, reader)?.ready ?? false).toBe(false);
		expect(stageBake([withEntry(2)], seen, null, now(9), null, reader)).toMatchObject({ phase: 'baked', ready: true });
		expect(stageBake([withEntry(2)], seen, null, now(9))?.ready ?? false).toBe(false);
	});
	it('ready when every gating check is Baked', () => {
		const s = stageBake([pod({ evaluated: 9 })], seen, null, now(9))!;
		expect(s).toMatchObject({ phase: 'baked', ready: true });
	});
	it('the latched scale shortens a patch stage', () => {
		expect(stageBake([pod({ evaluated: 6 })], seen, 20, now(6))!.totalMs).toBe(MIN);
		expect(stageBake([pod({ evaluated: 6 })], seen, 20, now(6))!.phase).toBe('baked');
	});
	it('a Deployment-level check, Pending while Kruise holds the Deployment, does not gate the step', () => {
		const dep = check('deployment', { status: 'Pending', evaluated: 6 }, { time: '5m' }, { sourceRef: { ...rhc, name: 'deployment' } });
		const s = stageBake([pod(), dep], seen, null, now(6))!;
		expect(s.checks.map((c) => c.name)).toEqual(['pods']);
		expect(s.phase).toBe('baking');
	});
	it('a check with no ResourceHealthCheck producer does not gate (an alert)', () => {
		const alert = check('alert', { status: 'Healthy', healthySince: 2, evaluated: 6 }, { time: '5m' }, { sourceRef: { ...rhc, kind: 'PrometheusAlertCheck' } });
		expect(stageBake([alert], seen, null, now(6))).toBeNull();
		expect(stageBake([check('hand', { status: 'Healthy', healthySince: 2, evaluated: 6 }, { time: '5m' })], seen, null, now(6))).toBeNull();
	});
	describe('with the generator labels', () => {
		const labelled = (name: string, kind: string, batch: string | null, st: Partial<St> = {}) => {
			const hc = check(name, { status: 'Healthy', healthySince: 2, evaluated: 6, ...st }, { time: '5m' }, { sourceRef: { ...rhc, name } });
			hc.metadata = { ...hc.metadata, labels: { 'resource.healthcheck.kuberik.com/target-kind': kind, ...(batch ? { 'resource.healthcheck.kuberik.com/batch-id': batch } : {}) } };
			return hc;
		};
		it('the kind label picks the pod checks, whatever their state', () => {
			// the Deployment-level check is Healthy-looking and would fail the stage by a crash the gate ignores
			const dep = labelled('dep', 'Deployment', null, { status: 'Unhealthy', healthySince: undefined, error: 5, evaluated: 7 });
			const s = stageBake([labelled('pods', 'Pod', '1'), dep], seen, null, now(7), 1)!;
			expect(s.checks.map((c) => c.name)).toEqual(['pods']);
			expect(s.phase).toBe('baking');
		});
		it('a pod check that has not reported yet holds the stage ready', () => {
			const s = stageBake([labelled('a', 'Pod', '1'), labelled('b', 'Pod', '1', { status: 'Pending', healthySince: undefined, evaluated: undefined })], seen, null, now(9), 1)!;
			expect(s.ready).toBe(false);
		});
		it('an empty check of the current step is not Baked: the step waits for it', () => {
			const empty = labelled('b1', 'Pod', '1', { status: 'Pending', healthySince: undefined, evaluated: 7 });
			empty.status = { ...empty.status!, observed: { hash: 'x', count: 0, since: at(1) } };
			const s = stageBake([empty], seen, null, now(7), 1)!;
			expect(s.ready).toBe(false);
			expect(s.checks[0]).toMatchObject({ phase: 'Waiting', notApplicable: true });
		});
		it('the batch label scopes a pod check to its step, alone', () => {
			const checks = [labelled('b1', 'Pod', '1', { evaluated: 9 }), labelled('b2', 'Pod', '2', { status: 'Pending', healthySince: undefined, evaluated: 9 }), labelled('all', 'Pod', null, { status: 'Pending', healthySince: undefined, evaluated: 9 })];
			expect(stageBake(checks, seen, null, now(9), 1)!.checks.map((c) => c.name)).toEqual(['b1']);
			expect(stageBake(checks, seen, null, now(9), 1)!.ready).toBe(true);
			expect(stageBake(checks, seen, null, now(9), 3)).toBeNull(); // no batch-less fallback: a check that names no batch gates no step
		});
	});
	it('the cutoff of step N is the earlier of the gate\'s step-continued record of step N-1 and its first sight of N', () => {
		const started = parseStepStart(`rev/0.2/2@${at(5)}`)!;
		const continued = parseStepStart(`rev/0.2/1@${at(3)}`)!;
		expect(stageCutoff(at(5), continued, started)).toBe(at(3));
		expect(stageCutoff(at(5), parseStepStart(`rev/0.2/1@${at(7)}`), started)).toBe(at(5));
		expect(stageCutoff(at(5), parseStepStart(`rev/0.1/1@${at(3)}`), started)).toBe(at(5)); // another attempt's
		expect(stageCutoff(at(5), null, started)).toBe(at(5));
		expect(stageCutoff('nope', continued, started)).toBeNull();
	});
	it('a Pending check mid-stage does not stop the stage clock; a crash fails the stage', () => {
		const held = stageBake([pod({ status: 'Pending', healthySince: 4, change: 5, evaluated: 7 })], seen, null, now(7))!;
		expect(held).toMatchObject({ ready: false });
		const crashed = stageBake([pod({ status: 'Unhealthy', healthySince: undefined, error: 5, evaluated: 7 })], seen, null, now(7))!;
		expect(crashed.phase).toBe('failed');
	});
	it('an error from before the step was seen does not fail it; a reading from before does not count', () => {
		expect(stageBake([pod({ error: 2.5 })], seen, null, now(6))!.phase).toBe('baking');
		// stale reading: evaluated before the step was seen -> not baking yet, so not gating, no figure
		expect(stageBake([pod({ evaluated: 2.8 })], seen, null, now(6))).toBeNull();
	});
	it('the gate has no legacy fallback: a gating check with no spec.bake is Baked at its first fresh reading', () => {
		const s = stageBake([check('pods', { status: 'Healthy', healthySince: 2, evaluated: 6 }, undefined, { sourceRef: rhc })], seen, null, now(6))!;
		expect(s).toMatchObject({ phase: 'baked', ready: true, totalMs: 0 });
	});
	it('null with no step-start, no checks, or a traffic-only step', () => {
		expect(stageBake([pod()], null, null, now(6))).toBeNull();
		expect(stageBake([pod()], 'nonsense', null, now(6))).toBeNull();
		expect(stageBake([], seen, null, now(6))).toBeNull();
		expect(stageBake(null, seen, null, now(6))).toBeNull();
	});
});

describe('the gate annotations', () => {
	it('parseStepStart', () => {
		expect(parseStepStart('a/b/c/3.1/2@2026-12-22T12:00:00Z')).toMatchObject({ revision: 'a/b/c', attempt: '3.1', step: 2 });
		for (const bad of [null, '', 'x', 'ca/1/2', 'ca/x/2@2026-12-22T12:00:00Z', 'ca/1.x/2@2026-12-22T12:00:00Z', 'ca/1/2@2026-12-22T12:00:00Z', 'ca/1.1/2@nonsense', '1/2@2026-12-22T12:00:00Z']) expect(parseStepStart(bad)).toBeNull();
	});
	it('parseLatchedPercent: the scale the gate latched for this canary revision', () => {
		expect(parseLatchedPercent('ca-22@25', 'ca-22')).toBe(25);
		expect(parseLatchedPercent('ca-22@0', 'ca-22')).toBeNull();
		expect(parseLatchedPercent('ca-21@25', 'ca-22')).toBeNull();
		expect(parseLatchedPercent('ca-22@25')).toBe(25);
		expect(parseLatchedPercent('ca-22@100', 'ca-22')).toBeNull();
		for (const bad of [null, '', 'ca-22', 'ca-22@x']) expect(parseLatchedPercent(bad, 'ca-22')).toBeNull();
	});
});

describe('failures and deadlines', () => {
	const r = rollout();
	it('failure words', () => {
		expect(failureWord('TimedOut')).toBe('did not finish its bake in time');
		expect(failureWord('Unhealthy')).toBe('unhealthy');
		expect(failureWord('SomethingNew')).toBe('something new');
		expect(failureWord(null)).toBe('failed');
	});
	it('bakeFailures names each failed check with why and the provider message', () => {
		const bad = check('pods', { status: 'Unhealthy', error: 4, evaluated: 5, message: 'restarted 6 times' }, { time: '10m' });
		const ok = check('alert', { status: 'Healthy', healthySince: 2, evaluated: 5 }, { time: '5m' });
		expect(bakeFailures(r, [bad, ok], now(5))).toEqual([{ check: 'pods', reason: 'unhealthy', message: 'restarted 6 times' }]);
		expect(bakeFailures(r, [ok], now(5))).toEqual([]);
		expect(bakeFailures(r, undefined, now(5))).toEqual([]);
	});
	it('deployLeftMs: the soonest timeout over the checks still waiting for their first Healthy', () => {
		const waiting = (name: string, timeout: string) => check(name, { status: 'Pending', evaluated: 2 }, { time: '5m', timeout });
		expect(deployLeftMs(r, [waiting('a', '15m'), waiting('b', '10m')], now(4))).toBe(7 * MIN); // the earliest deadline: cutoff 1 + timeout 10m - now 4
		// a Healthy check has started: it no longer counts down
		const started = check('c', { status: 'Healthy', healthySince: 2, evaluated: 4 }, { time: '5m', timeout: '1m' });
		expect(deployLeftMs(r, [started], now(4))).toBeNull();
		// no limits: nothing to count down
		expect(deployLeftMs(r, [check('d', { status: 'Pending', evaluated: 2 }, { time: '5m' })], now(4))).toBeNull();
	});
	it('deployLeftMs: a check with no spec.bake counts down the Rollout deployTimeout', () => {
		const legacy = rollout({ spec: { deployTimeout: '10m' } });
		expect(deployLeftMs(legacy, [check('a', { status: 'Pending', evaluated: 2 })], now(4))).toBe(7 * MIN);
	});
	it('hasChecks', () => {
		expect(hasChecks([])).toBe(false);
		expect(hasChecks(null)).toBe(false);
		expect(hasChecks([check('a', { status: 'Healthy' })])).toBe(true);
	});
	it('checkBakes skips nothing when there is a cutoff, and everything when there is not', () => {
		expect(checkBakes(r, [check('a', { status: 'Healthy' }), check('b', { status: 'Healthy' })], now(2))).toHaveLength(2);
		expect(checkBakes({ status: {} }, [check('a', { status: 'Healthy' })], now(2))).toEqual([]);
	});
});

describe('the step checks of a Kruise Rollout: generated checks and the pod checks the Rollout selects', () => {
	const lab = (name: string, labels: Record<string, string>, st: Partial<St> = {}) => {
		const hc = check(name, { status: 'Healthy', healthySince: 2, evaluated: 6, ...st }, { time: '5m' });
		hc.metadata = { ...hc.metadata, labels };
		return hc;
	};
	const pod = (batch: string) => ({ 'resource.healthcheck.kuberik.com/target-kind': 'Pod', 'resource.healthcheck.kuberik.com/batch-id': batch });
	it('matches matchLabels and matchExpressions like Kubernetes', () => {
		expect(selectorMatches({ a: '1' }, { matchExpressions: [{ key: 'a', operator: 'In', values: ['1', '2'] }] })).toBe(true);
		expect(selectorMatches({ a: '3' }, { matchExpressions: [{ key: 'a', operator: 'In', values: ['1'] }] })).toBe(false);
		expect(selectorMatches({}, { matchExpressions: [{ key: 'a', operator: 'DoesNotExist' }] })).toBe(true);
	});
	it('the checks generated for a RolloutStepCheck are those of their Kruise Rollout only', () => {
		const gen = (name: string, step: string, rollout = 'api') => lab(name, { [STEP_CHECK_ROLLOUT_LABEL]: rollout, ...pod(step) });
		const g1 = gen('api-step-1', '1');
		const other = gen('web-step-1', '1', 'web');
		expect(generatedStepChecks([g1, other], 'api').map((h) => h.metadata!.name)).toEqual(['api-step-1']);
		expect(generatedStepChecks([g1], 'web')).toEqual([]);
		expect(generatedStepChecks([g1], undefined)).toEqual([]);
		const s = stageBake(generatedStepChecks([g1], 'api'), at(3), null, now(9), 1)!;
		expect(s.checks.map((c) => c.name)).toEqual(['api-step-1']);
		expect(JSON.parse(stepCheckRolloutSelector('api'))).toEqual({ matchLabels: { [STEP_CHECK_ROLLOUT_LABEL]: 'api' } });
	});
	it('mergeChecks is the union by namespace/name, the first list winning', () => {
		const a = lab('x', pod('1'));
		const b = lab('x', pod('2'));
		const c = lab('y', pod('1'));
		expect(mergeChecks([a], [b, c]).map((h) => `${h.metadata!.name}:${h.metadata!.labels!['resource.healthcheck.kuberik.com/batch-id']}`)).toEqual(['x:1', 'y:1']);
	});
	it('a step is gated by the checks naming its batch only: the generated and the selected ones, nothing else', () => {
		const generated = lab('gen-step-1', { [STEP_CHECK_ROLLOUT_LABEL]: 'api', ...pod('1') });
		const hand = lab('hand-step-1', pod('1'));
		const step2 = lab('api-step-2', pod('2'), { status: 'Pending', healthySince: undefined });
		const plain = lab('api-canary', { 'resource.healthcheck.kuberik.com/target-kind': 'Pod' }, { status: 'Pending', healthySince: undefined });
		const picked = mergeChecks([hand, step2, plain], generatedStepChecks([generated], 'api'));
		const s = stageBake(picked, at(3), null, now(9), 1)!;
		expect(s.checks.map((c) => c.name).sort()).toEqual(['gen-step-1', 'hand-step-1']);
		expect(s).toMatchObject({ phase: 'baked', ready: true });
		const s2 = stageBake(picked, at(3), null, now(9), 2)!;
		expect(s2.checks.map((c) => c.name)).toEqual(['api-step-2']);
		expect(s2.ready).toBe(false);
		expect(stageBake(picked, at(3), null, now(9), 3)).toBeNull();
	});
});

describe('a check that observes nothing', () => {
	const empty = (over: Partial<NonNullable<HealthCheck['status']>> = {}) => {
		const hc = check('pods', { status: 'Pending', evaluated: 6 }, { time: '5m' });
		hc.status = { ...hc.status!, observed: { hash: 'x', count: 0, since: at(1) }, ...over };
		return hc;
	};
	const r = rollout();
	it('is NothingToCheck on its own row and not a failure', () => {
		const b = checkBake(r, empty(), now(6))!;
		expect(b).toMatchObject({ notApplicable: true, phase: 'Waiting', failure: null });
		expect(b.result.reason).toBe('NothingSelected');
	});
	it('the release skips it: it counts as satisfied', () => {
		const s = releaseBake(r, [empty()], now(6))!;
		expect(s.phase).toBe('baked');
		const withReal = releaseBake(r, [empty(), check('real', { status: 'Healthy', healthySince: 2, evaluated: 6 }, { time: '10m' })], now(6))!;
		expect(withReal.phase).toBe('baking');
	});
	it('a Healthy or Unhealthy reading is never empty', () => {
		expect(checkBake(r, empty({ status: 'Healthy', healthySince: at(2) }), now(6))!.notApplicable).toBe(false);
		expect(checkBake(r, empty({ status: 'Unhealthy', lastErrorTime: at(5) }), now(6))!.phase).toBe('Failed');
	});
});
