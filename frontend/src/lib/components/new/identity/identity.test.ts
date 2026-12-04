import { describe, expect, it } from 'vitest';
import { bareCommitTitle, changeRef, prFromCommitTitle, repoDiffers, repoPath } from './identity';

describe('identity: one spelling per object', () => {
	it('a PR is #N, sans, linked to the PR', () => {
		expect(changeRef({ prNumber: 108, prHref: 'https://github.com/o/r/pull/108' })).toEqual({ label: '#108', href: 'https://github.com/o/r/pull/108', kind: 'pr' });
		expect(changeRef({ ref: '#108', repo: 'exampleco/checkout-api' })).toEqual({ label: '#108', href: 'https://github.com/exampleco/checkout-api/pull/108', kind: 'pr' });
		expect(changeRef({ ref: 'checkout-api#108', repo: 'github.com/exampleco/checkout-api' })?.label).toBe('#108');
	});
	it('a direct commit is its short sha, linked to the commit; a PR wins over a sha', () => {
		expect(changeRef({ ref: '6295cafa5c7d038e2f82273ed4020cb2b5fc8f7f', repo: 'exampleco/billing-edge' })).toEqual({ label: '6295caf', href: 'https://github.com/exampleco/billing-edge/commit/6295cafa5c7d038e2f82273ed4020cb2b5fc8f7f', kind: 'sha' });
		expect(changeRef({ prNumber: 3, sha: 'abcdef1234' })?.kind).toBe('pr');
	});
	it('nothing to print is null, never an invented ref', () => {
		expect(changeRef({ ref: 'main' })).toBeNull();
		expect(changeRef({})).toBeNull();
	});
	it('the repo shows only where it differs from the app', () => {
		expect(repoDiffers('checkout-api', 'exampleco/checkout-api')).toBe(false);
		expect(repoDiffers('telemetry-worker', 'exampleco/platform-telemetry')).toBe(true);
		expect(repoPath('https://github.com/a/b/pull/1')).toBe('a/b');
		expect(repoPath('billing-edge')).toBeNull();
	});
	it('a squash title carries its PR once', () => {
		expect(prFromCommitTitle('Fix totals (#109)')).toBe(109);
		expect(bareCommitTitle('Fix totals (#109)')).toBe('Fix totals');
		expect(prFromCommitTitle('Fix totals')).toBeNull();
	});
});
