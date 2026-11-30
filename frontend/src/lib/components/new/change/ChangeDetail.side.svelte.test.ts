import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import ChangeDetail from './ChangeDetail.svelte';
import { changes } from '../data';

/** ship-feeds 2026-11-30 (owner: no sidebars): the change page is ONE column with History as its object; the Summary rail card is gone
 *  (its "places running it" is the strip's own count) and a one-commit change draws no second card restating its title. */
describe('ChangeDetail one column', () => {
	const list = () => (changes('incident') as unknown as { items: { title: string }[] }).items;
	it('has no rail and no Summary card', () => {
		const change = list().find((x) => x.title === 'Improve accessibility of nav menu')!;
		const { container } = render(ChangeDetail, { props: { change, scenario: 'incident' } as never });
		expect(container.querySelector('aside')).toBeNull();
		expect(container.querySelector('[data-summary-places]')).toBeNull();
		expect(container.querySelector('.cd-col')).not.toBeNull();
	});
	it('draws the commits card only when there is more than one commit', () => {
		for (const change of list()) {
			const { container, unmount } = render(ChangeDetail, { props: { change, scenario: 'incident' } as never });
			const rows = container.querySelectorAll('[data-commit]').length;
			expect(rows === 0 || rows > 1).toBe(true);
			unmount();
		}
	}, 60_000);
});
