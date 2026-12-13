import { describe, it, expect, beforeEach } from 'vitest';
import { publishFleet, appliedKeys, fleetUniverse, fleetReady, resetFleetLabels } from './fleet-labels.svelte';
import { orderKeys } from './labels';

const k = (key: string, rows: number) => ({ key, rows, values: [{ value: 'v', rows }] });
beforeEach(() => resetFleetLabels());

describe('fleet labels (R4-QA-1/2/5)', () => {
	it('publishes the applied keys and the readiness once', () => {
		expect(fleetReady()).toBe(false);
		publishFleet([k('team', 3), k('tier', 5)], true);
		expect([...appliedKeys()].sort()).toEqual(['team', 'tier']);
		expect(fleetUniverse()).toHaveLength(2);
		expect(fleetReady()).toBe(true);
	});
	it('a poll with the same universe keeps the same objects (no rework)', () => {
		publishFleet([k('team', 3)], true);
		const set = appliedKeys(), u = fleetUniverse();
		publishFleet([k('team', 3)], true);
		expect(appliedKeys()).toBe(set);
		expect(fleetUniverse()).toBe(u);
	});
	it('the key order follows the published universe only when it changes', () => {
		publishFleet([k('a', 1), k('b', 9)], true);
		expect(orderKeys([k('a', 1), k('b', 9)]).map((x) => x.key)).toEqual(['b', 'a']);
		publishFleet([k('a', 20), k('b', 9)], true);
		expect(orderKeys([k('b', 9), k('a', 1)]).map((x) => x.key)).toEqual(['a', 'b']);
	});
});
