import { describe, expect, it } from 'vitest';
import { storyAnatomy } from './story-anatomy';
import { factsText } from './banner-anatomy';

const gate = (o: Record<string, unknown>) => ({ id: 'g', kind: 'dependency', clears: 'upstream', label: 'x', clause: '', short: '', clearsAt: null, subject: null, subjectKind: null, predicate: null, contract: null, have: null, need: null, timezone: null, ...o }) as never;
const story = (o: Record<string, unknown>) => ({ pinnedTo: null, pinnedToDisplay: null, blocked: true, gates: [], ...o }) as never;

describe('storyAnatomy', () => {
	it('a pin is Pinned with its version', () => {
		const a = storyAnatomy(story({ pinnedTo: 'v2', pinnedToDisplay: '2.3.0' }), { env: 'prod' });
		expect(a?.title).toBe('Pinned');
		expect(factsText(a!.facts)).toBe('Version 2.3.0 · Where prod');
	});
	it('a dependency hold names the subject and the range it needs', () => {
		const a = storyAnatomy(story({ gates: [gate({ subject: 'payments-svc', need: '~2.9.0' })] }), { age: '6h' });
		expect(a?.title).toBe('Held by a dependency');
		expect(factsText(a!.facts)).toBe('Depends on payments-svc ~2.9.0 · For 6h');
	});
	it('a window hold shows the window and when it opens', () => {
		const a = storyAnatomy(story({ gates: [gate({ kind: 'schedule', label: 'business-hours' })] }), { opens: '14:00 CEST' });
		expect(a?.kind).toBe('held-window');
		expect(factsText(a!.facts)).toBe('Window business-hours · Opens 14:00 CEST');
	});
	it('a fault gate stays without anatomy', () => {
		expect(storyAnatomy(story({ gates: [gate({ kind: 'check', fault: true })] }))).toBeUndefined();
	});

	it('a gate still waiting for its schedule join has no kind yet (never a flash of "Held by a check")', () => {
		expect(storyAnatomy(story({ gates: [gate({ kind: 'check', label: 'Business hours', pending: true })] }))).toBeUndefined();
	});
});
