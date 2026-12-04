import { describe, expect, it } from 'vitest';
import { factsText } from '$lib/view-models/banner-anatomy';
import { heldAnatomy, holdOfCause, holdOfPin } from './banner-kind';

const row = (tier: string, regions: string[] = []) => ({ tier, regions });

describe('held banner kinds (banner v2)', () => {
	it('a dependency hold reads "Held by a dependency" and names the provider as a fact', () => {
		const h = holdOfCause({ cause: 'Waiting on payments-svc', reason: 'dependency', rows: [row('staging')] }, () => '6h');
		const a = heldAnatomy([h]);
		expect(a.kind).toBe('held-dependency');
		expect(a.title).toBe('Held by a dependency');
		expect(factsText(a.facts)).toBe('Blocked by payments-svc · Where staging · For 6h');
	});
	it('a window hold carries its name and when it opens', () => {
		const h = holdOfCause({ cause: 'Held by Business Hours Only', window: { opens: 'opens Mon 09:00 UTC' }, rows: [row('prod', ['eu-west'])] });
		expect(factsText(heldAnatomy([h]).facts)).toBe('Window Business Hours Only · Where prod eu-west · Opens Mon 09:00 UTC');
	});
	it('an approval hold keeps Where and has no Needs fact without names', () => {
		const a = heldAnatomy([holdOfCause({ cause: 'Waiting for approval', rows: [row('prod')] })]);
		expect(a.kind).toBe('held-approval');
		expect(factsText(a.facts)).toBe('Where prod');
	});
	it('a lone pin is Pinned', () => {
		const a = heldAnatomy([holdOfPin('Pinned to 4.45.0 in staging')]);
		expect(a.kind).toBe('pinned');
		expect(factsText(a.facts)).toBe('Version 4.45.0 · Where staging');
	});
	it('a dependency + a pin stays truthful: dependency leads, the pin is listed under Also', () => {
		const a = heldAnatomy([holdOfCause({ cause: 'Waiting on payments-svc', reason: 'dependency', rows: [row('staging')] }), holdOfPin('Pinned to 4.45.0 in prod')]);
		expect(a.kind).toBe('held-dependency');
		expect(factsText(a.facts)).toBe('Blocked by payments-svc · Where staging · Also Pin');
	});
	it('several apps become one chip each in the App fact', () => {
		const a = heldAnatomy([holdOfCause({ cause: 'Waiting on payments-svc', reason: 'dependency', rows: [row('prod')] })], { apps: ['checkout-api', 'cart-api'] });
		expect(factsText(a.facts)).toBe('App checkout-api cart-api · Blocked by payments-svc · Where prod');
	});
	it('places across tiers are all drawn under Where', () => {
		const a = heldAnatomy([holdOfCause({ cause: 'Waiting on payments-svc', reason: 'dependency', rows: [row('staging'), row('prod')] })]);
		expect(factsText(a.facts)).toBe('Blocked by payments-svc · Where staging prod');
	});
});
