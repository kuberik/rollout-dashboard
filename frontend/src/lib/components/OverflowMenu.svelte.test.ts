import { describe, expect, it, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/svelte';
import { tick } from 'svelte';
import OverflowMenu from './OverflowMenu.svelte';

/* exp/overview-film: the rollout header's "⋯" (and every banner's). Enter/Space open with focus on the first item, arrows move and
   wrap, Escape closes and focus returns to the trigger, a disabled item is skipped. */
const frames = () => new Promise((r) => setTimeout(r, 40));

describe('OverflowMenu keyboard', () => {
	const setup = () => {
		const change = vi.fn();
		const r = render(OverflowMenu, {
			items: [
				{ label: 'Clear pin', key: 'clear-pin', disabled: true },
				{ label: 'Change version', key: 'change-version', onclick: change },
				{ label: 'View on GitHub', key: 'github', href: 'https://github.com/x', external: true }
			]
		});
		const trigger = r.container.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')!;
		return { ...r, trigger, change };
	};
	it('opens closed, then on Enter (a button click) with focus on the first enabled item', async () => {
		const { container, trigger } = setup();
		expect(container.querySelector('[role="menu"]')).toBeNull();
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
		trigger.focus();
		await fireEvent.click(trigger);
		await frames();
		expect(trigger.getAttribute('aria-expanded')).toBe('true');
		expect(document.activeElement?.textContent).toContain('Change version');
	});
	it('arrows move and wrap, skipping the disabled item; Escape closes and returns focus to the trigger', async () => {
		const { container, trigger } = setup();
		trigger.focus();
		await fireEvent.keyDown(trigger, { key: 'ArrowDown' });
		await frames();
		const menu = container.querySelector('[role="menu"]')!;
		await fireEvent.keyDown(menu, { key: 'ArrowDown' });
		expect(document.activeElement?.textContent).toContain('View on GitHub');
		await fireEvent.keyDown(menu, { key: 'ArrowDown' });
		expect(document.activeElement?.textContent).toContain('Change version');
		await fireEvent.keyDown(menu, { key: 'ArrowUp' });
		expect(document.activeElement?.textContent).toContain('View on GitHub');
		await fireEvent.keyDown(menu, { key: 'Escape' });
		await tick();
		expect(container.querySelector('[role="menu"]')).toBeNull();
		expect(document.activeElement).toBe(trigger);
	});
	it('picking an item runs it and closes the menu', async () => {
		const { container, trigger, change } = setup();
		await fireEvent.click(trigger);
		await frames();
		await fireEvent.click(container.querySelector('[data-action="change-version"]')!);
		expect(change).toHaveBeenCalledOnce();
		expect(container.querySelector('[role="menu"]')).toBeNull();
	});
});

/* exp/banner-menu: the panel floats. A popover in the top layer, fixed-positioned: it never joins a host's layout and a host's
   overflow:hidden (the Banner's) cannot clip it. The geometry is pinned in e2e/overflow-menu.test.ts. */
describe('OverflowMenu floats', () => {
	it('renders the panel as a manual popover with fixed positioning, not an absolute child', async () => {
		const r = render(OverflowMenu, { items: [{ label: 'Open rollout', key: 'open', href: '/x' }] });
		await fireEvent.click(r.container.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')!);
		await frames();
		const panel = r.container.querySelector<HTMLElement>('[role="menu"]')!;
		expect(panel.getAttribute('popover')).toBe('manual');
		expect(panel.hasAttribute('data-overflow-panel')).toBe(true);
		expect(panel.style.position).toBe('fixed');
		expect(panel.className).not.toMatch(/\babsolute\b/);
	});
});
