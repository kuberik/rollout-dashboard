import { describe, expect, it, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/svelte';
import QueryBar from './QueryBar.svelte';
import type { FacetDef } from './filter-model';

type R = { env: string; labels: Record<string, string> };
const rows: R[] = [{ env: 'prod', labels: { environment: 'blue', team: 'payments' } }, { env: 'dev', labels: { environment: 'green', team: 'search' } }];
const defs: FacetDef<R>[] = [
	{ key: 'env', label: 'Environment', of: (r) => r.env },
	{ key: 'environment', param: 'label.environment', label: 'environment', of: (r) => r.labels.environment ?? '' },
	{ key: 'team', param: 'label.team', label: 'team', of: (r) => r.labels.team ?? '' }
];
const tick = () => new Promise((r) => setTimeout(r, 30));

describe('QueryBar label facets', () => {
	it('R1-UX-5: typing `environment:` opens the LABEL values (blue, green), not the built-in Environment (prod, dev)', async () => {
		const { container } = render(QueryBar<R>, { defs, rows, query: { q: '', clauses: [] }, onchange: vi.fn() });
		const input = container.querySelector<HTMLInputElement>('[data-query-input]')!;
		input.focus();
		input.value = 'environment:';
		input.setSelectionRange(12, 12);
		input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: ':', bubbles: true }));
		await tick();
		const vals = [...container.querySelectorAll('[data-value]')].map((e) => e.getAttribute('data-value'));
		expect(vals.sort()).toEqual(['blue', 'green']);
	});
	it('a label token carries the tag, a built-in one does not', async () => {
		const { container } = render(QueryBar<R>, { defs, rows, query: { q: '', clauses: [{ key: 'team', op: 'is', values: ['payments'] }, { key: 'env', op: 'is', values: ['prod'] }] }, onchange: vi.fn() });
		expect(container.querySelector('[data-token="team"] .qb-tok-tag')).not.toBeNull();
		expect(container.querySelector('[data-token="env"] .qb-tok-tag')).toBeNull();
		expect(container.querySelector('[data-token="team"]')!.getAttribute('aria-label')).toMatch(/^Label team: payments/);
	});

	describe('R5-QA-3: not-applied token keyboard path', () => {
		const na = [{ key: 'tier', prop: 'tier', not: false, vals: 'gold' }];
		const setup = () => {
			const onclearnotapplied = vi.fn();
			const r = render(QueryBar<R>, { defs, rows, query: { q: '', clauses: [] }, onchange: vi.fn(), notApplied: na, onclearnotapplied } as never);
			const input = r.container.querySelector<HTMLInputElement>('[data-query-input]')!;
			input.focus();
			input.setSelectionRange(0, 0);
			return { ...r, input, onclearnotapplied };
		};
		it('Backspace at caret start arms it, a second removes it', async () => {
			const { input, onclearnotapplied } = setup();
			await fireEvent.keyDown(input, { key: 'Backspace' });
			expect(onclearnotapplied).not.toHaveBeenCalled();
			await fireEvent.keyDown(input, { key: 'Backspace' });
			expect(onclearnotapplied).toHaveBeenCalledWith('tier');
		});
		it('ArrowLeft lands on its focusable x, which Backspace removes', async () => {
			const { input, container, onclearnotapplied } = setup();
			await fireEvent.keyDown(input, { key: 'ArrowLeft' });
			const x = container.querySelector<HTMLElement>('[data-token-na="tier"]')!;
			expect(x.tabIndex).toBeGreaterThanOrEqual(0);
			expect(document.activeElement).toBe(x);
			await fireEvent.keyDown(x, { key: 'Backspace' });
			expect(onclearnotapplied).toHaveBeenCalledWith('tier');
		});
		it('ArrowRight from the x returns to the input', async () => {
			const { input, container } = setup();
			await fireEvent.keyDown(input, { key: 'ArrowLeft' });
			await fireEvent.keyDown(container.querySelector<HTMLElement>('[data-token-na="tier"]')!, { key: 'ArrowRight' });
			expect(document.activeElement).toBe(input);
		});
	});
});
