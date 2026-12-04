import { afterAll, describe, expect, test } from 'vitest';
import { bannerKindsCheck, bannerKindsDependencies, BLOCKED_CHECK, bannerKindsRollouts, BANNER_KINDS_NS as NS, DEPENDENCY_GATE, install } from './banner-kinds-fixtures';
import { extraRollouts, extraDependencies, extraHealthChecks } from './extra-fixtures';
import { buildGateContext, classifyGate } from '$lib/view-models/blocking-story';
import { dashboardManagesWantedVersion } from '$lib/view-models/pin-hold';

type R = { metadata: { namespace: string }; spec: { wantedVersion?: string }; status: { gates?: { name: string; passing: boolean }[]; conditions?: { type: string; status: string; message: string }[]; currentVersion: string } };
const byNs = new Map((bannerKindsRollouts() as unknown as R[]).map((r) => [r.metadata.namespace, r] as const));

describe('banner-kinds fixtures derive the three banner states', () => {
	test('statements-api: a dependency gate, ledger-svc ~3.2.0 while it serves 3.1.4', () => {
		const r = byNs.get(NS.dependency)!;
		expect(r.status.gates).toHaveLength(1);
		expect(r.status.gates![0]).toMatchObject({ name: DEPENDENCY_GATE, passing: false });
		const ctx = buildGateContext({ rolloutDependencies: { items: bannerKindsDependencies() as never } });
		expect(classifyGate({ name: DEPENDENCY_GATE } as never, NS.dependency, ctx)).toMatchObject({ kind: 'dependency', subject: 'ledger-svc', need: '~3.2.0', have: '3.1.4' });
	});
	test('receipt-web: spec.wantedVersion is the pin', () => {
		const r = byNs.get(NS.pin)!;
		expect(r.spec.wantedVersion).toBe(r.status.currentVersion);
		expect(dashboardManagesWantedVersion(r as never)).toBe(true);
	});
	test('notify-worker: DeploymentBlocked=True with a message', () => {
		const c = byNs.get(NS.blocked)!.status.conditions!.find((x) => x.type === 'DeploymentBlocked');
		expect(c).toMatchObject({ status: 'True' });
		expect(c!.message.length).toBeGreaterThan(10);
	});
	test('notify-worker: the named HealthCheck exists, Unhealthy, selected by the rollout', () => {
		const c = bannerKindsCheck() as { metadata: { name: string; namespace: string; labels: { app: string } }; status: { status: string; lastChangeTime: string; observations: { healthy: boolean; value: string; limit: string }[] } };
		expect(c.metadata).toMatchObject({ name: BLOCKED_CHECK, namespace: NS.blocked, labels: { app: 'notify-worker' } });
		expect(c.status).toMatchObject({ status: 'Unhealthy' });
		expect(c.status.observations[0]).toMatchObject({ healthy: false, value: '1840', limit: '500' });
		expect((byNs.get(NS.blocked) as unknown as { spec: { healthCheckSelector: unknown } }).spec.healthCheckSelector).toEqual({ matchLabels: { app: 'notify-worker' } });
		expect(extraHealthChecks(NS.blocked, 'notify-worker')).toBeUndefined();
		install(true);
		expect(extraHealthChecks(NS.blocked, 'notify-worker')).toBeDefined();
		install(false);
		expect(extraHealthChecks(NS.blocked, 'notify-worker')).toBeUndefined();
	});
	test('only the dependency and pin rollouts carry those fields', () => {
		expect(byNs.get(NS.pin)!.status.gates ?? []).toHaveLength(0);
		expect(byNs.get(NS.blocked)!.spec.wantedVersion).toBeUndefined();
	});
});

describe('inert unless installed', () => {
	afterAll(() => install(false));
	test('install adds and removes the fixture', () => {
		const before = extraRollouts().length;
		install(true);
		expect(extraRollouts()).toHaveLength(before + 3);
		expect(extraDependencies()).toHaveLength(1);
		install(false);
		expect(extraRollouts()).toHaveLength(before);
		expect(extraDependencies()).toHaveLength(0);
	});
});
