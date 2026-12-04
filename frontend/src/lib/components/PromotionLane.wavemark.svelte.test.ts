const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/x?opt=wavemark'), params: {}, route: { id: null }, status: 200, error: null, data: {}, form: null } }));
vi.mock('$app/state', () => state);
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/svelte';
import PromotionLane from './PromotionLane.svelte';
import { laneOf } from './new/Footprint.svelte';

/* ?opt=wavemark on the rollout Overview's strip: the box's one mark is its most urgent site, so the word beside it is THAT site's word
   (never the current place's own word beside another site's mark), and the count agrees with the sites the picker lists. */
const place = (env: string, tier: string, st: string, extra: Record<string, unknown> = {}) => ({ env, label: env, tier, state: st, href: `/${env}`, version: 'bbb', onNewest: true, onBuild: true, currency: 'newest', ...extra });
const lane = () =>
	laneOf(
		{ app: 'order-router', newest: 'bbb', placeList: [place('staging', 'staging', 'healthy'), place('prod-us-east-1', 'prod', 'deploying'), place('prod-eu-west-1', 'prod', 'healthy'), place('prod-ap-southeast-2', 'prod', 'failed')] } as never,
		{ apps: [] } as never,
		[{ t: 1, app: 'order-router', sha: 'bbb' }] as never
	).lane;
const text = (c: HTMLElement, tier: string) => {
	const cell = c.querySelector(`[data-tier="${tier}"]`)!.cloneNode(true) as HTMLElement;
	cell.querySelectorAll('.env-word-ghost, .env-count-phone').forEach((g) => g.remove());
	return (cell.textContent ?? '').replace(/\s+/g, ' ').trim();
};

describe('PromotionLane ?opt=wavemark: mark, word and count agree', () => {
	it('the prod box draws one mark, says the worst site\'s word and how many sites share it', () => {
		const { container } = render(PromotionLane, { props: { lane: lane(), hrefFor: (n: { env: string }) => '/' + n.env, reserve: true, sites: true, film: true, youAreHere: true, current: { ns: 'x', name: 'y' } } as never });
		const prod = container.querySelector('[data-tier="prod"]')!;
		const marks = [...prod.querySelectorAll('svg[data-wave-mark]')].map((s) => s.getAttribute('data-kinds'));
		expect(marks).toEqual(['failed']);
		const t = text(container, 'prod');
		const sites = prod.querySelectorAll('[data-node-mark]');
		expect(sites).toHaveLength(1);
		/* the mark's kind and the word name the same state */
		const word: Record<string, RegExp> = { failed: /failing|failed/i, deploying: /deploying/i, done: /deployed/i };
		expect(t).toMatch(word[marks[0]!]!);
		const n = (t.match(/(\d+) of (\d+)/) ?? []).slice(1).map(Number);
		expect(n[1]).toBe(3);
		expect(n[0]).toBe(1);
		/* the count names its noun: "1 of 3 failing" */
		expect(t).toMatch(/1 of 3 ?failing/);
	});
});
