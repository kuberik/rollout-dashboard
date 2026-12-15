import { describe, expect, it, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/svelte';
import LabelControl from './LabelControl.svelte';
import type { LabelKey } from '$lib/labels/labels';

const universe: LabelKey[] = [
	{ key: 'team', rows: 5, values: [{ value: 'payments', rows: 3 }, { value: 'search', rows: 2 }] },
	{ key: 'tier', rows: 5, values: [{ value: 'backend', rows: 5 }] }
];
const tick = () => new Promise((r) => setTimeout(r, 20));

describe('LabelControl', () => {
	it('draws nothing when no rollout carries a visible label', () => {
		const { container } = render(LabelControl, { universe: [], ongroup: () => {}, ontoggle: () => {} });
		expect(container.querySelector('[data-label-control]')).toBeNull();
	});
	it('Group is absent without ongroup, Label absent without ontoggle (filter-only / group-only)', () => {
		const a = render(LabelControl, { universe, ontoggle: () => {} });
		expect(a.container.querySelector('[data-label-group-menu]')).toBeNull();
		expect(a.container.querySelector('[data-label-filter]')).not.toBeNull();
		a.unmount();
		const b = render(LabelControl, { universe, ongroup: () => {} });
		expect(b.container.querySelector('[data-label-filter]')).toBeNull();
		expect(b.container.querySelector('[data-label-group-menu]')).not.toBeNull();
	});
	it('Group: radios None + every key; picking one reports it and closes; Esc returns focus to the button', async () => {
		const ongroup = vi.fn();
		const { container } = render(LabelControl, { universe, ongroup, groupBy: 'team' });
		const btn = container.querySelector<HTMLButtonElement>('[data-label-group-menu] button')!;
		expect(btn.textContent).toContain('Group: team');
		await fireEvent.click(btn);
		const radios = [...document.querySelectorAll('[role="menuitemradio"]')];
		expect(radios.map((r) => r.textContent?.trim())).toEqual(['None', 'team', 'tier']);
		expect(radios[1]!.getAttribute('aria-checked')).toBe('true');
		await fireEvent.click(radios[2]!);
		expect(ongroup).toHaveBeenCalledWith('tier');
		expect(document.querySelector('[role="menu"]')).toBeNull();
		await fireEvent.click(btn);
		await fireEvent.keyDown(document.querySelector('[role="menu"]')!, { key: 'Escape' });
		await fireEvent.keyDown(document, { key: 'Escape' });
		await tick();
		expect(document.querySelector('[role="menu"]')).toBeNull();
		expect(document.activeElement).toBe(btn);
	});
	it('Label: checkboxes per value with counts; ticking reports (key, value); the button stays one word', async () => {
		const ontoggle = vi.fn();
		const { container } = render(LabelControl, { universe, ontoggle, clauses: [{ key: 'team', op: 'is', values: ['payments'] }] });
		const btn = container.querySelector<HTMLButtonElement>('[data-label-filter] button')!;
		expect(btn.textContent?.trim()).toBe('Label');
		await fireEvent.click(btn);
		const boxes = [...document.querySelectorAll('[role="menuitemcheckbox"]')];
		expect(boxes).toHaveLength(3);
		expect(boxes[0]!.getAttribute('aria-checked')).toBe('true');
		expect(boxes[0]!.getAttribute('aria-label')).toBe('team payments, 3 rollouts');
		await fireEvent.click(boxes[1]!);
		expect(ontoggle).toHaveBeenCalledWith('team', 'search');
		expect(document.querySelector('[role="menu"]')).not.toBeNull();
	});
	it('a NOT clause draws its values as excluded, never ticked (R1-QA-6)', async () => {
		const { container } = render(LabelControl, { universe, ontoggle: vi.fn(), clauses: [{ key: 'team', op: 'not', values: ['payments'] }] });
		await fireEvent.click(container.querySelector<HTMLButtonElement>('[data-label-filter] button')!);
		const first = document.querySelector('[data-label-value="team=payments"]')!;
		expect(first.getAttribute('aria-checked')).toBe('false');
		expect(first.getAttribute('data-excluded')).toBe('true');
		expect(first.getAttribute('aria-label')).toBe('team payments, excluded, 3 rollouts');
		expect(document.querySelectorAll('[role="menuitemcheckbox"][aria-checked="true"]')).toHaveLength(0);
	});
	it('Tab in an open menu returns focus to the button before it closes (R3-QA-2)', async () => {
		const { container } = render(LabelControl, { universe, ontoggle: () => {} });
		const btn = container.querySelector<HTMLButtonElement>('[data-label-filter] button')!;
		await fireEvent.click(btn);
		const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
		menu.querySelector<HTMLElement>('[role="menuitemcheckbox"]')!.focus();
		await fireEvent.keyDown(menu, { key: 'Tab' });
		await tick();
		expect(document.querySelector('[role="menu"]')).toBeNull();
		expect(document.activeElement).toBe(btn);
	});
});
