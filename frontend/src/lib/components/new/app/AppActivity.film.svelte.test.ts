import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import AppActivity from './AppActivity.svelte';

/** ?opt=film r5b (FILM-BAR §5c "the same size at 10 or 1,000 deploys"): Recent activity is capped at `limit` rows and links to the app's
 *  whole feed, so the card keeps one size at any volume. */
const rollout = (name: string, ns: string, n: number) => ({
	metadata: { name, namespace: ns },
	status: {
		history: Array.from({ length: n }, (_, i) => ({
			version: { tag: `1.${n - i}.0`, version: `1.${n - i}.0` },
			timestamp: new Date(Date.now() - (i + 1) * 60_000).toISOString(),
			bakeStatus: 'Succeeded'
		}))
	}
});

describe('AppActivity film: fixed size at any volume', () => {
	for (const n of [3, 400]) {
		it(`${n} deploys: at most 6 rows and one "All activity" link to the app's feed`, () => {
			const { container } = render(AppActivity, { props: { film: true, limit: 6, rollouts: [rollout('atlas', 'atlas-dev', n)] as never, allHref: '/activity?app=atlas' } });
			const rows = container.querySelectorAll('[data-activity-film] > li');
			expect(rows.length).toBe(Math.min(n, 6));
			const all = container.querySelectorAll<HTMLAnchorElement>('[data-activity-all]');
			expect(all.length).toBe(1);
			expect(all[0].getAttribute('href')).toBe('/activity?app=atlas');
			expect(all[0].textContent?.trim()).toBe('All activity');
		});
	}
});

describe('AppActivity film: the newest events include the live ones (r5b AD B1)', () => {
	it('a failing deploy is the top row, with the failed mark and a neutral verb', () => {
		const r = rollout('atlas', 'atlas-staging', 3);
		(r.status.history[0] as { bakeStatus: string }).bakeStatus = 'Failed';
		const { container } = render(AppActivity, { props: { film: true, limit: 6, rollouts: [r] as never } });
		const top = container.querySelector('[data-activity-film] > li')!;
		expect(top.getAttribute('data-tone')).toBe('failed');
		expect(top.textContent).toContain('1.2.0');
		expect(top.textContent).toContain('1.3.0');
		expect(top.querySelector('.fr-v')?.textContent).toBe('Failed');
	});
});
