import { it, expect } from 'vitest';
import { install, STRESS_SERVICES } from './stress-fleet-fixtures';
import { extraRollouts, extraEnvironments } from './extra-fixtures';

it('stress-fleet: 200 services, five places each, installed and removed cleanly', () => {
	install(true);
	expect(STRESS_SERVICES.length).toBe(200);
	expect(new Set(STRESS_SERVICES).size).toBe(200);
	expect(extraRollouts().length).toBe(1000);
	expect(extraEnvironments().length).toBe(1000);
	install(false);
	expect(extraRollouts().length).toBe(0);
});
