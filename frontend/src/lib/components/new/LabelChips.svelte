<svelte:options runes={true} />

<script lang="ts">
	/**
	 * LABEL CHIPS (label-grouping r2). ROLE: the active label filter of a page that has no QueryBar (Apps, the Home Rollouts card), one
	 * removable FilterChip per key ("team: payments x"). Drawn ONLY while a filter is active (the caller wraps it in `{#if clauses.length}`),
	 * so the default page is untouched. Why no existing component fits: FilterChip is one chip; the URL glue (label-page.ts) and the row
	 * wrapper would otherwise be copied per page. Reference: QueryBar's removable pills and the Rollouts "Showing only" chips (4px apart).
	 */
	import FilterChip from '$lib/components/FilterChip.svelte';
	import type { Clause } from '$lib/components/filter/filter-model';
	let { clauses, onclear }: { clauses: readonly Clause[]; onclear: (key: string) => void } = $props();
</script>

<div class="flex min-w-0 flex-wrap gap-1" data-label-chips>
	{#each clauses as c (c.key)}
		<FilterChip removable label="{c.op === 'not' ? 'not ' : ''}{c.key}: {c.values.join(', ')}" title="Remove {c.key}" onclick={() => onclear(c.key)} />
	{/each}
</div>
