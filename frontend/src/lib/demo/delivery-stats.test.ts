/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, describe, expect, it } from 'vitest';
import { apportion, computeDeliveryStats, deliveryStatsFromBody, perPlace } from './delivery-stats';
import { respond } from './respond';
import { resetDemoState } from './state';
import { install as autoRollback } from './auto-rollback-fixtures';
import { install as overviewFilm } from './overview-film-fixtures';
import { install as filmApp } from './film-app-fixtures';
import { install as stress, NAMES, stressSchedules } from './stress-fixtures';

const items = (): any[] => JSON.parse(respond('GET', '/api/rollouts', {}).body ?? '{}').rollouts.items;
const NOW = new Date();
const isWeekday = (date: string) => ![0, 6].includes(new Date(date + 'T12:00:00').getDay());

describe('delivery stats contract (default fixtures)', () => {
	autoRollback(true);
	overviewFilm(true);
	filmApp(true);
	resetDemoState();
	const base = items();
	const s = computeDeliveryStats(base, NOW, 14);

	it('has the contract shape: 14 days oldest first, the last is today', () => {
		expect(s.days).toHaveLength(14);
		expect(s.envs).toEqual(expect.arrayContaining(['dev', 'staging', 'prod']));
		expect(s.envs.indexOf('dev')).toBeLessThan(s.envs.indexOf('prod'));
		expect(s.days.every((d, i) => i === 0 || d.date > s.days[i - 1].date)).toBe(true);
		const t = new Date(NOW);
		expect(s.days[13].date).toBe(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`);
		for (const d of s.days) {
			expect(Object.keys(d.byEnv).sort()).toEqual([...s.envs].sort());
			expect(Object.values(d.byEnv).reduce((a, e) => a + e.deploys, 0)).toBe(d.deploys);
			expect(Object.values(d.byEnv).reduce((a, e) => a + e.failed, 0)).toBe(d.failed);
			expect(d.failed).toBeLessThanOrEqual(d.deploys);
		}
	});
	it('is deterministic', () => {
		expect(computeDeliveryStats(base, NOW, 14)).toEqual(s);
	});
	it('today is the count of the served history (what /activity counts)', () => {
		const t0 = new Date(NOW);
		t0.setHours(0, 0, 0, 0);
		let deploys = 0;
		let failed = 0;
		for (const r of base) for (const h of (r.status?.history ?? []).slice(0, 30)) { const t = Date.parse(h.timestamp); if (t >= t0.getTime() && t <= NOW.getTime()) { deploys++; if (h.bakeStatus === 'Failed') failed++; } }
		expect(s.days[13].deploys).toBe(deploys);
		expect(s.days[13].failed).toBe(failed);
	});
	it('earlier days follow today\'s pace, weekends lower, failed 2-6%, no "other" tier', () => {
		const t = s.days[13];
		const frac = Math.min(1, Math.max(0.25, (NOW.getTime() - new Date(NOW).setHours(0, 0, 0, 0)) / 86_400_000));
		const pace = t.deploys / frac;
		for (const d of s.days.slice(0, 13)) {
			if (isWeekday(d.date)) { expect(d.deploys).toBeGreaterThanOrEqual(pace * 0.84); expect(d.deploys).toBeLessThanOrEqual(pace * 1.16); }
			else { expect(d.deploys).toBeGreaterThanOrEqual(pace * 0.29); expect(d.deploys).toBeLessThanOrEqual(pace * 0.41); }
			expect(d.failed / d.deploys).toBeLessThanOrEqual(0.061);
		}
		expect(s.envs).not.toContain('other');
		expect(s.envs.every((e) => ['dev', 'test', 'staging', 'prod'].includes(e))).toBe(true);
	});
	it('helpers', () => {
		expect(apportion(10, [0.45, 0.3, 0.25]).reduce((a, b) => a + b, 0)).toBe(10);
		expect(perPlace(100)).toBe(0.5);
		expect(perPlace(2000)).toBeCloseTo(1.3);
		expect(deliveryStatsFromBody('{}', NOW).days).toHaveLength(14);
	});
});

describe('stress estate', () => {
	stress(true);
	resetDemoState();
	const all = items();
	const mine = all.filter((r) => NAMES.includes(r.metadata.name));
	const s = computeDeliveryStats(all, NOW, 14);
	const appsOf = (f: (r: any) => boolean) => new Set(mine.filter(f).map((r) => r.metadata.name)).size;
	const head = (r: any) => r.status.history[0];
	const gates = (r: any): any[] => r.status.gates ?? [];

	it('has 200 distinct apps that do not collide with the base fleet', () => {
		expect(new Set(NAMES).size).toBe(200);
		expect(new Set(mine.map((r) => r.metadata.name)).size).toBe(200);
		expect(new Set(all.map((r) => `${r.metadata.namespace}/${r.metadata.name}`)).size).toBe(all.length);
	});
	it('holds the required states', () => {
		expect(appsOf((r) => ['Deploying', 'InProgress'].includes(head(r).bakeStatus))).toBeGreaterThanOrEqual(15);
		expect(appsOf((r) => head(r).bakeStatus === 'Failed')).toBeGreaterThanOrEqual(10);
		expect(appsOf((r) => gates(r).some((g) => g.passing === false && (g.kind === 'schedule' || g.kind === 'unknown')))).toBeGreaterThanOrEqual(20);
		expect(appsOf((r) => gates(r).some((g) => g.kind === 'approval' && g.passing === false))).toBeGreaterThanOrEqual(8);
		const ahead = stressSchedules().filter((x: any) => Date.parse(x.status.nextTransition) > Date.now() && x.status.managedGates.length > 0);
		expect(ahead.length).toBeGreaterThanOrEqual(6);
	});
	it('scales to about 1,000 deploys today and keeps the payload sane', () => {
		expect(s.days[13].deploys).toBeGreaterThan(850);
		expect(s.days[13].deploys).toBeLessThan(1250);
		for (const d of s.days.slice(0, 13).filter((x) => isWeekday(x.date))) expect(d.deploys).toBeGreaterThan(s.days[13].deploys * 0.7);
		expect(JSON.stringify(all).length).toBeLessThan(3_000_000);
	});
	afterAll(() => { stress(false); filmApp(false); overviewFilm(false); autoRollback(false); resetDemoState(); });
});
