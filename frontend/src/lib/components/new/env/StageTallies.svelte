<svelte:options runes={true} />

<script lang="ts">
	/**
	 * A STAGE'S TALLIES (exp/envs-r8, ?opt=e1 / e2): every adverse count of one stage as [mark] n, the worst one worded ("3 failing"), the
	 * rest a mark and a figure (their words in the title and for screen readers), on one line. Role: what a stage needs, at a glance, with
	 * NO coloured text (FILM-BAR §5a): the figure and word are neutral ink, the 16px mark carries the state. Why nothing fits: the
	 * pipeline's `countParts` is words only (a sentence with dots); the marks are StatusMark's, the rollback mark LookListCard's own.
	 * Reference: Linear's issue-count chips in a project row (glyph + figure, no word after the first).
	 */
	import { UndoOutline } from 'flowbite-svelte-icons';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import type { Tally } from './stage-model';

	let { tallies, ring = false, firstMark = true }: {
		tallies: Tally[];
		/** the focal stage: the first mark wears the film's ring */
		ring?: boolean;
		/** false where the stage's worst mark is already drawn beside the tallies (e2's gauge centre): the first tally is then a word alone */
		firstMark?: boolean;
	} = $props();
	/* at most three tallies on the line: failing, held and rolled back always show (never folded); in-progress drops first, the band / ring still draws it */
	const shown = $derived.by(() => { const adverse = tallies.filter((t) => t.kind !== 'moving'); return tallies.length > 3 && adverse.length >= 3 ? adverse : tallies; });
	const quiet = (t: Tally) => t.kind === 'healthy' || t.kind === 'moving' || t.kind === 'recovered';
</script>

<span class="tl" data-stage-counts>
	{#each shown as t, j (t.kind)}
		<span class="tp" class:focal-ring={ring && j === 0} title={t.text} data-tally={t.kind}>
			{#if j > 0 || firstMark}<span class="mk">{#if t.kind === 'rolledBack'}<span class="own-rb" aria-hidden="true"><UndoOutline class="h-2.5 w-2.5" /></span>
			{:else}<StatusMark state={t.mark} recovered={t.kind === 'recovered'} />{/if}</span>{/if}
			{#if j === 0}<span class="t-ui tabular-nums {quiet(t) ? 'text-fg-muted' : 'text-fg'}">{t.text}</span>
			{:else}<span class="t-ui tabular-nums text-fg-muted" aria-hidden="true">{t.n}</span><span class="sr-only">{t.text}</span>{/if}
		</span>
	{/each}
</span>

<style>
	.tl { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; min-width: 0; }
	.tp { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
	.mk { display: inline-flex; flex: none; border-radius: 999px; }
	/* the focal stage's mark: the film's ring (Progress frame, the held gate) in the failing hue; a mark, never a fill or a border */
	.focal-ring .mk { box-shadow: 0 0 0 3px var(--k-surface), 0 0 0 4px var(--k-danger-line), 0 0 0 8px color-mix(in oklch, var(--k-danger-tint) 70%, transparent); margin: 0 4px 0 4px; }
	.own-rb { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 999px; border: 1px solid var(--k-warning-line); color: var(--k-warning-fg); background: var(--k-warning-tint); flex: none; }
</style>
