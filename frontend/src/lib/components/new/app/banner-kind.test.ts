import { describe, expect, it } from 'vitest';
import { factsText } from '$lib/view-models/banner-anatomy';
import { heldAnatomy, holdOfCause, holdOfPin, openGatesAct } from './banner-kind';

const row = (tier: string, regions: string[] = []) => ({ tier, regions });

describe('held banner kinds (banner v2)', () => {
	it('a dependency hold reads "Held by a dependency" and names the provider as a fact', () => {
		const h = holdOfCause({ cause: 'Waiting on payments-svc', reason: 'dependency', rows: [row('staging')] }, () => '6h');
		const a = heldAnatomy([h]);
		expect(a.kind).toBe('held-dependency');
		expect(a.title).toBe('Held by a dependency');
		expect(factsText(a.facts)).toBe('payments-svc · staging · 6h');
	});
	it('a window hold carries its name and when it opens', () => {
		const h = holdOfCause({ cause: 'Held by Business Hours Only', window: { opens: 'opens Mon 09:00 UTC' }, rows: [row('prod', ['eu-west'])] });
		expect(factsText(heldAnatomy([h]).facts)).toBe('Business Hours Only · Mon 09:00 UTC · prod eu-west');
	});
	it('an approval hold keeps Where and has no Needs fact without names', () => {
		const a = heldAnatomy([holdOfCause({ cause: 'Waiting for approval', rows: [row('prod')] })]);
		expect(a.kind).toBe('held-approval');
		expect(factsText(a.facts)).toBe('prod');
	});
	it('a lone pin is Pinned', () => {
		const a = heldAnatomy([holdOfPin('Pinned to 4.45.0 in staging')]);
		expect(a.kind).toBe('pinned');
		expect(factsText(a.facts)).toBe('4.45.0 · staging');
	});
	it('a dependency + a pin stays truthful: dependency leads, the pin is named in words', () => {
		const a = heldAnatomy([holdOfCause({ cause: 'Waiting on payments-svc', reason: 'dependency', rows: [row('staging')] }), holdOfPin('Pinned to 4.45.0 in prod')]);
		expect(a.kind).toBe('held-dependency');
		expect(factsText(a.facts)).toBe('payments-svc · staging · Pinned');
		expect(a.facts[a.facts.length - 1]).toMatchObject({ more: true, label: 'Pinned' });
	});
	it('several apps become one chip each in the App fact', () => {
		const a = heldAnatomy([holdOfCause({ cause: 'Waiting on payments-svc', reason: 'dependency', rows: [row('prod')] })], { apps: ['checkout-api', 'cart-api'] });
		expect(factsText(a.facts)).toBe('checkout-api cart-api · payments-svc · prod');
	});
	it('places across tiers are all drawn under Where', () => {
		const a = heldAnatomy([holdOfCause({ cause: 'Waiting on payments-svc', reason: 'dependency', rows: [row('staging'), row('prod')] })]);
		expect(factsText(a.facts)).toBe('payments-svc · staging prod');
	});

	it('an approval + a window is Held by 2 gates: a chip each with its state, Open gates leads to the Gates tab, no Also', () => {
		const a = heldAnatomy([
			{ kind: 'approval', tiers: ['prod'], approvals: 1 },
			{ kind: 'window', window: 'Business hours', opens: 'Mon 09:00', tiers: ['prod'] }
		], { where: false });
		expect(a.kind).toBe('held-gates');
		expect(a.title).toBe('Held by 2 gates');
		expect(a.facts.flatMap((f) => f.values).filter((v) => v.as === 'gate')).toHaveLength(2);
		expect(factsText(a.facts)).toBe('Approval · Needs 1 approval Business hours · Opens Mon 09:00');
		expect(JSON.stringify(a)).not.toMatch(/Also/);
		expect(openGatesAct('/rollouts/prod/ns/app?cluster=x')).toEqual({ label: 'Open gates', href: '/rollouts/prod/ns/app/gates?cluster=x', key: 'open-gates' });
	});
	it('two approvals at two places are one gate kind: still the single approval banner', () => {
		const a = heldAnatomy([{ kind: 'approval', tiers: ['staging'] }, { kind: 'approval', tiers: ['prod'] }]);
		expect(a.title).toBe('Waiting for approval');
	});

	it('a check hold named after the window it sits beside is that window, never a +1 chip', () => {
		const a = heldAnatomy([
			{ kind: 'window', window: 'Business hours', opens: 'Mon 08:00 UTC', tiers: ['prod'] },
			{ kind: 'check', check: 'business-hours', tiers: ['staging'] }
		]);
		expect(a.title).toBe('Deploy window closed');
		expect(a.facts.some((f) => f.more)).toBe(false);
		expect(a.facts.find((f) => f.label === 'Where')?.values.length).toBe(2);
		/* a different check stays a second kind */
		expect(heldAnatomy([{ kind: 'window', window: 'Business hours', tiers: ['prod'] }, { kind: 'check', check: 'SmokeTests', tiers: ['prod'] }]).kind).toBe('held-gates');
	});
});
