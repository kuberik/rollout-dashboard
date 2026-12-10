<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ONE CHANGE ROW, NOT LOADED YET. ROLE: the loading stand-in for ChangeRow (identity/ChangeRow.svelte) while the GitHub changes feed is on its
	 * way: the title line over the "app · #PR · author" line on the left, the age on the right, in ChangeRow's own 56px (a phone's wrapped row is
	 * taller, so it reserves 72). No existing skeleton plays this role (CardSkeleton draws featureless bars); it borrows ChangeRow's proportions so
	 * the flip to the loaded list moves nothing. Render it as a child of the same `change-rows` list (it spans the grid like a real row).
	 */
	import SkeletonBar from './SkeletonBar.svelte';
	let { title = 'w-80', meta = 'w-44', time = true, inset = 16, tall = false }: { /** a phone's ledger row wraps its meta and state onto more lines: reserve them */ tall?: boolean; title?: string; meta?: string; time?: boolean; /** left padding in px: a row with a lead glyph or a route line sits further in */ inset?: number } = $props();
</script>

<li class="csk" data-tall={tall || undefined} style="padding-left:{inset}px" aria-hidden="true">
	<span class="csk-l"><SkeletonBar width={title} height="h-4" /><SkeletonBar width={meta} height="h-3.5" /></span>
	{#if time}<SkeletonBar width="w-10" height="h-3.5" />{/if}
</li>

<style>
	.csk { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 56px; padding: 8px 16px 8px 16px; border-top: 1px solid var(--k-line-subtle); list-style: none; }
	.csk:first-child { border-top: 0; }
	.csk-l :global(span) { max-width: 100%; }
	.csk-l { display: flex; min-width: 0; max-width: 100%; flex-direction: column; gap: 6px; }
	@media (max-width: 639.98px) { .csk { min-height: 72px; } .csk[data-tall] { min-height: 124px; } }
</style>
