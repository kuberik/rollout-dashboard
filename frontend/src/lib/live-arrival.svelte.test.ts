import { describe, expect, it, beforeEach } from 'vitest';
import { flushSync } from 'svelte';
import { liveArrivals, ARRIVE_MS } from './live-arrival.svelte';
import { _resetSettle } from './watched.svelte';

/** runs `liveArrivals` inside an effect root, with a mutable key list standing in for the poll */
function setup(initial: string[]) {
	let keys = $state(initial);
	let arrivals!: ReturnType<typeof liveArrivals>;
	const stop = $effect.root(() => {
		arrivals = liveArrivals(() => keys);
	});
	flushSync();
	return { arrivals, set: (k: string[]) => { keys = k; flushSync(); }, stop };
}

describe('liveArrivals', () => {
	beforeEach(() => _resetSettle(true));

	it('plays nothing on first render', () => {
		const { arrivals, stop } = setup(['a', 'b']);
		expect(arrivals.has('a')).toBe(false);
		expect(arrivals.has('b')).toBe(false);
		stop();
	});
	it('marks a row added by a later update, and only that row', () => {
		const { arrivals, set, stop } = setup(['a', 'b']);
		set(['c', 'a', 'b']);
		expect(arrivals.has('c')).toBe(true);
		expect(arrivals.has('a')).toBe(false);
		stop();
	});
	it('a reorder of known rows plays nothing', () => {
		const { arrivals, set, stop } = setup(['a', 'b', 'c']);
		set(['c', 'a', 'b']);
		expect(['a', 'b', 'c'].some((k) => arrivals.has(k))).toBe(false);
		stop();
	});
	it('the pass ends: the row is still after ARRIVE_MS', async () => {
		const { arrivals, set, stop } = setup(['a']);
		set(['b', 'a']);
		expect(arrivals.has('b')).toBe(true);
		await new Promise((r) => setTimeout(r, ARRIVE_MS + 60));
		expect(arrivals.has('b')).toBe(false);
		stop();
	});
	it('rows that arrive while the page is still settling (first data, navigation) play nothing', () => {
		_resetSettle(false);
		const { arrivals, set, stop } = setup([]);
		set(['a', 'b']);
		expect(arrivals.has('a')).toBe(false);
		stop();
	});
});

import { render } from '@testing-library/svelte';
import Probe from './LiveArrivalProbe.svelte';

describe('a build row list wired like the rollout Overview', () => {
	beforeEach(() => _resetSettle(true));
	it('no sweep class on first render; the new row gets it (and its clipped band) after an update', async () => {
		const view = render(Probe, { builds: [{ revision: 'r1' }, { revision: 'r2' }] });
		expect(view.container.querySelector('.arrive-live')).toBeNull();
		expect(view.container.querySelector('.arrive-band')).toBeNull();
		await view.rerender({ builds: [{ revision: 'r3' }, { revision: 'r1' }, { revision: 'r2' }] });
		const live = view.container.querySelectorAll('.arrive-live');
		expect(live).toHaveLength(1);
		expect((live[0] as HTMLElement).dataset.rev).toBe('r3');
		expect(live[0].querySelector('.arrive-clip .arrive-band')).toBeTruthy();
	});
});
