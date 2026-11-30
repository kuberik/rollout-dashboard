<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE CHANGES OF ONE RELEASE AT ONE PLACE, listed (r5 rollouts lane). Role: what "N changes" opens, on the /rollouts row (StrandRow) and on the
	 * rollout Overview's header commit line. ONE list so both say the same thing: one line per change, ref (#PR or short sha) · title (links to the
	 * change page) · person, the refs, titles and people each in one column (one grid, subgrid rows). The model is `rowChanges` (row-changes.ts).
	 * Why nothing existing fits: CommitSummary's `showMessages` list is commit-shaped (sha · message · login) and filtered to release commits; this
	 * one is change-shaped (the PR identity /changes prints, the person's display name). Proportions: the History tab's commit rows (28px, 13px title).
	 */
	import Avatar from '$lib/components/Avatar.svelte';
	import type { RowChange } from './row-changes';

	let { items, id }: { items: RowChange[]; id: string } = $props();
</script>

<ul class="cl" {id} data-change-list>
	{#each items as c (c.key)}
		<li class="c">
			<span class="cr t-code-sm">{c.ref}</span>
			{#if c.href}<a class="ct" href={c.href}>{c.title}</a>{:else}<span class="ct">{c.title}</span>{/if}
			<span class="cp t-meta">{#if c.person}<Avatar name={c.person} src={c.src} size={16} />{c.person}{/if}</span>
		</li>
	{/each}
</ul>

<style>
	.cl { list-style: none; margin: 6px 0 2px; padding: 0 0 0 12px; border-left: 1px solid var(--k-line); display: grid; grid-template-columns: auto minmax(0, max-content) auto; justify-content: start; column-gap: 16px; row-gap: 2px; }
	.c { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; min-height: 28px; }
	.cr { color: var(--k-fg-subtle); }
	.ct { font-size: 13px; line-height: 18px; color: var(--k-fg-muted); min-width: 0; overflow-wrap: anywhere; position: relative; }
	a.ct:hover { color: var(--k-fg); text-decoration: underline; }
	.cp { display: inline-flex; align-items: center; gap: 6px; color: var(--k-fg-subtle); white-space: nowrap; }
	@media (max-width: 639.98px) {
		.cl { grid-template-columns: auto minmax(0, 1fr); }
		.cp { grid-column: 2; }
	}
</style>
