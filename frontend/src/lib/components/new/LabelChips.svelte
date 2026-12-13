<svelte:options runes={true} />

<script lang="ts">
	/**
	 * LABEL CHIPS (label-grouping r2). ROLE: the active label filter of a page that has no QueryBar (Apps, the Home Rollouts card), one
	 * removable FilterChip per key ("team: payments x"). Drawn ONLY while a filter is active (the caller wraps it in `{#if clauses.length}`),
	 * so the default page is untouched. Why no existing component fits: FilterChip is one chip; the URL glue (label-page.ts) and the row
	 * wrapper would otherwise be copied per page. Reference: QueryBar's removable pills and the Rollouts "Showing only" chips (4px apart).
	 */
	import LabelChip from '$lib/components/labels/LabelChip.svelte';
	import type { Clause } from '$lib/components/filter/filter-model';
	/** `unapplied`: clauses for a key no rollout carries (R3-UX-3), drawn after the applied ones with the not-applied mark */
	let { clauses, unapplied = [], onclear }: { clauses: readonly Clause[]; unapplied?: readonly Clause[]; onclear: (key: string) => void } = $props();
</script>

<div class="flex min-w-0 flex-wrap gap-1" data-label-chips>
	{#each clauses as c (c.key)}
		<LabelChip prop={c.key} not={c.op === 'not'} value={c.values.join(', ')} onclear={() => onclear(c.key)} />
	{/each}
	{#each unapplied as c (c.key)}
		<LabelChip prop={c.key} unapplied value={c.values.join(', ')} onclear={() => onclear(c.key)} />
	{/each}
</div>
