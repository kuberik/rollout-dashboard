<svelte:options runes={true} />

<script lang="ts">
	/**
	 * GROUP ROLLUP (label-grouping r3, 2026-12-12; R3-DECISIONS s2). ROLE: the ONE drawing of a label group's rollup, used by every group header
	 * (LabelGroup cards on Apps/Changes, the Rollouts in-card divider, Home's per-group lines and filtered summary). It draws `groupRollup` parts:
	 * non-zero states only, each with its existing mark (the page's `mark` snippet), words in neutral ink, then the spelled-out total.
	 * >= 640px: failing · held · moving · waiting · total. < 640px: failing · held · total (moving/waiting leave the DOM, so the separator is
	 * the gap BETWEEN the visible parts and never orphaned). Why no existing component fits: each page used to draw its own `·` + parts and
	 * the phone rule hid parts but not their dots (R2-QA-4). Reference: the Rollouts divider's `.gr` / `.gp2` (12px/500, 4px mark gap, 6px part gap).
	 */
	import type { Snippet } from 'svelte';
	import type { RollupPart } from '$lib/labels/labels';
	let { parts, mark }: {
		parts: readonly RollupPart[];
		/** a state's small mark drawn before its words (never for the total) */
		mark?: Snippet<[RollupPart['state']]>;
	} = $props();
	let narrow = $state(false);
	$effect(() => {
		if (typeof matchMedia !== 'function') return;
		const mq = matchMedia('(max-width: 639.98px)');
		narrow = mq.matches;
		const on = (e: MediaQueryListEvent) => (narrow = e.matches);
		mq.addEventListener('change', on);
		return () => mq.removeEventListener('change', on);
	});
	const shown = $derived(narrow ? parts.filter((p) => p.state === 'failing' || p.state === 'held' || p.state === 'total') : parts);
</script>

<span class="gr" data-label-rollup>{#each shown as p, i (p.state)}{#if i}<span class="gd" aria-hidden="true">·</span>{/if}<span class="gp" data-rollup-state={p.state}>{#if mark && p.state !== 'total'}{@render mark(p.state)}{/if}{p.text}</span>{/each}</span>

<style>
	.gr { display: inline-flex; align-items: center; gap: 6px; min-width: 0; white-space: nowrap; }
	/* R3-DES-4: the separator keeps its own air, so its dot never touches the next state's mark */
	.gd { margin-inline: 4px; }
	.gp { display: inline-flex; align-items: center; gap: 4px; }
	@media (max-width: 639.98px) { .gr { gap: 4px; } }
</style>
