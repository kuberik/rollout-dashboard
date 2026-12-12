<svelte:options runes={true} />

<script lang="ts">
	/**
	 * LABEL GROUP (label-grouping, 2026-12-12). ROLE: one group of a list grouped by a label value, for pages whose list is several cards
	 * (Apps, Changes). Title = the value ("payments" or "No team"; NO key chip, the Group button already says "Group: team"), the rollup =
	 * the shared groupRollup words ("2 failing · 1 held · 25 rollouts", R2-DECISIONS section 1), and the whole 47px header is one fold toggle. Why no existing component fits: Card has no folded state. This IS Card
	 * (47px header, icon, 8px radius, `padded={false}` body of rows); the one addition is the whole-header fold, borrowed from GroupCard.svelte
	 * (ui-dashboard-groups c-redesign f03febf8c: stretched `.btn-secondary` icon button, one tab stop). A list that already is ONE Card
	 * (Rollouts) uses in-card sticky dividers with the same words instead.
	 */
	import type { Snippet } from 'svelte';
	import { ChevronDownOutline, TagOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import type { RollupPart } from '$lib/labels/labels';
	let { title, labelKey: _unused, rollup: parts, mark, count, open = $bindable(true), id, children }: {
		/** the label value, or "No team" for the group that has none */
		title: string;
		/** retired (r2): the header no longer carries the key; accepted so old call sites compile */
		labelKey?: string;
		/** the group's rollup (labels.ts groupRollup): adverse states in words, then the spelled-out total */
		rollup?: readonly RollupPart[];
		/** a state's small mark (StatusMark/WaveMark) drawn before its words; marks only on non-zero states, text stays neutral */
		mark?: Snippet<[RollupPart['state']]>;
		/** a plain spelled-out count when the page has no state rollup: countWord(n, 'app') */
		count?: string;
		open?: boolean;
		/** a stable DOM id for the body (aria-controls) */
		id: string;
		children: Snippet;
	} = $props();
</script>

<div class="lg" class:lg-shut={!open} data-label-group={title} data-open={open}>
	<Card {title} icon={TagOutline} padded={false} class="lg-card">
		{#snippet titleSlot()}<span class="lg-th"><span class="lg-t">{title}</span><span class="lg-r t-meta text-fg-subtle" data-label-rollup>{#if parts}{#each parts as p, i (p.state)}{#if i}<span class="lg-d" data-rollup-state={p.state} aria-hidden="true">·</span>{/if}<span class="lg-p" data-rollup-state={p.state}>{#if mark && p.state !== 'total'}{@render mark(p.state)}{/if}{p.text}</span>{/each}{:else}{count}{/if}</span></span>{/snippet}
		{#snippet rollup()}
			<span class="lg-togw"><button type="button" class="lg-tog btn btn-secondary btn-xs btn-icon" aria-expanded={open} aria-controls="{id}-rows" aria-label="{open ? 'Fold' : 'Open'} {title}" onclick={() => (open = !open)}><ChevronDownOutline class="h-4 w-4 transition-transform {open ? 'rotate-180' : ''}" aria-hidden="true" /></button></span>
		{/snippet}
		{#if open}<div id="{id}-rows">{@render children()}</div>{/if}
	</Card>
</div>

<style>
	.lg :global(.lg-card > header) { position: relative; }
	.lg-shut :global(.lg-card > header) { border-bottom: 0; }
	.lg :global(.lg-card > header:hover) { background: var(--k-hover); cursor: pointer; }
	.lg-t { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	/* title and rollup share one flex-wrap line: the rollup drops under the title when the card is too narrow, and the fold button never leaves the header (390: a 5-part rollup is wider than the room beside it) */
	.lg-th { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 12px; min-width: 0; padding-right: 36px; }
	.lg-r { display: inline-flex; align-items: center; gap: 6px; min-width: 0; flex-wrap: wrap; row-gap: 0; }
	/* phone (R2-DECISIONS section 1): only the adverse states (failing, held) and the total, on ONE line; moving/waiting and their dots drop out */
	@media (max-width: 639.98px) {
		.lg-th { flex-wrap: nowrap; }
		.lg-r { flex-wrap: nowrap; white-space: nowrap; }
		.lg-r [data-rollup-state='moving'], .lg-r [data-rollup-state='waiting'] { display: none; }
	}
	.lg-p { display: inline-flex; align-items: center; gap: 4px; }
	/* the fold button sits at the header's right edge whatever the text does (it never wraps under it); its ::after stretches over the whole header */
	.lg-togw { position: absolute; inset: 0; display: flex; align-items: center; justify-content: flex-end; padding-right: 16px; pointer-events: none; }
	.lg-tog { pointer-events: auto; color: var(--k-fg-muted); }
	.lg-tog::after { content: ''; position: absolute; inset: 0; }
	.lg-tog:focus-visible { outline: none; }
	.lg-tog:focus-visible::after { outline: 2px solid var(--k-focus); outline-offset: -2px; border-radius: 8px; }
</style>
