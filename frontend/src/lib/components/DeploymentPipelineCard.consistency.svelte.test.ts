import { describe, test, expect } from 'vitest';
import { render } from '@testing-library/svelte';
import DeploymentPipelineCard from './DeploymentPipelineCard.svelte';

/* THE STEP LIST READS AS ONE SEQUENCE (Luka 2026-12-07). Across every state a canary can be in, including the states the mock modes
   (running test, checking bake, mid-canary) draw: every step before the active one is done, exactly one step is active, every step after
   it is pending. "Active" is running / paused (checking) / failed. Two shapes have no active step and are the only ones: a finished
   pipeline (all done) and a deploy whose canary has not started a step yet (Started done, the rest pending). */
const steps = [{ traffic: '10%', pause: {} }, { traffic: '50%', pause: {} }, { traffic: '100%' }];
const kr = { metadata: { name: 'kr', namespace: 'ns' }, spec: { strategy: { canary: { steps } } }, status: {} } as any;
const test1 = (phase: string) => ({ metadata: { name: 'smoke-test' }, spec: { rolloutName: 'kr', stepIndex: 1 }, status: { phase } }) as any;

type Case = { idx: number; state: string | undefined; completed: boolean; bake: string; test: string | null };
function stateList(c: Case): string[] {
	const e = { bakeStatus: c.bake, timestamp: new Date().toISOString(), version: { tag: 't' }, bakeStartTime: new Date(Date.now() - 60_000).toISOString() };
	const { container } = render(DeploymentPipelineCard, {
		props: {
			rollout: { metadata: { name: 'r', namespace: 'ns' }, spec: { bakeTime: '5m' }, status: { history: [e] } } as any,
			latestEntry: e,
			pipelineValidRollouts: [{ rolloutResource: { name: 'kr', namespace: 'ns' }, kruiseRollout: kr, rolloutData: { currentStepIndex: c.idx, currentStepState: c.state }, canarySteps: steps, isCompleted: c.completed }],
			pipelineValidTests: c.test ? [test1(c.test)] : [], healthChecks: [], canUpdate: false, namespace: 'ns', name: 'r', onContinue: () => {}
		} as any
	});
	return Array.from(container.querySelectorAll('.dpc-desktop [data-step]')).map((b) => (b as HTMLElement).dataset.stepState!);
}

const ACTIVE = new Set(['running', 'paused', 'held', 'failed']);
function check(states: string[]): string | null {
	const firstNotDone = states.findIndex((s) => s !== 'done');
	if (firstNotDone === -1) return null; // finished
	const rest = states.slice(firstNotDone);
	const active = rest.filter((s) => ACTIVE.has(s));
	if (rest.some((s, i) => i > 0 && s === 'done')) return 'a done step after an unfinished one';
	if (active.length > 1) return 'more than one active step';
	if (active.length === 1 && !ACTIVE.has(rest[0])) return 'a pending step before the active one';
	return null;
}

describe('the pipeline step list is one consistent sequence', () => {
	const cases: Case[] = [];
	for (const test of [null, 'Running', 'WaitingForStep', 'Succeeded', 'Failed'])
		for (const [idx, state] of [[1, 'StepUpgrade'], [1, 'StepPaused'], [1, 'StepReady'], [2, 'StepUpgrade'], [2, 'StepPaused'], [2, 'StepReady'], [3, 'StepUpgrade'], [3, 'StepPaused']] as const)
			for (const bake of ['Deploying'])
				cases.push({ idx, state, completed: false, bake, test });
	for (const test of [null, 'Succeeded']) for (const bake of ['Deploying', 'InProgress', 'Succeeded', 'Failed']) cases.push({ idx: 3, state: 'Completed', completed: true, bake, test });
	for (const c of cases) {
		test(`step ${c.idx} ${c.state}${c.completed ? ' (complete)' : ''}, test ${c.test ?? 'none'}, bake ${c.bake}`, () => {
			const s = stateList(c);
			expect(check(s), s.join(' > ')).toBeNull();
		});
	}

	test('the mock modes: running test = Stage 1 done, Test the one active; checking bake = every stage done, Check the one active', () => {
		const run = stateList({ idx: 1, state: 'StepPaused', completed: false, bake: 'Deploying', test: 'Running' });
		expect(run).toEqual(['done', 'done', 'running', 'pending', 'pending', 'pending']);
		const bake = stateList({ idx: 3, state: 'Completed', completed: true, bake: 'InProgress', test: 'Succeeded' });
		expect(bake).toEqual(['done', 'done', 'done', 'done', 'done', 'paused']);
		const canary = stateList({ idx: 2, state: 'StepUpgrade', completed: false, bake: 'Deploying', test: 'Succeeded' });
		expect(canary).toEqual(['done', 'done', 'done', 'running', 'pending', 'pending']);
	});
	test('a deploy whose canary has not started a step: Started done, the rest pending (the one no-active shape)', () => {
		const s = stateList({ idx: 0, state: undefined, completed: false, bake: 'Deploying', test: null });
		expect(s[0]).toBe('done');
		expect(s.slice(1).every((x) => x === 'pending')).toBe(true);
	});
});
