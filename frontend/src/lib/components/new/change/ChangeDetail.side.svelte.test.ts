import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import ChangeDetail from './ChangeDetail.svelte';
import { changes } from '../data';
import { hueInk } from '$lib/view-models/state-tone';

/** r5 sidebars (Luka 2026-11-30: the change page's side cards were good): History is the main object; a FLUID side column (marked
 *  data-layout="aside-fluid") holds the Summary, what holds the change, and the commits only when there is more than one. */
describe('ChangeDetail side column', () => {
	const list = () => (changes('incident') as unknown as { items: { title: string }[] }).items;
	const nav = () => list().find((x) => x.title === 'Improve accessibility of nav menu')!;
	it('marks the History + side split as a fluid aside and keeps the Summary in it, and its lean option', () => {
		const { container } = render(ChangeDetail, { props: { change: nav(), scenario: 'incident' } as never });
		const split = container.querySelector('[data-layout="aside-fluid"]');
		expect(split).not.toBeNull();
		expect(split!.getAttribute('data-layout-reason')).toBeTruthy();
		const aside = split!.querySelector('aside');
		expect(aside?.textContent).toContain('Summary');
		/* default = main's Summary (Luka liked it); ?opt=lean (AD r5, needs his OK) drops the two counts the strip already draws */
		expect(aside?.querySelector('[data-summary-places]')).not.toBeNull();
		const lean = render(ChangeDetail, { props: { change: nav(), scenario: 'incident', lean: true } as never }).container;
		expect(lean.querySelector('aside [data-summary-places]')).toBeNull();
	});
	it('inks "failing" in the production row like the places count, with a neutral separator', () => {
		const { container } = render(ChangeDetail, { props: { change: nav(), scenario: 'incident' } as never });
		const f = container.querySelector('[data-failing]');
		expect(f?.textContent).toBe('failing');
		for (const cls of hueInk('danger').split(' ')) expect(f?.className).toContain(cls);
		const spans = [...f!.parentElement!.children].map((e) => e.textContent);
		expect(spans[1]).toBe(' · ');
	});
	/* changes-r6 (Luka 2026-12-03 "missing stuff"): the Change card is back for one commit: the sha, the file count and the checks line live only there */
	it('draws the Change card for every change with a commit, a one-commit change included, and its diffstat only there', () => {
		let one = 0;
		for (const change of list()) {
			const { container, unmount } = render(ChangeDetail, { props: { change, scenario: 'incident' } as never });
			const rows = container.querySelectorAll('[data-commit]').length;
			if (rows === 1) one++;
			expect(container.querySelector('[data-diff-stat]')).toBeNull();
			unmount();
		}
		expect(one).toBeGreaterThan(0);
	}, 60_000);
});
