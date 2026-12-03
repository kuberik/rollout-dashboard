import { it, expect } from 'vitest';
import { install, STRESS_SERVICES, DEEP_APP } from './stress-fleet-fixtures';
import { extraRollouts, extraEnvironments } from './extra-fixtures';

it('stress-fleet: 200 services, five places each, installed and removed cleanly', () => {
	install(true);
	expect(STRESS_SERVICES.length).toBe(200);
	expect(new Set(STRESS_SERVICES).size).toBe(200);
	/* 200 x 5 places, plus atlas-deep's 11 */
	expect(extraRollouts().length).toBe(1011);
	expect(extraEnvironments().length).toBe(1011);
	install(false);
	expect(extraRollouts().length).toBe(0);
});

type H = { version: { version: string }; bakeStatus: string };
type R = { metadata: { namespace: string; name: string }; status: { history: H[]; gates: { kind: string; passing: boolean }[] } };

it('atlas-deep: 40 releases, 11 places, one failing, one held, hundreds of deploys, ~6+ heads', () => {
	install(true);
	const rs = extraRollouts().filter((r) => (r.metadata as R['metadata']).name === DEEP_APP) as unknown as R[];
	expect(rs).toHaveLength(11);
	expect(new Set(rs.map((r) => r.status.history[0].version.version)).size).toBeGreaterThanOrEqual(6);
	expect(rs.filter((r) => r.status.history[0].bakeStatus === 'Failed')).toHaveLength(1);
	expect(rs.filter((r) => r.status.gates.some((g) => g.kind === 'approval' && !g.passing))).toHaveLength(1);
	expect(rs.reduce((n, r) => n + r.status.history.length, 0)).toBeGreaterThan(300);
	install(false);
});
