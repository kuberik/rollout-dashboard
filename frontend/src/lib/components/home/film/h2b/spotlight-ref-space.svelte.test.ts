/* eslint-disable @typescript-eslint/no-explicit-any */
/** The Spotlight spells its change like every list (exp/identity, Luka 2026-12-04): the title alone on the title row, then ONE meta line
 *  app · #PR · author. The ref is never glued to the title or the check name ("#24High error rate", "#14 checkout-worker-..."). */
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
	['a cause', { title: null, failPhrase: 'error rate 8.9%' }, 'High error rate'],
	['a title', { cause: null, failed: false, mark: 'approval' }, 'Show saved cards first']
])('the title row is %s alone; the ref is the meta line\'s', (_n, over, text) => {
	const F: any = { needs: [need(over)], tracks: [], fleet: { trouble: [], deploys: [] }, counts: {} };
	const { container } = render(NeedsSpotlight, { props: { F } });
	expect(container.querySelector('.sp-id .cid-title')?.textContent).toBe(text);
	expect(container.querySelector('.sp-id [data-meta-ref]')?.textContent).toBe('#24');
	expect(container.querySelector('.sp-id [data-meta-app]')?.textContent).toBe('checkout-api');
});

it('a failure names its check once: the change title in the title row, the check in the reason (Luka 2026-12-04)', () => {
	const chk = 'checkout-worker-prometheus-high-error-rate';
	const F: any = { needs: [need({ ref: '#14', cause: chk, title: 'Batch the ledger writes', failPhrase: `${chk}: error rate 8.9%` })], tracks: [], fleet: { trouble: [], deploys: [] }, counts: {} };
	const { container } = render(NeedsSpotlight, { props: { F } });
	expect(container.querySelector('.sp-id .cid-title')?.textContent).toBe('Batch the ledger writes');
	expect(container.querySelector('.sp-id [data-meta-ref]')?.textContent).toBe('#14');
	expect(container.textContent!.split(chk).length - 1).toBe(1);
});

it('without a change title the row keeps the check and the reason drops its "<check>: " prefix', () => {
	const chk = 'checkout-worker-prometheus-high-error-rate';
	const F: any = { needs: [need({ ref: '#14', cause: chk, title: null, failPhrase: `${chk}: error rate 8.9%` })], tracks: [], fleet: { trouble: [], deploys: [] }, counts: {} };
	const { container } = render(NeedsSpotlight, { props: { F } });
	expect(container.querySelector('.sp-id .cid-title')?.textContent).toBe(chk);
	expect(container.querySelector('.sp-id [data-meta-ref]')?.textContent).toBe('#14');
	expect(container.textContent!.split(chk).length - 1).toBe(1);
	expect(container.textContent).toContain('error rate 8.9%');
});
