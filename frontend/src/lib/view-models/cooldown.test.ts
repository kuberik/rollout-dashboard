import { describe, expect, it } from 'vitest';
import { classifyGate, EMPTY_GATE_CONTEXT } from './blocking-story';
import { COOLDOWN_BANNER_TITLE, isCooldownRule } from './cooldown';
import { gateKindOf } from './gate-kind';
import { bannerAnatomy } from './banner-anatomy';

describe('cooldown words', () => {
	it('the banner title is the owner-chosen headline', () => {
		expect(bannerAnatomy({ kind: 'held-cooldown' }).title).toBe(COOLDOWN_BANNER_TITLE);
	});
	it('only the two policy kinds are cooldown rules', () => {
		expect(isCooldownRule({ kind: 'CooldownPolicy' })).toBe(true);
		expect(isCooldownRule({ kind: 'ClusterCooldownPolicy' })).toBe(true);
		expect(isCooldownRule({ kind: 'ApprovalPolicy' })).toBe(false);
		expect(isCooldownRule(undefined)).toBe(false);
	});
	it('the backend kind is a known kind, not unknown', () => {
		expect(gateKindOf({ kind: 'cooldown' })).toBe('cooldown');
	});
});

describe('classifyGate: a cooldown gate holds through allowedVersions but no person clears it', () => {
	const gate = { name: 'cooldown-upstream-week-pricing-api-7f3a2', kind: 'cooldown', passing: true, allowedVersions: [] };
	it('is a cooldown that clears with the clock, never an approval', () => {
		const c = classifyGate(gate, 'pricing-api-prod', EMPTY_GATE_CONTEXT);
		expect(c.kind).toBe('cooldown');
		expect(c.clears).toBe('clock');
		expect(c.label).toBe('Cooldown');
		expect(c.clearsAt).toBeNull();
	});
	it('carries the gate description as its reason', () => {
		const why = '0.10.2 is 1 day old; cooldown needs 7 days (opens Dec 29 08:01 UTC)';
		const ctx = { ...EMPTY_GATE_CONTEXT, description: new Map([['pricing-api-prod/' + gate.name, why]]) };
		expect(classifyGate(gate, 'pricing-api-prod', ctx).reason).toBe(why);
		expect(classifyGate(gate, 'pricing-api-prod', EMPTY_GATE_CONTEXT).reason).toBeUndefined();
	});
});
