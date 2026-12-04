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
