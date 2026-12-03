import { describe, test, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render } from '@testing-library/svelte';
import DeploymentPipelineCard from './DeploymentPipelineCard.svelte';

/* QA round 2, A2: a deploy that is still going out and whose canary has not started selects the NEXT step, never "Final check". */
const steps = [{}, {}, {}];
const kr = { metadata: { name: 'kr', namespace: 'ns' }, spec: { strategy: { canary: { steps } } }, status: {} } as any;
const props = (bakeStatus: string, currentStepIndex: number) => ({
	rollout: { metadata: { name: 'r', namespace: 'ns' }, spec: {}, status: { history: [{ bakeStatus }] } } as any,
	latestEntry: { bakeStatus, timestamp: new Date().toISOString(), version: { tag: 't' } },
	pipelineValidRollouts: [{ rolloutResource: {}, kruiseRollout: kr, rolloutData: { currentStepIndex }, canarySteps: steps, isCompleted: false }],
	pipelineValidTests: [], healthChecks: [], canUpdate: false, namespace: 'ns', name: 'r', onContinue: () => {}
});
describe('DeploymentPipelineCard auto selection', () => {
	test('Deploying with no step started selects Stage 1, not Final check', () => {
		const { container } = render(DeploymentPipelineCard, { props: props('Deploying', 0) as any });
		expect(container.textContent).not.toContain('Final check');
	});
});

/* exp/overview-film: the Check pane is the film's one timer row. The checks are the rail card's (one fact, once), so the pane never
   restates them, and in particular never says "Healthy" for a list it could not read (batch4). A terminal bake wins the timer. */
describe('DeploymentPipelineCard Check pane', () => {
	const base = (extra: object) => ({
		rollout: { metadata: { name: 'r', namespace: 'ns' }, spec: { healthCheckSelector: { matchLabels: { a: 'b' } } }, status: { history: [{ bakeStatus: 'Succeeded' }] } } as any,
		latestEntry: { bakeStatus: 'Succeeded', timestamp: new Date().toISOString(), version: { tag: 't' } },
		pipelineValidRollouts: [], pipelineValidTests: [], healthChecks: [], canUpdate: false, namespace: 'ns', name: 'r', onContinue: () => {},
		...extra
	});
	const failedBake = (names: string[], spec: object = {}) => {
		const e = { bakeStatus: 'Failed', timestamp: new Date().toISOString(), version: { tag: 't' }, failedHealthChecks: names.map((name) => ({ name })) };
		return { healthChecksUnavailable: true, latestEntry: e, rollout: { metadata: { name: 'r', namespace: 'ns' }, spec: { healthCheckSelector: { matchLabels: { a: 'b' } }, ...spec }, status: { history: [e] } } };
	};
	const timer = (c: HTMLElement) => c.querySelector('[data-pane="bake"] [data-testid="check-timer"]') as HTMLElement | null;
	test('the pane draws no Health checks row: an unreadable list is never "Healthy" here', () => {
		const { container } = render(DeploymentPipelineCard, { props: base({ healthChecksUnavailable: true }) as any });
		expect(container.textContent).not.toContain('Healthy');
		expect(container.textContent).not.toContain('Health checks');
	});
	test('a finished check: the timer is done and says so', () => {
		const { container } = render(DeploymentPipelineCard, { props: base({}) as any });
		expect(timer(container)?.dataset.timerState).toBe('done');
		expect(timer(container)?.textContent).toContain('Done');
	});
	test('a failed bake, no bake time: the timer reads Failed in danger ink, never Pending', () => {
		const { container } = render(DeploymentPipelineCard, { props: base(failedBake([])) as any });
		expect(timer(container)?.dataset.timerState).toBe('failed');
		const word = Array.from(timer(container)!.querySelectorAll('span')).find((e) => e.textContent === 'Failed');
		expect(word?.className).toMatch(/(?:^|\s)text-fg(?:\s|$)/);
		expect(timer(container)?.textContent).not.toContain('Pending');
	});
	test('a failed bake whose hold fields are still set: the timer is failed, never held or pending', () => {
		const e = { bakeStatus: 'Failed', timestamp: new Date().toISOString(), version: { tag: 't' }, bakeStartTime: new Date(Date.now() - 600_000).toISOString(), bakeHoldStartTime: new Date(Date.now() - 300_000).toISOString(), failedHealthChecks: [{ name: 'error-rate' }] };
		const { container } = render(DeploymentPipelineCard, {
			props: base({ latestEntry: e, rollout: { metadata: { name: 'r', namespace: 'ns' }, spec: { bakeTime: '15m' }, status: { history: [e] } } }) as any
		});
		expect(timer(container)?.dataset.timerState).toBe('failed');
		expect(timer(container)?.textContent).toContain('/ 15m');
	});
	test('a check in its window: the film timer, elapsed over total', () => {
		const e = { bakeStatus: 'InProgress', timestamp: new Date().toISOString(), version: { tag: 't' }, bakeStartTime: new Date(Date.now() - 120_000).toISOString() };
		const { container } = render(DeploymentPipelineCard, {
			props: base({ latestEntry: e, rollout: { metadata: { name: 'r', namespace: 'ns' }, spec: { bakeTime: '5m' }, status: { history: [e] } } }) as any
		});
		expect(timer(container)?.dataset.timerState).toBe('checking');
		expect(timer(container)?.textContent?.replace(/\s+/g, ' ')).toMatch(/Check timer (1m 5\ds|2m \ds) \/ 5m/);
	});
});

/* exp/overview-film: the film's step list. Started, each stage with its traffic, the stage's test as its own step, Check. */
describe('DeploymentPipelineCard step list', () => {
	const steps3 = [{ traffic: '10%', pause: {} }, { traffic: '50%', pause: {} }, { traffic: '100%' }];
	const kr3 = { metadata: { name: 'kr', namespace: 'ns' }, spec: { strategy: { canary: { steps: steps3 } } }, status: {} } as any;
	const test1 = { metadata: { name: 'smoke-test' }, spec: { rolloutName: 'kr', stepIndex: 1 }, status: { phase: 'Succeeded' } } as any;
	const at = (currentStepIndex: number, currentStepState: string, bakeStatus = 'Deploying', isCompleted = false) => ({
		rollout: { metadata: { name: 'r', namespace: 'ns' }, spec: { bakeTime: '5m' }, status: { history: [{ bakeStatus }] } } as any,
		latestEntry: { bakeStatus, timestamp: new Date().toISOString(), version: { tag: '4.46.0' } },
		pipelineValidRollouts: [{ rolloutResource: { name: 'kr', namespace: 'ns' }, kruiseRollout: kr3, rolloutData: { currentStepIndex, currentStepState }, canarySteps: steps3, isCompleted }],
		pipelineValidTests: [test1], healthChecks: [], canUpdate: false, namespace: 'ns', name: 'r', onContinue: () => {}
	});
	const rows = (c: HTMLElement) =>
		Array.from(c.querySelectorAll('.dpc-desktop [data-step]')).map((b) => ({
			label: b.querySelector('[data-step-label]')?.textContent?.replace(/\s+/g, ' ').trim(),
			state: (b as HTMLElement).dataset.stepState,
			mark: (b.querySelector('[data-pipe-mark]') as HTMLElement | null)?.dataset.pipeMark
		}));
	test('a canary on stage 2 draws every step with its state, the test as its own step', () => {
		const { container } = render(DeploymentPipelineCard, { props: at(2, 'StepUpgrade') as any });
		expect(rows(container)).toEqual([
			{ label: 'Started', state: 'done', mark: 'done' },
			{ label: 'Stage 1 · 10%', state: 'done', mark: 'done' },
			{ label: 'Test · smoke-test', state: 'done', mark: 'done' },
			{ label: 'Stage 2 · 50%', state: 'running', mark: 'deploying' },
			{ label: 'Stage 3 · 100%', state: 'pending', mark: 'pending' },
			{ label: 'Check', state: 'pending', mark: 'pending' }
		]);
		expect(container.querySelector('[data-pipeline-rollup]')?.textContent).toBe('3/6 steps');
		/* the active step is selected; its pane is the film's traffic row */
		expect(container.querySelector('.dpc-desktop [aria-current="step"] [data-step-label]')?.textContent).toContain('Stage 2');
		expect(container.querySelector('[data-testid="stage-split"]')?.textContent?.replace(/\s+/g, ' ')).toContain('Traffic on 4.46.0 50%');
	});
	test('every stage done, the check window open: Check is the live step and reads checking', () => {
		const { container } = render(DeploymentPipelineCard, { props: at(3, 'Completed', 'InProgress', true) as any });
		const r = rows(container);
		expect(r.slice(0, 5).every((x) => x.state === 'done')).toBe(true);
		expect(r[5]).toEqual({ label: 'Check', state: 'paused', mark: 'checking' });
	});
	test('a held stage (paused between steps) never reads as Deployed or done', () => {
		const { container } = render(DeploymentPipelineCard, { props: at(2, 'StepPaused') as any });
		const s2 = rows(container)[3];
		expect(s2.state).not.toBe('done');
		expect(s2.mark).not.toBe('done');
		expect(container.textContent).not.toMatch(/Deployed/);
	});
	test('no motion on first render: no entrance pop, no ping, no striped bar', () => {
		const { container } = render(DeploymentPipelineCard, { props: at(2, 'StepUpgrade') as any });
		expect(container.querySelector('.pm-pop')).toBeNull();
		expect(container.querySelector('.animate-ping')).toBeNull();
		expect(container.querySelector('.bar-progress-active')).toBeNull();
		expect(container.querySelector('[class*="transition-[width]"]')).toBeNull();
	});
});
