import { describe, test, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, fireEvent } from '@testing-library/svelte';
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
			{ label: 'Tests · 1', state: 'done', mark: 'done' },
			{ label: 'Stage 2 · 50%', state: 'running', mark: 'deploying' },
			{ label: 'Stage 3 · 100%', state: 'pending', mark: 'pending' },
			{ label: 'Check', state: 'pending', mark: 'pending' }
		]);
		expect(container.querySelector('[data-pipeline-rollup]')?.textContent).toBe('3 of 6 steps done');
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

/* Luka 2026-12-07: "icon is static yellow on that step and running is just static text". A running TEST is in flight like a deploy: the
   blue turning arc on its step and on its row, never a pie and never yellow. A timed check (the bake) fills a yellow pie. A step whose
   traffic has reached its weight is done: the Test row is the active one ("10% canary should've been completed, then test blue"). */
describe('DeploymentPipelineCard running checks move', () => {
	const steps3 = [{ traffic: '10%', pause: {} }, { traffic: '50%', pause: {} }, { traffic: '100%' }];
	const kr3 = { metadata: { name: 'kr', namespace: 'ns' }, spec: { strategy: { canary: { steps: steps3 } } }, status: {} } as any;
	const smoke = (phase: string) => ({ metadata: { name: 'smoke-test' }, spec: { rolloutName: 'kr', stepIndex: 1 }, status: { phase } }) as any;
	const render1 = (test: any, o: { idx?: number; state?: string; bake?: string; done?: boolean; bakeStart?: number; bakeTime?: string } = {}) => {
		const e = { bakeStatus: o.bake ?? 'Deploying', timestamp: new Date().toISOString(), version: { tag: '4.46.0' }, ...(o.bakeStart != null ? { bakeStartTime: new Date(Date.now() - o.bakeStart * 1000).toISOString() } : {}) };
		return render(DeploymentPipelineCard, {
			props: {
				rollout: { metadata: { name: 'r', namespace: 'ns' }, spec: { bakeTime: o.bakeTime ?? '5m' }, status: { history: [e] } } as any,
				latestEntry: e,
				pipelineValidRollouts: [{ rolloutResource: { name: 'kr', namespace: 'ns' }, kruiseRollout: kr3, rolloutData: { currentStepIndex: o.idx ?? 1, currentStepState: o.state ?? 'StepPaused' }, canarySteps: steps3, isCompleted: !!o.done }],
				pipelineValidTests: test ? [test] : [], healthChecks: [], canUpdate: false, namespace: 'ns', name: 'r', onContinue: () => {}
			} as any
		});
	};
	const open = async (c: HTMLElement) => { await fireEvent.click(c.querySelector('.dpc-desktop [data-step="test"]')!); return c; };
	const stepOf = (c: HTMLElement, kind: string, nth = 0) => c.querySelectorAll(`.dpc-desktop [data-step="${kind}"]`)[nth] as HTMLElement;
	const pieOf = (el: Element | null) => el?.querySelector('.sm-pm-progress .sm-pm-pie') ?? null;

	test('traffic at the weight and the test running: Stage 1 is done, the Test step is the one active step, in blue', () => {
		const { container } = render1(smoke('Running'));
		const stage1 = stepOf(container, 'stage', 0);
		const test = stepOf(container, 'test');
		expect(stage1.dataset.stepState).toBe('done');
		expect(stage1.querySelector('[data-pipe-mark="done"]')).toBeTruthy();
		expect(test.dataset.stepState).toBe('running');
		const mark = test.querySelector('[data-pipe-mark]') as HTMLElement;
		expect(mark.dataset.pipeMark).toBe('deploying');
		expect(mark.querySelector('svg.sm-spin')).toBeTruthy();
		expect(mark.querySelector('[data-sm-ring="deploying"]')).toBeTruthy();
		expect(mark.querySelector('.sm-pm, [data-sm-ring="checking"]')).toBeNull();
		expect(container.querySelector('.dpc-desktop [aria-current="step"] [data-step-label]')?.textContent).toContain('Test');
	});
	test('the test row carries the same blue arc before its name; the word stays "Running" and neutral; no ping', async () => {
		const container = await open(render1(smoke('Running')).container);
		const rowEl = container.querySelector('[data-test-row="Running"]')!;
		const mark = rowEl.querySelector('[data-test-mark="Running"]') as HTMLElement;
		expect(rowEl.firstElementChild?.firstElementChild).toBe(mark);
		expect(mark.querySelector('[data-pipe-mark="deploying"] svg.sm-spin')).toBeTruthy();
		expect(mark.querySelector('.sm-pm')).toBeNull();
		const word = rowEl.querySelector('[data-test-word]')!;
		expect(word.textContent).toBe('Running');
		expect(word.className).not.toMatch(/text-(active|progress|danger|success|held)/);
		expect(container.querySelector('.animate-ping')).toBeNull();
	});
	test('Passed is the done mark and Failed the failed mark: neither moves', async () => {
		const ok = await open(render1(smoke('Succeeded'), { idx: 2, state: 'StepUpgrade' }).container);
		const okMark = ok.querySelector('[data-test-row="Succeeded"] [data-test-mark]') as HTMLElement;
		expect(okMark.querySelector('[data-pipe-mark="done"]')).toBeTruthy();
		expect(okMark.querySelector('.sm-spin, .sm-pm')).toBeNull();
		const bad = await open(render1(smoke('Failed')).container);
		const badMark = bad.querySelector('[data-test-row="Failed"] [data-test-mark]') as HTMLElement;
		expect(badMark.querySelector('[data-pipe-mark="failed"]')).toBeTruthy();
		expect(badMark.querySelector('.sm-spin, .sm-pm')).toBeNull();
	});
	/* Luka 2026-12-16: a Test step drawn Failed beside a lone grey "Pending" row. The check failed before the test ran: the row says
	   "Not run" and one line under it says why, with the failed mark; the name sits on its own line, the links under it. */
	test('a check that fails before the test runs: the row reads Not run and the pane says why', async () => {
		const failedKr = { ...kr3, status: { conditions: [{ type: 'KuberikBakeHealthy', status: 'False', message: 'error-rate alert firing' }] } };
		const e = { bakeStatus: 'Deploying', timestamp: new Date().toISOString(), version: { tag: '4.46.0' } };
		const { container } = render(DeploymentPipelineCard, {
			props: {
				rollout: { metadata: { name: 'r', namespace: 'ns' }, spec: { bakeTime: '5m' }, status: { history: [e] } } as any,
				latestEntry: e,
				pipelineValidRollouts: [{ rolloutResource: { name: 'kr', namespace: 'ns' }, kruiseRollout: failedKr, rolloutData: { currentStepIndex: 1, currentStepState: 'StepPaused' }, canarySteps: steps3, isCompleted: false }],
				pipelineValidTests: [{ ...smoke('Pending'), metadata: { name: 'caffeine-db-test', annotations: { 'rollout.kuberik.com/link.Logs': 'https://example.com/l' } } }],
				healthChecks: [], canUpdate: false, namespace: 'ns', name: 'r', onContinue: () => {}
			} as any
		});
		await open(container);
		expect(stepOf(container, 'test').dataset.stepState).toBe('failed');
		const row = container.querySelector('[data-test-row="NotRun"]')!;
		expect(row.querySelector('[data-test-word]')?.textContent).toBe('Not run');
		expect(row.textContent).not.toContain('Pending');
		expect(row.querySelector('[data-test-links]')?.textContent).toContain('Logs');
		const halt = container.querySelector('[data-test-halt]') as HTMLElement;
		expect(halt.textContent?.trim()).toBe('Check failed before tests ran');
		expect(halt.title).toBe('error-rate alert firing');
		expect(halt.querySelector('[data-pipe-mark="failed"]')).toBeTruthy();
	});
	test('a failed test with its own Logs link shows one Logs, not two', async () => {
		const t = { ...smoke('Failed'), metadata: { name: 'smoke-test', annotations: { 'rollout.kuberik.com/link.Logs': 'https://example.com/l' } } };
		const c = await open(render1(t).container);
		const links = c.querySelector('[data-test-row="Failed"] [data-test-links]')!;
		expect(links.textContent?.match(/Logs/g)?.length).toBe(1);
		expect(c.querySelector('[data-test-halt]')).toBeNull();
	});
	test('the Check step while checking: a YELLOW pie of counted bake over bake time', () => {
		const { container } = render1(null, { idx: 3, state: 'Completed', bake: 'InProgress', done: true, bakeStart: 150, bakeTime: '10m' });
		const check = container.querySelector('.dpc-desktop [data-step="bake"] [data-pipe-mark]')!;
		expect(pieOf(check)).toBeTruthy();
		expect(check.querySelector('.sm-spin')).toBeNull();
	});
	test('the Check step with no bake time: the arc turns in the checking ring (yellow)', () => {
		const { container } = render1(null, { idx: 3, state: 'Completed', bake: 'InProgress', done: true, bakeStart: 150, bakeTime: '' });
		const check = container.querySelector('.dpc-desktop [data-step="bake"] [data-pipe-mark]')!;
		expect(check.querySelector('[data-sm-ring="checking"] svg.sm-spin')).toBeTruthy();
	});
	test('first render of a moving mark has no entrance pop or ping', () => {
		const { container } = render1(smoke('Running'));
		expect(container.querySelector('.pm-pop')).toBeNull();
		expect(container.querySelector('.animate-ping')).toBeNull();
	});
});

describe('DeploymentPipelineCard several tests in one step', () => {
	const steps3 = [{ traffic: '10%', pause: {} }, { traffic: '50%', pause: {} }, { traffic: '100%' }];
	const kr3 = { metadata: { name: 'kr', namespace: 'ns' }, spec: { strategy: { canary: { steps: steps3 } } }, status: {} } as any;
	const t = (name: string, phase: string) => ({ metadata: { name }, spec: { rolloutName: 'kr', stepIndex: 1 }, status: { phase } }) as any;
	const go = (tests: any[]) => {
		const e = { bakeStatus: 'Deploying', timestamp: new Date().toISOString(), version: { tag: 't' } };
		return render(DeploymentPipelineCard, { props: {
			rollout: { metadata: { name: 'r', namespace: 'ns' }, spec: {}, status: { history: [e] } } as any, latestEntry: e,
			pipelineValidRollouts: [{ rolloutResource: { name: 'kr', namespace: 'ns' }, kruiseRollout: kr3, rolloutData: { currentStepIndex: 1, currentStepState: 'StepPaused' }, canarySteps: steps3, isCompleted: false }],
			pipelineValidTests: tests, healthChecks: [], canUpdate: false, namespace: 'ns', name: 'r', onContinue: () => {}
		} as any });
	};
	const label = (c: HTMLElement) => c.querySelector('.dpc-desktop [data-step="test"] [data-step-label]')?.textContent?.replace(/\s+/g, ' ').trim();
	/* Luka 2026-12-16: the list says how many tests the step runs, never a test's name; the mark says how they went */
	test('the step label is the count of its tests, whatever their phases', () => {
		expect(label(go([t('a', 'Succeeded'), t('b', 'Running'), t('c', 'Running')]).container)).toBe('Tests · 3');
		expect(label(go([t('a', 'Succeeded'), t('b', 'Failed'), t('c', 'Running')]).container)).toBe('Tests · 3');
	});
	test('one test is counted too, never named', () => {
		expect(label(go([t('smoke-test', 'Running')]).container)).toBe('Tests · 1');
	});
	test('the pane lists failed, then running, then pending, then passed', async () => {
		const { container } = go([t('s', 'Succeeded'), t('p', 'Pending'), t('r', 'Running'), t('f', 'Failed')]);
		await fireEvent.click(container.querySelector('.dpc-desktop [data-step="test"]')!);
		const names = Array.from(container.querySelectorAll('[data-test-row]')).filter((e) => (e as HTMLElement).offsetParent !== null || true).slice(0, 4).map((e) => e.textContent?.trim().split(/\s/)[0]);
		expect(names).toEqual(['f', 'r', 'p', 's']);
	});
	test('the rollup says what it counts', () => {
		expect(go([t('a', 'Running')]).container.querySelector('[data-pipeline-rollup]')?.textContent).toBe('2 of 6 steps done');
		expect(go([t('a', 'Failed')]).container.querySelector('[data-pipeline-rollup]')?.textContent).toBe('Failed · 2 of 6 steps done');
	});
});
