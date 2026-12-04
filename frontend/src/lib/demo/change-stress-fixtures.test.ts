import { it, expect } from 'vitest';
import { install, CHANGE_STRESS_SERVICES, CHANGE_STRESS_REPO } from './change-stress-fixtures';
import { extraRollouts, extraEnvironments } from './extra-fixtures';

it('change-stress: 40 services in five places, one shared repo, installed and removed cleanly', () => {
	install(true);
	expect(new Set(CHANGE_STRESS_SERVICES).size).toBe(40);
	const rs = extraRollouts();
	expect(rs.length).toBe(200);
	expect(extraEnvironments().length).toBe(200);
	expect(new Set(rs.map((r) => (r as any).metadata.name)).size).toBe(40);
	expect(new Set(rs.map((r) => (r as any).status.source))).toEqual(new Set([CHANGE_STRESS_REPO]));
	const heads = rs.map((r) => (r as any).status.history[0].bakeStatus);
	expect(heads.filter((b: string) => b === 'Failed').length).toBe(3);
	expect(heads.filter((b: string) => b === 'InProgress').length).toBe(4);
	expect(rs.filter((r) => ((r as any).status.gates ?? []).some((g: any) => g.kind === 'approval' && !g.passing)).length).toBe(3);
	install(false);
	expect(extraRollouts().length).toBe(0);
});
