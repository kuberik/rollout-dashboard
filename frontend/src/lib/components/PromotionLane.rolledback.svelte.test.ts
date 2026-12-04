import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/svelte';
import PromotionLane from './PromotionLane.svelte';
import { laneOf } from './new/Footprint.svelte';

/* cart-service: the controller rolled prod back less than a day ago. Its card, pill and /rollouts row say "Rolled back"; the rollout page's strip must say it too, not a quiet "Deployed". */
const place = (tier: string) => ({ env: tier, label: tier, tier, state: 'healthy', href: `/${tier}`, version: 'bbb', onNewest: true, onBuild: true, currency: 'newest' });
const lane = () =>
	laneOf({ app: 'cart-service', newest: 'bbb', placeList: [place('staging'), place('prod')] } as never, { apps: [] } as never, [{ t: 1, app: 'cart-service', sha: 'bbb' }] as never).lane;

describe('PromotionLane: a freshly rolled-back place', () => {
	const words = (c: HTMLElement, tier: string) => {
		const cell = c.querySelector(`[data-tier="${tier}"]`)!.cloneNode(true) as HTMLElement;
		cell.querySelectorAll('.env-word-ghost').forEach((g) => g.remove());
		return cell.textContent ?? '';
	};
	it('says "Rolled back" in the strip where the rollback is fresh, "Deployed" elsewhere', () => {
		const { container } = render(PromotionLane, { props: { lane: lane(), hrefFor: (n: { env: string }) => '/' + n.env, reserve: true, rolledBack: (n: { env: string }) => n.env === 'prod' } as never });
		expect(words(container, 'prod')).toMatch(/Rolled back/);
		expect(words(container, 'prod')).not.toMatch(/Deployed/);
		expect(words(container, 'staging')).toMatch(/Deployed/);
	});
	it('says "Deployed" when no place is reported rolled back (rollback older than 24h)', () => {
		const { container } = render(PromotionLane, { props: { lane: lane(), hrefFor: () => '/x', reserve: true, rolledBack: () => false } as never });
		expect(words(container, 'prod')).toMatch(/Deployed/);
		expect(words(container, 'prod')).not.toMatch(/Rolled back/);
	});
});

describe('PromotionLane: the rolled-back place draws the rollback mark, not the healthy dot', () => {
	it('sites strip marks prod rolledBack and staging done', () => {
		const { container } = render(PromotionLane, { props: { lane: lane(), hrefFor: (n: { env: string }) => '/' + n.env, reserve: true, sites: true, film: true, rolledBack: (n: { env: string }) => n.env === 'prod' } as never });
		const kinds = (t: string) => container.querySelector(`[data-tier="${t}"] svg[data-wave-mark]`)?.getAttribute('data-kinds');
		expect(kinds('prod')).toBe('rolledBack');
		expect(kinds('staging')).toBe('done');
	});
});
