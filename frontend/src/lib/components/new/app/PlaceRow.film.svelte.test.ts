import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import PlaceRow from './PlaceRow.svelte';

/** ?opt=film round 3: a healthy place on an older build is the film's Healthy (green dot + "Healthy"), never the hollow ring + "Waiting". */
const row = { group: 'rest', state: 'healthy', tier: 'production', app: 'shipping-api', href: '/rollouts/x/y', env: 'production', label: 'us-east-1' } as never;
const place = { state: 'healthy', holdReason: null, heldBuilds: [], upstreamFailed: null, place: 'us-east-1', label: 'us-east-1', env: 'production', tier: 'production', href: '/rollouts/x/y' } as never;
const wait = { on: 'staging', fact: 'to deploy 1.0.0' } as never;

describe('PlaceRow (film)', () => {
	it('a healthy place that has a wait still reads Healthy with the green dot', () => {
		const { container } = render(PlaceRow, { props: { film: true, row, place, wait } });
		expect(container.querySelector('[data-place-healthy]')).not.toBeNull();
		expect(container.querySelector('[data-place-waiting]')).toBeNull();
		expect(container.querySelector('[data-place-word]')?.textContent?.trim()).toBe('Healthy');
	});
});

describe('PlaceRow (film) AD r3', () => {
	it('an approval hold is one word in the ledger (the compact "Waiting"), no Approve button in the row', () => {
		const ap = { group: 'approval', state: 'held', tier: 'production', app: 'shipping-api', href: '/rollouts/x/z', env: 'production', label: 'ap-southeast-2', action: { kind: 'approve', href: '/x' } } as never;
		const { container } = render(PlaceRow, { props: { film: true, row: ap, place, approve: null } });
		expect(container.querySelector('[data-place-word]')?.textContent?.trim()).toBe('Waiting');
		expect(container.querySelector('.pl-act button')).toBeNull();
	});
});
