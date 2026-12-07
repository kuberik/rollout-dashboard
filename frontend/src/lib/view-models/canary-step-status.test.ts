import { describe, expect, it } from 'vitest';
import { stepRows, hasTestRow, type StepFacts, type StepRowStatus } from './canary-step-status';

const base: StepFacts = {
	isPastStep: false, isCurrentStep: false, isStepPaused: false, isStepReady: false, rolloutFailed: false, stageTestsFailed: false,
	bakeFailed: false, bakingNow: false, waitingForBake: false, stageAllDone: false, hasTests: false, isLastStep: false,
	allTestsSucceeded: true, testPhases: []
};
const f = (o: Partial<StepFacts>): StepFacts => ({ ...base, ...o });

describe('stepRows: a step with tests', () => {
	const t = { hasTests: true, isCurrentStep: true, allTestsSucceeded: false, testPhases: ['Running'] };
	it('shifting traffic: Stage running, Test pending', () => {
		const r = stepRows(f({ ...t, isStepPaused: false }));
		expect([r.stage.status, r.test!.status]).toEqual(['running', 'pending']);
	});
	it('StepPaused (traffic at its weight) with the test running: Stage DONE, Test running', () => {
		const r = stepRows(f({ ...t, isStepPaused: true }));
		expect(r.stage).toEqual({ status: 'done', label: 'Done' });
		expect(r.test).toEqual({ status: 'running', label: 'Running' });
	});
	it('a test that has not started yet is still the running row ("Pending")', () => {
		const r = stepRows(f({ ...t, isStepPaused: true, testPhases: ['WaitingForStep'] }));
		expect(r.test).toEqual({ status: 'running', label: 'Pending' });
	});
	it('tests passed and the step bake counting: Test is the checking row', () => {
		const r = stepRows(f({ ...t, isStepPaused: true, allTestsSucceeded: true, bakingNow: true, testPhases: ['Succeeded'] }));
		expect([r.stage.status, r.test]).toEqual(['done', { status: 'paused', label: 'Checking' }]);
	});
	it('StepReady after the tests: Test is waiting', () => {
		const r = stepRows(f({ ...t, isStepReady: true, allTestsSucceeded: true, waitingForBake: true }));
		expect(r.test).toEqual({ status: 'paused', label: 'Waiting' });
	});
	it('a failed test fails the Test row, not the traffic', () => {
		const r = stepRows(f({ ...t, isStepPaused: true, stageTestsFailed: true, testPhases: ['Failed'] }));
		expect([r.stage.status, r.test!.status]).toEqual(['done', 'failed']);
	});
	it('a past step is done on both rows; a future step is pending on both', () => {
		expect(stepRows(f({ hasTests: true, isPastStep: true }))).toMatchObject({ stage: { status: 'done' }, test: { status: 'done' } });
		expect(stepRows(f({ hasTests: true }))).toMatchObject({ stage: { status: 'pending' }, test: { status: 'pending' } });
	});
	it('the last step draws no Test row (its tests do not run)', () => {
		expect(hasTestRow({ hasTests: true, isLastStep: true })).toBe(false);
		expect(stepRows(f({ hasTests: true, isLastStep: true, isCurrentStep: true })).test).toBeNull();
	});
});

describe('stepRows: a step without tests keeps its bake and wait on the Stage row', () => {
	it.each([
		[{ isCurrentStep: true }, 'running'],
		[{ isCurrentStep: true, isStepPaused: true, bakingNow: true }, 'paused'],
		[{ isCurrentStep: true, isStepReady: true, waitingForBake: true }, 'paused'],
		[{ isPastStep: true }, 'done'],
		[{}, 'pending'],
		[{ isCurrentStep: true, rolloutFailed: true }, 'failed']
	] as [Partial<StepFacts>, StepRowStatus][])('%j -> %s', (o, want) => {
		expect(stepRows(f(o)).stage.status).toBe(want);
	});
});

import { testsDetail, orderTests } from './canary-step-status';
const T = (name: string, phase: string) => ({ name, status: { phase } });
describe('testsDetail: the quiet suffix of the Test step', () => {
	it('one test keeps its name', () => expect(testsDetail([T('smoke-test', 'Running')], ['smoke-test'])).toBe('smoke-test'));
	it('several say how many passed, in words', () => {
		const ts = [T('a', 'Succeeded'), T('b', 'Running'), T('c', 'Running'), T('d', 'Pending')];
		expect(testsDetail(ts, ['a', 'b', 'c', 'd'])).toBe('1 of 4 passed');
	});
	it('a failure wins over the passed count', () => {
		const ts = [T('a', 'Succeeded'), T('b', 'Failed'), T('c', 'Running'), T('d', 'Failed')];
		expect(testsDetail(ts, ['a', 'b', 'c', 'd'])).toBe('2 failed');
	});
	it('never a bare fraction', () => expect(testsDetail([T('a', 'Succeeded'), T('b', 'Succeeded')], ['a', 'b'])).not.toMatch(/^\d+\/\d+$/));
});
describe('orderTests: failed, running, pending, passed; the API order inside a group', () => {
	it('sorts by group and keeps the order within one', () => {
		const ts = [T('s1', 'Succeeded'), T('p1', 'Pending'), T('r1', 'Running'), T('f1', 'Failed'), T('s2', 'Succeeded'), T('r2', 'Running'), T('w', 'WaitingForStep'), T('f2', 'Failed')];
		expect(orderTests(ts).map((t) => t.name)).toEqual(['f1', 'f2', 'r1', 'r2', 'p1', 'w', 's1', 's2']);
	});
	it('does not mutate its input', () => {
		const ts = [T('a', 'Succeeded'), T('b', 'Failed')];
		orderTests(ts);
		expect(ts[0].name).toBe('a');
	});
});
