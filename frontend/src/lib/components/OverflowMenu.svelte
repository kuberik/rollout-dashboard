<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE "⋯" MENU (exp/overview-film, 2026-11-29). Role: the actions a surface keeps but does not show as buttons. Extracted from
	 * ActRow's own "⋯" menu (the banners' overflow, the product's only menu) so the rollout Overview header can use the same one, and
	 * given the keyboard a menu owes: Enter/Space or ArrowDown on the trigger open it with focus on the first item, ArrowUp/ArrowDown
	 * move (wrapping), Home/End jump, Escape closes and returns focus to the trigger, Tab closes. Same look as before: a 160px panel,
	 * 44px rows, `border-line` on `bg-surface`, right-aligned under the trigger.
	 */
	import type { Act } from './ActRow.svelte';

	let {
		items,
		label = 'More actions',
		triggerClass = 'btn btn-secondary btn-sm',
		id = undefined
	}: {
		items: Act[];
		/** the trigger's accessible name */
		label?: string;
		/** the trigger's button classes (size and variant come from the host row) */
		triggerClass?: string;
		id?: string;
	} = $props();

	let open = $state(false);
	let root: HTMLElement | undefined = $state();
	let trigger: HTMLButtonElement | undefined = $state();
	let panel: HTMLElement | undefined = $state();

	const enabled = () => Array.from(panel?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? []);
	function focusAt(i: number) {
		const els = enabled();
		if (!els.length) return;
		els[(i + els.length) % els.length].focus();
	}
	function openMenu(at: 'first' | 'last' = 'first') {
		open = true;
		queueMicrotask(() => requestAnimationFrame(() => focusAt(at === 'first' ? 0 : -1)));
	}
	function close(refocus = true) {
		open = false;
		if (refocus) trigger?.focus();
	}
	function onTriggerKey(e: KeyboardEvent) {
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			openMenu(e.key === 'ArrowDown' ? 'first' : 'last');
		}
	}
	function onMenuKey(e: KeyboardEvent) {
		const els = enabled();
		const at = els.indexOf(document.activeElement as HTMLElement);
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			focusAt(at + 1);
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			focusAt(at - 1);
		} else if (e.key === 'Home') {
			e.preventDefault();
			focusAt(0);
		} else if (e.key === 'End') {
			e.preventDefault();
			focusAt(-1);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			close();
		} else if (e.key === 'Tab') {
			close(false);
		}
	}
	function pick(a: Act) {
		close();
		a.onclick?.();
	}
	function away(e: Event) {
		if (open && root && !root.contains(e.target as Node)) open = false;
	}
</script>

<svelte:window
	onclick={away}
	onkeydown={(e) => {
		/* Esc anywhere closes an open menu and nothing else (a failure toast must not go with it) */
		if (e.key === 'Escape' && open) {
			e.preventDefault();
			close(root?.contains(document.activeElement) ?? false);
		}
	}}
/>

<div class="om relative shrink-0" bind:this={root} data-overflow-menu>
	<button
		type="button"
		bind:this={trigger}
		{id}
		class="{triggerClass} om-trigger relative z-[1] min-w-11 !px-0"
		aria-label={label}
		aria-haspopup="menu"
		aria-expanded={open}
		onclick={() => (open ? close(false) : openMenu())}
		onkeydown={onTriggerKey}
		data-action="more"
	>
		<svg viewBox="0 0 16 16" class="h-4 w-4" fill="currentColor" aria-hidden="true"><circle cx="3" cy="8" r="1.4" /><circle cx="8" cy="8" r="1.4" /><circle cx="13" cy="8" r="1.4" /></svg>
	</button>
	{#if open}
		<!-- svelte-ignore a11y_interactive_supports_focus -->
		<div bind:this={panel} role="menu" aria-label={label} tabindex="-1" onkeydown={onMenuKey} class="absolute right-0 top-full z-30 mt-1 flex min-w-40 flex-col rounded-md border border-line bg-surface p-1 text-fg shadow-lg">
			{#each items as act (act.key ?? act.label)}
				{#if act.href}
					<a role="menuitem" tabindex="-1" href={act.href} id={act.id} data-action={act.key} {...act.data} target={act.external ? '_blank' : undefined} rel={act.external ? 'noopener noreferrer' : undefined} class="t-ui flex min-h-11 items-center gap-2 whitespace-nowrap rounded px-3 hover:bg-hover focus-visible:bg-hover focus-visible:outline-none" onclick={() => close(false)}
						>{#if act.icon}{@const I = act.icon}<I class="h-4 w-4 shrink-0 text-fg-muted" aria-hidden="true" />{/if}{act.label}<span aria-hidden="true" class="text-fg-subtle">{act.external ? '↗' : '›'}</span></a
					>
				{:else}
					<button role="menuitem" tabindex="-1" type="button" id={act.id} data-action={act.key} {...act.data} title={act.title} aria-describedby={act.describedBy} class="t-ui flex min-h-11 items-center gap-2 whitespace-nowrap rounded px-3 text-left hover:bg-hover focus-visible:bg-hover focus-visible:outline-none disabled:opacity-50" disabled={act.busy || act.disabled} onclick={() => pick(act)}
						>{#if act.icon}{@const I = act.icon}<I class="h-4 w-4 shrink-0 text-fg-muted" aria-hidden="true" />{/if}{act.label}</button
					>
				{/if}
			{/each}
		</div>
	{/if}
</div>
