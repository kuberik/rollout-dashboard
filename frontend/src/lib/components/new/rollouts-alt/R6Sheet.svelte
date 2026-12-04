<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R6 SHEET (rollouts-alt r6). Role: the preview of ONE rollout where the split does not fit (< 1024): a row tap opens it instead of navigating.
	 * Bottom sheet < 640, right sheet 640-1023. Close button 44, Escape, a click on the scrim, scroll lock, focus moves into the sheet and
	 * back to the row on close. "Open rollout" stays inside the preview card, so the way into the rollout is one tap further, never silent.
	 * Why new: no shared component is a dialog around a card (the command palette and the site picker are lists). Borrows: the site picker's
	 * 8px radius and scrim, the film banner's card scale for the content (the preview itself is R6Preview, unchanged).
	 */
	import type { Snippet } from 'svelte';
	import { CloseOutline } from 'flowbite-svelte-icons';

	let { onclose, children }: { onclose: () => void; children: Snippet } = $props();
	let el = $state<HTMLElement | undefined>();
	$effect(() => {
		const prev = document.activeElement as HTMLElement | null;
		const body = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		el?.focus({ preventScroll: true });
		return () => {
			document.body.style.overflow = body;
			prev?.focus?.({ preventScroll: true });
		};
	});
	function key(e: KeyboardEvent) {
		if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onclose(); return; }
		if (e.key !== 'Tab' || !el) return;
		/* keep Tab inside the sheet */
		const f = [...el.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')];
		if (!f.length) return;
		const first = f[0]!, last = f[f.length - 1]!;
		if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) { e.preventDefault(); last.focus(); }
		else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
	}
</script>

<div class="scrim" role="presentation" onclick={onclose} data-r6-scrim></div>
<div class="sheet" role="dialog" aria-modal="true" aria-label="Rollout preview" tabindex="-1" bind:this={el} onkeydown={key} data-r6-sheet>
	<div class="bar"><span class="grab" aria-hidden="true"></span><button type="button" class="x" aria-label="Close preview" onclick={onclose} data-r6-close><CloseOutline class="h-5 w-5" aria-hidden="true" /></button></div>
	<div class="body">{@render children()}</div>
</div>

<style>
	.scrim { position: fixed; inset: 0; z-index: 50; background: color-mix(in srgb, #000 45%, transparent); }
	.sheet { position: fixed; z-index: 51; background: var(--k-surface); color: var(--k-fg); display: flex; flex-direction: column; outline: none; box-shadow: 0 8px 24px color-mix(in srgb, #000 28%, transparent); }
	.bar { position: relative; flex: none; display: flex; align-items: center; justify-content: flex-end; height: 44px; padding: 0 4px 0 16px; }
	.grab { position: absolute; left: 50%; top: 8px; width: 32px; height: 4px; margin-left: -16px; border-radius: 4px; background: var(--k-line-strong); }
	.x { display: inline-grid; place-items: center; width: 44px; height: 44px; border: 0; border-radius: 6px; background: transparent; color: var(--k-fg-muted); cursor: pointer; }
	.x:hover { background: var(--k-hover); color: var(--k-fg); }
	.x:focus-visible { outline: 2px solid var(--k-focus); outline-offset: -2px; }
	.body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 0 16px 16px; }
	/* < 640: bottom sheet */
	.sheet { left: 0; right: 0; bottom: 0; max-height: 88dvh; border-radius: 8px 8px 0 0; border-top: 1px solid var(--k-line); }
	/* 640-1023: right sheet */
	@media (min-width: 640px) { .sheet { left: auto; top: 0; bottom: 0; right: 0; width: min(32rem, 100vw); max-height: none; border-radius: 0; border-top: 0; border-left: 1px solid var(--k-line); } .grab { display: none; } }
</style>
