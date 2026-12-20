import { describe, expect, it } from 'vitest';
import { isMultiGate, storyAnatomy } from './story-anatomy';
import { factsText } from './banner-anatomy';

const gate = (o: Record<string, unknown>) => ({ id: 'g', kind: 'dependency', clears: 'upstream', label: 'x', clause: '', short: '', clearsAt: null, subject: null, subjectKind: null, predicate: null, contract: null, have: null, need: null, timezone: null, ...o }) as never;
const story = (o: Record<string, unknown>) => ({ pinnedTo: null, pinnedToDisplay: null, blocked: true, gates: [], ...o }) as never;

describe('storyAnatomy', () => {
	it('a pin is Pinned with its version', () => {
		const a = storyAnatomy(story({ pinnedTo: 'v2', pinnedToDisplay: '2.3.0' }), { env: 'prod' });
		expect(a?.title).toBe('Pinned');
		expect(factsText(a!.facts)).toBe('2.3.0 · prod');
	});
	it('a pin whose context leaves no fact still names the pinned build', () => {
		const a = storyAnatomy(story({ pinnedTo: 'v2', pinnedToDisplay: '2.3.0' }), { version: '2.3.0' });
		expect(factsText(a!.facts)).toBe('2.3.0');
	});
	it('a held approval with no context is built from the build, the approval count and who may approve', () => {
		const g = gate({ kind: 'approval', subject: null });
		const a = storyAnatomy(story({ gates: [g] }), { waiting: '04545ec' });
		expect(factsText(a!.facts)).toBe('04545ec · needs 1 approval');
	});
	it('a dependency hold names the subject and the range it needs', () => {
		const a = storyAnatomy(story({ gates: [gate({ subject: 'payments-svc', need: '~2.9.0' })] }), { age: '6h' });
		expect(a?.title).toBe('Held by a dependency');
		expect(factsText(a!.facts)).toBe('payments-svc ~2.9.0 · 6h');
	});
	it('a window hold shows the window and when it opens', () => {
		const a = storyAnatomy(story({ gates: [gate({ kind: 'schedule', label: 'business-hours' })] }), { opens: '14:00 CEST' });
		expect(a?.kind).toBe('held-window');
		expect(factsText(a!.facts)).toBe('business-hours · 14:00 CEST');
	});
	it('a cooldown hold is Waiting for cooldown with the build and the gate reason, never a deploy window', () => {
		const a = storyAnatomy(story({ gates: [gate({ kind: 'cooldown', clears: 'clock', label: 'Cooldown', reason: '2.4.0-45 is 1 day old; cooldown needs 7 days (opens Dec 29 08:01 UTC)' })] }), { waiting: '2.4.0-45' });
		expect(a?.kind).toBe('held-cooldown');
		expect(a?.title).toBe('Waiting for cooldown');
		expect(factsText(a!.facts)).toBe('2.4.0-45 · 2.4.0-45 is 1 day old; cooldown needs 7 days (opens Dec 29 08:01 UTC)');
	});
	it('a cooldown beside an approval is two gates, with the cooldown chip saying Cooling', () => {
		const gates = [gate({ kind: 'approval' }), gate({ id: 'c', kind: 'cooldown', clears: 'clock' })];
		const a = storyAnatomy(story({ gates }), {});
		expect(a?.kind).toBe('held-gates');
		const chip = a!.facts[0].values.find((v) => v.as === 'gate' && v.kind === 'cooldown');
		expect(chip).toMatchObject({ name: 'Cooldown' });
		expect((chip as { state: string }).state).toBe('Cooling');
	});
	it('a fault gate stays without anatomy', () => {
		expect(storyAnatomy(story({ gates: [gate({ kind: 'check', fault: true })] }))).toBeUndefined();
	});

	it('a gate still waiting for its schedule join has no kind yet (never a flash of "Held by a check")', () => {
		expect(storyAnatomy(story({ gates: [gate({ kind: 'check', label: 'Business hours', pending: true })] }))).toBeUndefined();
	});

	it('an approval + a window is Held by 2 gates: a chip each with its state, no Approve path, no "Also"', () => {
		const st = story({ gates: [gate({ kind: 'approval' }), gate({ kind: 'schedule', displayName: 'Business Hours Only', clearsAt: '2099-01-05T08:00:00Z' })] });
		const a = storyAnatomy(st, { waiting: '04545ec', approvals: 1 });
		expect(a?.kind).toBe('held-gates');
		expect(a?.title).toBe('Held by 2 gates');
		const chips = a!.facts.flatMap((f) => f.values).filter((v) => v.as === 'gate');
		expect(chips).toHaveLength(2);
		expect(factsText(a!.facts)).toMatch(/^Approval · Needs 1 approval Business Hours Only · Opens (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d\d:\d\d [A-Z][A-Za-z+0-9:]+ · in \d+d \d+h$/);
		expect(JSON.stringify(a)).not.toMatch(/Also/);
		expect(isMultiGate(st, { approvals: 1 })).toBe(true);
	});
	it('a single approval keeps Waiting for approval; two approval rules on one gate are one approval', () => {
		const one = story({ gates: [gate({ kind: 'approval' })] });
		expect(storyAnatomy(one)?.title).toBe('Waiting for approval');
		expect(isMultiGate(one)).toBe(false);
		expect(isMultiGate(story({ gates: [gate({ kind: 'approval' }), gate({ kind: 'approval' })] }))).toBe(false);
	});
	it('five gates: three chips and "2 more gates"', () => {
		const gs = ['a', 'b', 'c', 'd', 'e'].map((n) => gate({ kind: 'check', subject: n }));
		const a = storyAnatomy(story({ gates: gs }));
		expect(a?.title).toBe('Held by 5 gates');
		expect(factsText(a!.facts)).toMatch(/2 more gates$/);
	});
});
