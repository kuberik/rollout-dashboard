import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/svelte';
import PromotionLane from './PromotionLane.svelte';
import { laneOf } from './new/Footprint.svelte';

/** app page ?opt=film r5 (Luka 2026-12-04): the strip says the ledger's word for the same place, and draws one mark per state family
 *  with its count, never one mark per wave standing for several places. */
const place = (tier: string, env: string, over: Record<string, unknown> = {}) => ({ env, label: env, tier, state: 'healthy', href: `/${env}`, version: 'aaa', onNewest: false, onBuild: true, currency: 'behind', ...over });
const lane = () =>
	laneOf(
		{ app: 'shipping-api', newest: 'bbb', placeList: [place('dev', 'dev', { version: 'bbb', onNewest: true, currency: 'newest' }), place('prod', 'prod-us-east-1', { wave: 1 }), place('prod', 'prod-eu-west-1', { wave: 2 }), place('prod', 'prod-us-east-2', { wave: 2 }), place('prod', 'prod-ap-southeast-2', { wave: 3 }), place('prod', 'prod-eu-central-1', { wave: 3 })] } as never,
		{ apps: [] } as never,
		[{ t: 1, app: 'shipping-api', sha: 'bbb' }] as never
	).lane;
/* the ledger: every place Healthy, ap-southeast-2 waits on an approval */
const ledger = (n: { env: string }) => (n.env === 'prod-ap-southeast-2' ? { word: 'Waiting', mark: 'approval' as const, recovered: false } : { word: 'Healthy', mark: 'done' as const, recovered: false });

describe('PromotionLane `ledger` (app page film r5)', () => {
	it('prod draws one mark per family with its count, and the word most of its places say', () => {
		const { container } = render(PromotionLane, { props: { lane: lane(), hrefFor: (n: { env: string }) => '/' + n.env, words: true, sites: true, reserve: true, ledger } as never });
		const prod = container.querySelector('[data-tier="prod"]')!;
		const fams = [...prod.querySelectorAll('[data-env-tally]')].map((e) => `${e.getAttribute('data-env-tally')}:${e.getAttribute('data-env-tally-count')}`);
		expect(fams).toEqual(['done:4', 'approval:1']);
		expect(prod.querySelectorAll('[data-stage-row]').length).toBe(0); // no per-wave marks
		const word = prod.querySelector('.env-word')!;
		expect(word.textContent?.trim()).toBe('Healthy');
		/* the word stands with the family it names */
		expect(word.closest('[data-env-tally]')?.getAttribute('data-env-tally')).toBe('done');
		expect([...prod.querySelectorAll('.env-word')].map((e) => e.textContent?.trim())).toEqual(['Healthy']);
	});
	it('the word sits inside its family; the widest word is held by an aria-hidden copy, never a gap before the next family (r5 nit)', () => {
		const { container } = render(PromotionLane, { props: { lane: lane(), hrefFor: (n: { env: string }) => '/' + n.env, words: true, sites: true, reserve: true, ledger } as never });
		const prod = container.querySelector('[data-tier="prod"]')!;
		const real = prod.querySelector('.env-tally-row:not(.env-tally-ghost)')!;
		/* the visible row's word is the plain word, no reserved slot between it and the next family */
		expect(real.querySelector('.env-word-slot')).toBeNull();
		expect(real.querySelector('.env-word')?.textContent?.trim()).toBe('Healthy');
		const ghost = prod.querySelector('.env-tally-ghost')!;
		expect(ghost.getAttribute('aria-hidden')).toBe('true');
		expect(ghost.querySelectorAll('[data-env-tally]').length).toBe(0); // families are counted once
		expect([...ghost.querySelectorAll('.env-word-ghost')].map((e) => e.textContent)).toContain('Rolled back');
	});
	it('a single place reads the ledger word, no count and no lag', () => {
		const { container } = render(PromotionLane, { props: { lane: lane(), hrefFor: (n: { env: string }) => '/' + n.env, words: true, sites: true, reserve: true, ledger } as never });
		const dev = container.querySelector('[data-tier="dev"]')!;
		expect(dev.querySelector('.env-tally-n')).toBeNull();
		expect(dev.querySelector('.env-word')?.textContent?.trim()).toBe('Healthy');
		expect(dev.querySelector('.env-fact')).toBeNull();
	});
	it('without `ledger` the strip is untouched (per-wave marks, no tally)', () => {
		const { container } = render(PromotionLane, { props: { lane: lane(), hrefFor: (n: { env: string }) => '/' + n.env, words: true, sites: true, reserve: true } as never });
		expect(container.querySelectorAll('[data-env-tally]').length).toBe(0);
		expect(container.querySelector('[data-tier="prod"]')!.querySelectorAll('[data-stage-row]').length).toBeGreaterThan(0);
	});
	it('an approval draws the ledger\'s person glyph (StatusMark approval), never a disc (Luka 2026-12-04: one drawing everywhere)', () => {
		const { container } = render(PromotionLane, { props: { lane: lane(), hrefFor: (n: { env: string }) => '/' + n.env, words: true, sites: true, reserve: true, ledger } as never });
		const fam = container.querySelector('[data-tier="prod"] [data-env-tally="approval"]')!;
		expect(fam.querySelector('[data-approval-glyph]')).not.toBeNull();
		expect(fam.querySelector('.sm-ask')).not.toBeNull();
		expect(fam.querySelector('svg[data-wave-mark]')).toBeNull();
		/* yours: the same glyph with the viewer's ring, still no disc */
		const mine = (n: { env: string }) => (n.env === 'prod-ap-southeast-2' ? { word: 'Waiting', mark: 'approval-yours' as const, recovered: false } : ledger(n));
		const r2 = render(PromotionLane, { props: { lane: lane(), hrefFor: (n: { env: string }) => '/' + n.env, words: true, sites: true, reserve: true, ledger: mine } as never });
		const fam2 = r2.container.querySelector('[data-tier="prod"] [data-env-tally="approval-yours"]')!;
		expect(fam2.querySelector('.sm-ask-yours')).not.toBeNull();
		expect(fam2.querySelector('svg[data-wave-mark]')).toBeNull();
	});
	it('every state family draws the ledger\'s own mark: a failure is the "!" StatusMark, never a disc (AD r4 B2)', () => {
		const failing = (n: { env: string }) => (n.env === 'prod-eu-west-1' ? { word: 'Failing', mark: 'failed' as const, recovered: false } : ledger(n));
		const { container } = render(PromotionLane, { props: { lane: lane(), hrefFor: (n: { env: string }) => '/' + n.env, words: true, sites: true, reserve: true, ledger: failing } as never });
		const fam = container.querySelector('[data-tier="prod"] [data-env-tally="failed"]')!;
		expect(fam.querySelector('[data-ledger-mark="failed"]')).not.toBeNull();
		expect(fam.querySelector('svg[data-wave-mark]')).toBeNull();
		/* healthy is the ledger's own 5px rest dot (AD r5 N1), not WaveMark's 10px disc */
		expect(container.querySelector('[data-tier="prod"] [data-env-tally="done"] [data-ledger-mark="done"] .lm-ok')).not.toBeNull();
		expect(container.querySelector('[data-tier="prod"] [data-env-tally="done"] svg[data-wave-mark]')).toBeNull();
	});
});
