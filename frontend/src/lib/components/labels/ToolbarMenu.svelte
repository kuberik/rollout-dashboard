<svelte:options runes={true} />

<script lang="ts">
	/**
	 * TOOLBAR MENU (label-grouping, 2026-12-12). ROLE: the one small dropdown that sits in a list page's toolbar row: a 32px ghost button
	 * (icon + one word + chevron) that opens a role=menu of items. Lifted out of RolloutsR6.svelte's sort menu (`.vt` button, `.sm` panel,
	 * `.si` item) with the same geometry and colours, so the sort looks exactly as before and the Group and Label menus are the same
	 * object, not a second dropdown. Why no existing component fits: OverflowMenu is a kebab of actions with no checked state and no
	 * toolbar button; nothing else in the product is a toolbar menu.
	 * Behaviour added over the old inline one: arrow keys move between items, Esc closes and returns focus to the button, a keyboard open
	 * focuses the first item, click-away closes. Items are the caller's: `<button role="menuitemradio|menuitemcheckbox" class="si">` with
	 * an optional `<span class="sc">` check slot (styles are global inside `.tm-m`). Phone (< 640): the word hides (icon only, the
	 * accessible name stays), targets are 44px.
	 */
	import { tick, type Component, type Snippet } from 'svelte';
	import { ChevronDownOutline } from 'flowbite-svelte-icons';
	type Props = {
		/** the visible word beside the icon ("Group", "Group: team", "State"); '' = icon only */
		text?: string;
		/** the button's accessible name (the word is hidden on a phone) */
		ariaLabel: string;
		title?: string;
		/** the menu's accessible name */
		menuLabel: string;
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		icon: Component<any>;
		/** something other than the default is chosen: the button reads as set (the selected-chip look) */
		active?: boolean;
		/** keep the word on a phone (a control that has a row of its own); default: icon only */
		phoneWord?: boolean;
		/** something is picked but the button should not shout it (the bar already shows the token): ink darkens, no fill, no border */
		subtle?: boolean;
		/** from sm up the button has a fixed width and its word truncates, so a word that changes ("Group" -> "Group: team") never moves the toolbar (R1-DES-11) */
		fixedWidth?: boolean;
		/** the menu hangs from the button's right (default) or left edge */
		align?: 'left' | 'right';
		/** children get `close` */
		children: Snippet<[() => void]>;
		class?: string;
		[k: `data-${string}`]: string | boolean | undefined;
	};
	let { text = '', ariaLabel, title, menuLabel, icon: Icon, active = false, subtle = false, fixedWidth = false, phoneWord = false, align = 'right', children, class: className = '', ...rest }: Props = $props();
	let open = $state(false);
	let root = $state<HTMLElement | null>(null);
	let btn = $state<HTMLButtonElement | null>(null);
	let menu = $state<HTMLElement | null>(null);
	const close = () => { open = false; };
	$effect(() => {
		if (!open) return;
		const away = (e: Event) => { if (!root?.contains(e.target as Node)) open = false; };
		const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); open = false; btn?.focus(); } };
		document.addEventListener('pointerdown', away);
		document.addEventListener('keydown', esc, true);
		return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc, true); };
	});
	/* R1-DES-1: the panel never leaves the screen. It hangs from the button's edge, then is nudged so both of its edges sit inside the viewport (8px gutters);
	   its own max-width is the viewport minus 16, so a nudge always suffices (tested at 320 and 390). */
	let dx = $state(0);
	async function place() {
		dx = 0;
		await tick();
		if (!menu) return;
		const r = menu.getBoundingClientRect();
		const vw = document.documentElement.clientWidth;
		dx = r.left < 8 ? 8 - r.left : r.right > vw - 8 ? vw - 8 - r.right : 0;
	}
	$effect(() => {
		if (!open) return;
		void place();
		const on = () => void place();
		addEventListener('resize', on);
		return () => removeEventListener('resize', on);
	});
	const items = () => [...(menu?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
	async function toggle(e: MouseEvent) {
		open = !open;
		/* a keyboard press (detail 0) lands on the first item; a pointer press lands on the menu itself, so the arrows, Home/End and Esc work the same
		   (R1-UX-14) without a focus ring on an item nobody chose */
		if (open) { await tick(); if (e.detail === 0) (items().find((i) => i.getAttribute('aria-checked') === 'true') ?? items()[0])?.focus(); else menu?.focus({ preventScroll: true }); }
	}
	function onkey(e: KeyboardEvent) {
		const i = items();
		const at = i.indexOf(document.activeElement as HTMLElement);
		if (e.key === 'ArrowDown') { e.preventDefault(); i[(at + 1) % i.length]?.focus(); }
		else if (e.key === 'ArrowUp') { e.preventDefault(); i[(at - 1 + i.length) % i.length]?.focus(); }
		else if (e.key === 'Home') { e.preventDefault(); i[0]?.focus(); }
		else if (e.key === 'End') { e.preventDefault(); i[i.length - 1]?.focus(); }
		else if (e.key === 'Tab') open = false;
	}
</script>

<div class="tm {className}" bind:this={root} {...rest}>
	<button bind:this={btn} type="button" class="tm-b" class:tm-on={active} class:tm-sub={subtle} class:tm-fw={fixedWidth} class:tm-pw={phoneWord} aria-haspopup="menu" aria-expanded={open} {title} aria-label={ariaLabel} data-menu-btn onclick={toggle}>
		<Icon class="vi" size="sm" aria-hidden="true" />{#if text}<span class="sl"><span class="stx">{text}</span><ChevronDownOutline class="vi" size="sm" aria-hidden="true" /></span>{/if}
	</button>
	{#if open}<!-- svelte-ignore a11y_interactive_supports_focus --><div bind:this={menu} class="tm-m" class:tm-left={align === 'left'} style:transform={dx ? `translateX(${dx}px)` : undefined} tabindex="-1" role="menu" aria-label={menuLabel} onkeydown={onkey}>{@render children(close)}</div>{/if}
</div>

<style>
	.tm { position: relative; }
	.tm-b { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 6px; border: 1px solid transparent; background: transparent; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); white-space: nowrap; cursor: pointer; }
	.tm-b:hover { background: var(--k-hover); }
	.tm-b[aria-expanded='true'] { background: var(--k-hover); }
	.tm-b.tm-on { background: var(--k-surface); border-color: var(--k-line-strong); color: var(--k-fg); }
	.tm-b.tm-sub { color: var(--k-fg); }
	.tm-b.tm-sub :global(.vi) { color: var(--k-fg-muted); }
	.tm-b :global(.vi) { width: 16px; height: 16px; color: var(--k-fg-subtle); flex: none; }
	.tm-b:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
	.stx { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
	.sl { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
	@media (min-width: 640px) { .tm-fw { width: 9.5rem; } .tm-fw .sl { flex: 1; justify-content: space-between; overflow: hidden; } .tm-fw .sl :global(.vi) { flex: none; } }
	.tm-m { position: absolute; right: 0; top: calc(100% + 4px); z-index: 20; min-width: 10rem; max-width: min(20rem, calc(100vw - 32px)); max-height: min(60vh, 28rem); overflow-y: auto; padding: 4px; border-radius: 8px; background: var(--k-surface); border: 1px solid var(--k-line-strong); box-shadow: 0 8px 24px rgb(0 0 0 / 0.16); display: flex; flex-direction: column; }
	.tm-m:focus { outline: none; }
	.tm-m.tm-left { right: auto; left: 0; }
	.tm-m :global(.si) { display: flex; width: 100%; box-sizing: border-box; align-items: center; gap: 8px; min-height: 32px; padding: 0 12px 0 4px; border: 0; border-radius: 6px; background: transparent; font-size: 13px; line-height: 20px; color: var(--k-fg); text-align: left; cursor: pointer; }
	.tm-m :global(.si:hover), .tm-m :global(.si:focus-visible) { background: var(--k-hover); outline: none; }
	.tm-m :global(.sc) { display: inline-flex; width: 16px; justify-content: center; flex: none; }
	@media (max-width: 639.98px) {
		.tm-b { height: 44px; }
		.tm-b:not(.tm-pw) .sl { display: none; }
		.tm-m :global(.si) { min-height: 44px; }
	}
</style>
