import { describe, expect, it, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/svelte';
import * as D from '../data';
import StrandRow from '../StrandRow.svelte';
import { strandRow, rolloutsPage } from '../rollouts-page';

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/rollouts'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidateAll: vi.fn(), pushState: vi.fn(), replaceState: vi.fn(), beforeNavigate: vi.fn(), afterNavigate: vi.fn() }));

/* r5 rollouts lane: the row leads with its change; several changes say how many and list all of them in place */
describe('StrandRow as a change row', () => {
	const rows = D.rollouts('incident').rows.map((r) => strandRow(r, 'incident'));
	it('the row link is the change title and names the app and place', () => {
		const sr = rows.find((r) => r.change?.title)!;
		const { container } = render(StrandRow, { row: sr });
		const a = container.querySelector('a.tap-link')!;
		expect(a.textContent).toBe(sr.change!.title);
		expect(a.getAttribute('aria-label')).toContain(sr.app);
	});
	it('"N changes" opens the list of every change with its ref and person; one change has no control', async () => {
		const multi = rows.find((r) => (r.change?.items.length ?? 0) > 1)!;
		const { container } = render(StrandRow, { row: multi, rich: true });
		const btn = container.querySelector('[data-change-count]') as HTMLButtonElement;
		expect(btn.textContent).toContain(`${multi.change!.n} changes`);
		expect(btn.getAttribute('aria-expanded')).toBe('false');
		expect(container.querySelector('[data-change-list]')).toBeNull();
		await fireEvent.click(btn);
		expect(btn.getAttribute('aria-expanded')).toBe('true');
		const items = container.querySelectorAll('[data-change-list] li');
		expect(items).toHaveLength(multi.change!.items.length);
		expect(items[0].textContent).toContain(multi.change!.items[0].ref);
		const single = rows.find((r) => r.change?.items.length === 1)!;
		const s = render(StrandRow, { row: single });
		expect(s.container.querySelector('[data-change-count]')).toBeNull();
	});
	it('the title keeps the first slot (one x in every row); the count follows it', () => {
		const multi = rows.find((r) => (r.change?.items.length ?? 0) > 1)!;
		const { container } = render(StrandRow, { row: multi });
		const kids = Array.from(container.querySelector('[data-row-change]')!.children);
		expect(kids[0].matches('a.tap-link')).toBe(true);
		expect(kids.findIndex((k) => k.hasAttribute('data-change-count'))).toBeGreaterThan(0);
	});
	it('an At rest row is a place: it leads with the app, never repeats a change title', () => {
		const rest = rolloutsPage('incident').rest[0];
		const { container } = render(StrandRow, { rest });
		expect(container.querySelector('a.tap-link')!.textContent).toBe(rest.app);
		expect(container.querySelector('[data-change-count]')).toBeNull();
	});
});
