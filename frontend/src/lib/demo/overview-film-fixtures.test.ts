import { afterAll, describe, expect, it } from 'vitest';
import { extraEnvironments, extraManaged, extraRollouts } from './extra-fixtures';
import { install, OVERVIEW_FILM_ROUTES } from './overview-film-fixtures';

describe('overview-film fixtures (MOCK_FIXTURES=auto-rollback)', () => {
	install(true);
	afterAll(() => install(false));
	const ns = 'invoice-api-prod-eu-west-1';

	it('includes invoice-api with dev, staging and prod places', () => {
		const envs = extraEnvironments().filter((e) => (e.metadata as { name: string }).name === 'invoice-api');
		expect(envs.map((e) => (e.spec as { environment: string }).environment).sort()).toEqual(['dev', 'prod', 'staging']);
		expect(extraRollouts().some((r) => (r.metadata as { name: string; namespace: string }).namespace === ns)).toBe(true);
		expect(OVERVIEW_FILM_ROUTES.paused).toBe(`/rollouts/prod/${ns}/invoice-api`);
	});

	it('is a 4-stage canary paused at Stage 3 (never Deployed, never done)', () => {
		const kr = extraManaged(ns)?.find((m) => m.groupVersionKind === 'rollouts.kruise.io/v1beta1/Rollout')?.object as {
			spec: { strategy: { canary: { steps: unknown[] } } };
			status: { canaryStatus: { currentStepIndex: number; currentStepState: string } };
		};
		expect(kr.spec.strategy.canary.steps).toHaveLength(4);
		expect(kr.status.canaryStatus).toMatchObject({ currentStepIndex: 3, currentStepState: 'StepPaused' });
		const prod = extraRollouts().find((r) => (r.metadata as { namespace: string }).namespace === ns) as { status: { history: { bakeStatus: string }[] } };
		expect(prod.status.history[0].bakeStatus).toBe('Deploying');
	});

	it('leaves basket-api as it was', () => {
		const kr = extraManaged('basket-api-prod-us-east-1')?.[0].object as { status: { canaryStatus: { currentStepIndex: number } } };
		expect(kr.status.canaryStatus.currentStepIndex).toBe(2);
	});
});
