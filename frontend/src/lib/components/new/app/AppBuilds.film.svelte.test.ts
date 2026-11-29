import { describe, expect, it } from 'vitest';
import { render, fireEvent } from '@testing-library/svelte';
import AppBuilds from './AppBuilds.svelte';

/** overview-film (builds lane): the build row as the landing film draws it. mark · id · "#PR title" · NEW; the lag and the age live in the
 *  stop's disclosure, never as columns on the row. */
const stop = (build: string, index: number, title: string, pr: number) => ({ key: build, build, title, author: 'Mark Collins', created: null, age: '2h', ageLabel: 'built 2h ago', pr, index, custom: false, places: [], deployTo: [] });
const props = () => ({ stops: [stop('4.46.0', 0, 'Add Apple Pay to checkout', 112), stop('4.45.0', 1, 'Show saved cards first', 108)], places: [], view: () => ({}) as never, onDeploy: () => {} });

describe('AppBuilds build rows (film)', () => {
	it('the newest build no place runs carries the NEW chip after its "#PR title"', () => {
		const { container } = render(AppBuilds, { props: props() });
		const rows = container.querySelectorAll('button.stop');
		expect(rows[0].classList.contains('newest')).toBe(true);
		expect(rows[0].querySelector('.s-ttl')?.textContent).toContain('#112 Add Apple Pay to checkout');
		expect(rows[0].textContent).toMatch(/new/i);
		expect(rows[1].classList.contains('newest')).toBe(false);
		expect(rows[1].textContent).not.toMatch(/\bnew\b/i);
	});
	it('no lag word and no age on the row itself', () => {
		const { container } = render(AppBuilds, { props: props() });
		for (const b of container.querySelectorAll('button.stop')) {
			expect(b.textContent).not.toMatch(/Newest|behind|built 2h ago/);
		}
	});
	it('the disclosure says the age and the lag', async () => {
		const { container } = render(AppBuilds, { props: props() });
		await fireEvent.click(container.querySelectorAll('button.stop')[1]);
		expect(container.querySelector('[data-stop-facts]')?.textContent).toBe('built 2h ago · 1 build behind');
	});
});
