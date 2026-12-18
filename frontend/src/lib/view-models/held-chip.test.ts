import { describe, it, expect } from 'vitest';
import { heldChipLead } from './held-chip';

describe('the held candidate chip on the rollout detail', () => {
	it('a candidate only an approval refuses says the product approval word, not "Held by a rule"', () => {
		expect(heldChipLead([{ clears: 'person' }])).toBe('Waiting for approval');
		expect(heldChipLead([{ clears: 'person' }, { clears: 'person' }])).toBe('Waiting for approval');
	});
	it('any other refuser keeps the count', () => {
		expect(heldChipLead([{ clears: 'clock' }])).toBe('Held by a rule');
		expect(heldChipLead([{ clears: 'person' }, { clears: 'clock' }])).toBe('Held by 2 rules');
	});
	it('a candidate only a cooldown refuses says Cooldown and when it opens', () => {
		expect(heldChipLead([{ clears: 'clock', kind: 'cooldown', clearsAt: '2026-12-27T10:01:00Z' }])).toMatch(/^Cooldown · opens Dec 27, \d\d:\d\d/);
		expect(heldChipLead([{ clears: 'clock', kind: 'cooldown', clearsAt: null }])).toBe('Cooldown');
		expect(heldChipLead([{ clears: 'clock', kind: 'cooldown', clearsAt: '2026-12-27T10:01:00Z' }, { clears: 'person', kind: 'approval' }])).toBe('Held by 2 rules');
	});
	it('a pin outranks the rules, so every build it holds reads Held by the pin', () => {
		expect(heldChipLead([{ clears: 'clock' }], true)).toBe('Held by the pin');
		expect(heldChipLead([{ clears: 'person' }, { clears: 'clock' }], true)).toBe('Held by the pin');
		expect(heldChipLead([], true)).toBe('Held by the pin');
	});
});
