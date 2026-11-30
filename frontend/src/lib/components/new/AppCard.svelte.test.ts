import { describe, expect, test } from 'vitest';
import { render } from '@testing-library/svelte';
import AppCard, { cardEnvs, cardWord } from './AppCard.svelte';
import type { Lane, LaneNode, NodeState, Tier } from '$lib/view-models/promotion-lanes';

/** ship lane "apps" (2026-11-30): the Apps card says ONE word for the app, from the same lane its strip draws; held is never Deployed */
const node = (tier: Tier, env: string, state: NodeState, card: Record<string, unknown> = {}): LaneNode =>
	({ tier, env, state, behind: 0, card: { ns: env, name: 'a', href: `/rollouts/c/${env}/a`, heldCause: null, ...card } }) as unknown as LaneNode;
const lane = (stages: LaneNode[], prod: LaneNode[]): Lane => {
	const byTier: Lane['byTier'] = {};
	for (const n of [...stages, ...prod]) (byTier[n.tier] ??= []).push(n);
	return { app: 'a', byTier, stages, prod, state: 'newest', lead: null };
};
const no = () => false;
const href = (n: LaneNode) => (n.card as unknown as { href: string }).href;

describe('AppCard word', () => {
	test('a held place outranks every healthy one: Held, never Deployed', () => {
		expect(cardWord(lane([node('dev', 'dev', 'newest'), node('staging', 'staging', 'held', { heldCause: 'rule' })], [node('prod', 'prod', 'newest')]), no).word).toBe('Held');
	});
	test('an approval a person must give says Waiting', () => {
		expect(cardWord(lane([node('dev', 'dev', 'held', { heldCause: 'person' })], []), no)).toMatchObject({ word: 'Waiting', state: 'approval' });
	});
	test('a failure says Failing, and Failed once its checks recovered', () => {
		const l = lane([node('dev', 'dev', 'newest')], [node('prod', 'prod-eu', 'failed')]);
		expect(cardWord(l, no).word).toBe('Failing');
		expect(cardWord(l, () => true).word).toBe('Failed');
	});
	test('all healthy says Deployed; behind is still Deployed', () => {
		expect(cardWord(lane([node('dev', 'dev', 'behind')], [node('prod', 'prod', 'newest')]), no).word).toBe('Deployed');
	});
});

describe('AppCard strip', () => {
	test('one environment per tier in promotion order, one mark per prod site', () => {
		const envs = cardEnvs(lane([node('dev', 'dev', 'newest'), node('staging', 'staging', 'held', { heldCause: 'rule' })], [node('prod', 'prod-us', 'newest'), node('prod', 'prod-eu', 'checking')]), no, href);
		expect(envs.map((e) => e.label)).toEqual(['dev', 'staging', 'prod']);
		expect(envs[1].sites.map((s) => s.state)).toEqual(['held']);
		expect(envs[2].sites.map((s) => s.state).sort()).toEqual(['checking', 'done']);
	});
	test('the card is one link to the app page carrying the name, the strip and the word', () => {
		const l = lane([node('dev', 'dev', 'newest')], [node('prod', 'prod', 'failed')]);
		const { container } = render(AppCard, { props: { app: 'checkout-api', href: '/apps/checkout-api', envs: cardEnvs(l, no, href), word: cardWord(l, no) } });
		const a = container.querySelector('a[data-app-card]')!;
		expect(a.getAttribute('href')).toBe('/apps/checkout-api');
		expect(a.textContent).toContain('checkout-api');
		expect(container.querySelector('[data-app-card-word]')!.textContent).toBe('Failing');
		expect(container.querySelectorAll('a').length).toBe(1);
	});
});
