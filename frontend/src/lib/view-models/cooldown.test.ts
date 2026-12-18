import { describe, expect, it } from 'vitest';
import { classifyGate, EMPTY_GATE_CONTEXT } from './blocking-story';
import { COOLDOWN_BANNER_TITLE, cooldownChipText, formatCooldownOpens, isCooldownRule } from './cooldown';
import { gateKindOf } from './gate-kind';
import { bannerAnatomy } from './banner-anatomy';

describe('cooldown words', () => {
	it('the chip says Cooldown and when it opens, in the viewer zone, from nextChangeAt', () => {
		expect(cooldownChipText('2026-12-27T10:01:00Z')).toMatch(/^Cooldown · opens Dec 27, \d\d:\d\d \S+$/);
		expect(formatCooldownOpens('nonsense')).toBe('');
	});
	it('with no nextChangeAt the chip is the word alone', () => {
		expect(cooldownChipText(undefined)).toBe('Cooldown');
		expect(cooldownChipText('')).toBe('Cooldown');
	});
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
	const gate = { name: 'cooldown-upstream-week-pricing-api-7f3a2', kind: 'cooldown', passing: true, allowedVersions: [], nextChangeAt: '2026-12-27T10:01:00Z' };
	it('is a cooldown that clears with the clock, never an approval', () => {
		const c = classifyGate(gate, 'pricing-api-prod', EMPTY_GATE_CONTEXT);
		expect(c.kind).toBe('cooldown');
		expect(c.clears).toBe('clock');
		expect(c.label).toBe('Cooldown');
		expect(c.clearsAt).toBe('2026-12-27T10:01:00Z');
	});
	it('without a nextChangeAt it still reads as a cooldown', () => {
		const c = classifyGate({ ...gate, nextChangeAt: undefined }, 'pricing-api-prod', EMPTY_GATE_CONTEXT);
		expect(c.kind).toBe('cooldown');
		expect(c.clearsAt).toBeNull();
	});
});
