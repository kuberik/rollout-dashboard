<svelte:options runes={true} />

<script lang="ts">
	/**
	 * LABEL EMPTY (label-grouping r2, 2026-12-12). ROLE: what a page says when a label filter matches nothing: icon, "No <noun>s match",
	 * Clear filter. Reference: RolloutsR6's `.empty` block (centred, 1px line border, 8px radius, 32px/16px padding) which Rollouts, Changes
	 * and Activity already draw for a filtered-out list; this is that block as one component so Apps, Fleet and the Home card say it the
	 * same way. Without it a filter to nothing leaves a blank body or an "all clear" lookalike (R1-UX-4).
	 */
	import { TagOutline } from 'flowbite-svelte-icons';
	let { noun, plural = noun + 's', onclear }: {
		/** what the page lists, singular: "app", "rollout", "environment" */
		noun: string;
		plural?: string;
		/** Clear filter: drops the label filter (the page decides how) */
		onclear: () => void;
	} = $props();
</script>

<div class="le" data-label-empty role="status">
	<TagOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
	<p class="t-ui text-fg">No {plural} match</p>
	<button type="button" class="btn btn-secondary btn-sm" onclick={onclear}>Clear filter</button>
</div>

<style>
	.le { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 32px 16px; text-align: center; border: 1px solid var(--k-line); border-radius: 8px; background: var(--k-surface); }
	.le p { margin: 0; }
</style>
