import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import ChangeDetail from './ChangeDetail.svelte';
import { changes } from '../data';

/** changes-r6 `?opt=film` (needs Luka's OK): the App overview's title row (build + state pill), a strip whose boxes say their state word with
 *  the places count at its edge, the Summary without the strip's counts, one-line History rows. The default page is unchanged. */
describe('ChangeDetail ?opt=film', () => {
	const list = () => (changes('incident') as unknown as { items: { title: string; apps: string[] }[] }).items;
	const pick = () => list().find((x) => x.title === 'Improve accessibility of nav menu')!;
	it('film: build and one state pill in the title row, words in the strip, the count once, History one-line', () => {
		const c = render(ChangeDetail, { props: { change: pick(), scenario: 'incident', film: true } as never }).container;
		const row = c.querySelector('[data-film-build-row]');
		expect(row).not.toBeNull();
		expect(c.querySelector('[data-head-build]')).toBeNull();
		expect(c.querySelector('[data-strip-variant="film"]')).not.toBeNull();
		expect(c.querySelectorAll('[data-change-strip] .env-word').length).toBeGreaterThan(0);
		expect(c.querySelector('[data-strip-rollup]')!.textContent).toMatch(/of \d+ place/);
		expect(c.querySelector('aside [data-summary-places]')).toBeNull();
		expect(c.querySelector('.cdh--film')).not.toBeNull();
		/* AD r6: no per-row "Rollout ›" (the event links it), no Summary row without a figure */
		expect([...c.querySelectorAll('[data-ev-link]')].every((a) => a.getAttribute('target') === '_blank')).toBe(true);
		expect([...c.querySelectorAll('aside [data-pending]')].length).toBe(0);
	});
	it('film: a one-commit change carries its sha and size in the header, not a card row repeating the title', () => {
		for (const change of list()) {
			const { container: c, unmount } = render(ChangeDetail, { props: { change, scenario: 'incident', film: true } as never });
			if (c.querySelector('[data-film-commit]')) expect(c.querySelectorAll('[data-commit]').length).toBe(0);
			unmount();
		}
	}, 60_000);
	it('default: none of it', () => {
		const c = render(ChangeDetail, { props: { change: pick(), scenario: 'incident' } as never }).container;
		expect(c.querySelector('[data-film-build-row]')).toBeNull();
		expect(c.querySelector('[data-strip-variant="film"]')).toBeNull();
		expect(c.querySelector('[data-strip-rollup]')).toBeNull();
		expect(c.querySelector('aside [data-summary-places]')).not.toBeNull();
		expect(c.querySelector('.cdh--film')).toBeNull();
	});
	it('never shows a held or failing change as deployed in the pill', () => {
		for (const change of list()) {
			const { container, unmount } = render(ChangeDetail, { props: { change, scenario: 'incident', film: true } as never });
			const chip = container.querySelector('[data-film-build-row]')?.textContent?.toLowerCase() ?? '';
			const words = [...container.querySelectorAll('[data-change-strip] .env-word')].map((e) => e.textContent ?? '');
			if (words.some((w) => /Held|Failing|Waiting/.test(w))) expect(chip).not.toContain('deployed');
			unmount();
		}
	}, 60_000);
});
