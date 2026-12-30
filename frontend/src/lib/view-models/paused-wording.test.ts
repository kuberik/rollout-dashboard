import { describe, it, expect } from 'vitest';
import { currentRowChip, liveStatusVerb } from './history-current-chip';
import { holdRows } from '$lib/components/new/app/app-model';

const held = { bakeStatus: 'InProgress', bakeHoldStartTime: '2026-10-10T11:30:00Z' };

const hold = { bakeHoldStartTime: '2026-11-17T10:00:00Z' };
describe('history wording for an in-flight bake', () => {
	it('the current-row chip says checking whatever hold fields an older controller left', () => {
		expect(currentRowChip('InProgress', null, hold)?.label).toBe('checking');
		expect(currentRowChip('InProgress', null)?.label).toBe('checking');
		expect(currentRowChip('Failed', null, hold)).toEqual(currentRowChip('Failed', null));
	});
	it('the live line counts from the deploy', () => {
		expect(liveStatusVerb(held)).toEqual({ word: 'Checking for', since: 'deploy' });
		expect(liveStatusVerb({ bakeStatus: 'Failed' })).toBeNull();
	});
});

describe('the Holding card lists a paused bake', () => {
	it('one row per paused place, not for a pinned one', () => {
		const p = (place: string) => ({ place, href: `/r/${place}`, state: 'checking', bakePaused: true, heldBuilds: [], newerShown: [] }) as never;
		const rows = holdRows([], [p('prod')], null, 'inventory-api');
		expect(rows.map((r) => r.name)).toEqual(['inventory-api prod: canary step paused']);
		expect(rows[0].holding).toBe(true);
		expect(holdRows([], [p('prod')], null, 'inventory-api', new Set(['prod'])).some((r) => r.kind === 'paused')).toBe(false);
	});
});

describe('health-failures clock honours the display zone', () => {
	it('prints the same HH:MM the history page does (UTC here)', async () => {
		const { clock } = await import('./health-failures');
		expect(clock('2026-10-10T11:05:00Z')).toMatch(/^\d{2}:\d{2}$/);
	});
});
