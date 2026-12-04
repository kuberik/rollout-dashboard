/* eslint-disable @typescript-eslint/no-explicit-any */
/** The Spotlight's change line reads "#24 High error rate": the PR ref and the reason are two words (the /rollouts r3 builder saw "#24High error rate"). */
import { it, expect, vi } from 'vitest';
import { render } from '@testing-library/svelte';
import NeedsSpotlight from './NeedsSpotlight.svelte';

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));

const need = (over: Record<string, unknown>): any => ({
	key: 'k', app: 'checkout-api', tier: 'prod', place: 'prod', mark: 'failed', recovered: false, word: 'Failed', ref: '#24', title: 'Show saved cards first',
	cause: 'High error rate', age: '5m', ageAt: null, person: null, why: null, failPhrase: 'High error rate', build: null, opensAt: null,
	href: '/rollouts/x', rollbackHref: null, approve: null, failed: true, track: { stops: [], gateAfter: null, gateMark: null }, ...over
});

it.each([
	['a cause', {}, '#24 High error rate'],
	['a title', { cause: null, failed: false, mark: 'approval' }, '#24 Show saved cards first']
])('the ref and %s are separated by a space', (_n, over, text) => {
	const F: any = { needs: [need(over)], tracks: [], fleet: { trouble: [], deploys: [] }, counts: {} };
	const { container } = render(NeedsSpotlight, { props: { F } });
	const line = container.querySelector('.sp-change')?.textContent ?? '';
	expect(line).toBe(text);
});
