<svelte:options runes={true} />

<script lang="ts">
	/**
	 * LABEL GROUP (label-grouping, 2026-12-12). ROLE: one group of a list grouped by a label value, for pages whose list is several cards
	 * (Apps, Changes, Home). Title = the value ("payments"), the key a quiet chip beside it ("team"), the rollup = a spelled-out count
	 * ("12 rollouts"), and the whole 47px header is one fold toggle. Why no existing component fits: Card has no folded state. This IS Card
	 * (47px header, icon, 8px radius, `padded={false}` body of rows); the one addition is the whole-header fold, borrowed from GroupCard.svelte
	 * (ui-dashboard-groups c-redesign f03febf8c: stretched `.btn-secondary` icon button, one tab stop). A list that already is ONE Card
	 * (Rollouts) uses in-card sticky dividers with the same words instead.
	 */
	import type { Snippet } from 'svelte';
	import { ChevronDownOutline, TagOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import { shortKey } from '$lib/labels/labels';
	let { title, labelKey, count, open = $bindable(true), id, children }: {
		/** the label value, or "No team" for the group that has none */
		title: string;
		/** the label key (drawn as its short name) */
		labelKey: string;
		/** the spelled-out rollup: countWord(n, 'app') */
		count: string;
		open?: boolean;
		/** a stable DOM id for the body (aria-controls) */
		id: string;
		children: Snippet;
	} = $props();
</script>

<div class="lg" class:lg-shut={!open} data-label-group={title} data-open={open}>
	<Card {title} icon={TagOutline} padded={false} class="lg-card">
		{#snippet titleSlot()}<span class="lg-t">{title}</span><span class="lg-k" title={labelKey}>{shortKey(labelKey)}</span>{/snippet}
		{#snippet rollup()}
			<span class="t-meta text-fg-subtle whitespace-nowrap">{count}</span>
			<button type="button" class="lg-tog btn btn-secondary btn-xs btn-icon" aria-expanded={open} aria-controls="{id}-rows" aria-label="{open ? 'Fold' : 'Open'} {title}" onclick={() => (open = !open)}><ChevronDownOutline class="h-4 w-4 transition-transform {open ? 'rotate-180' : ''}" aria-hidden="true" /></button>
		{/snippet}
		{#if open}<div id="{id}-rows">{@render children()}</div>{/if}
	</Card>
</div>

<style>
	.lg :global(.lg-card > header) { position: relative; }
	.lg-shut :global(.lg-card > header) { border-bottom: 0; }
	.lg :global(.lg-card > header:hover) { background: var(--k-hover); cursor: pointer; }
	.lg-t { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.lg-k { margin-left: 8px; padding: 0 6px; height: 20px; display: inline-flex; align-items: center; border: 1px solid var(--k-line); border-radius: 4px; font-size: 11px; line-height: 16px; font-weight: 500; color: var(--k-fg-subtle); flex: none; }
	.lg-tog { margin: -4px 0 -4px 8px; color: var(--k-fg-muted); }
	.lg-tog::after { content: ''; position: absolute; inset: 0; }
	.lg-tog:focus-visible { outline: none; }
	.lg-tog:focus-visible::after { outline: 2px solid var(--k-focus); outline-offset: -2px; border-radius: 8px; }
</style>
