import { describe, expect, test } from 'vitest';
import { stepPausedOf, stepWaitsOnTest } from './pipeline';

const rollout = { status: { history: [{ bakeStatus: 'Deploying', timestamp: '2026-12-08T09:00:00Z' }] } } as never;
const kr = (step: number) =>
	({ metadata: { name: 'web', namespace: 'apps' }, status: { canaryStatus: { currentStepIndex: step, currentStepState: 'StepPaused', lastUpdateTime: '2026-12-08T09:05:00Z' } } }) as never;
const test_ = (stepIndex: number, phase?: string, rolloutName = 'web') => ({ metadata: { namespace: 'apps' }, spec: { rolloutName, stepIndex }, status: phase ? { phase } : undefined });

describe('stepPausedOf: a step that waits on its RolloutTest is not a pause', () => {
	test('no tests: a paused step reads Paused', () => {
		expect(stepPausedOf(rollout, [kr(1)])).toBe(true);
	});
	test('the step its test is running on reads as testing, not Paused', () => {
		expect(stepWaitsOnTest(kr(1), [test_(1, 'Running')])).toBe(true);
		expect(stepPausedOf(rollout, [kr(1)], [test_(1, 'Running')])).toBe(false);
		expect(stepPausedOf(rollout, [kr(1)], [test_(1)])).toBe(false);
		expect(stepPausedOf(rollout, [kr(1)], [test_(1, 'Pending')])).toBe(false);
	});
	test('a test on another step, of another rollout, or already finished leaves a real pause', () => {
		expect(stepPausedOf(rollout, [kr(3)], [test_(1, 'Running'), test_(2, 'Running')])).toBe(true);
		expect(stepPausedOf(rollout, [kr(1)], [test_(1, 'Running', 'other')])).toBe(true);
		expect(stepPausedOf(rollout, [kr(1)], [test_(1, 'Succeeded')])).toBe(true);
	});
});
