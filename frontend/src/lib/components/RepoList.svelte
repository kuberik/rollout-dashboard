<svelte:options runes={true} />

<script lang="ts">
	/** Home's "Your changes" body: the rows of ONE titled Card (ship-home 2026-11-30: the Card draws the border), a RepoCard `shell="item"` per repo, split by one subtle line. */
	import type { Snippet } from 'svelte';
	let { class: className = '', children }: { class?: string; children: Snippet } = $props();
</script>

<ul class="rl m-0 list-none divide-y divide-line-subtle p-0 {className}">{@render children()}</ul>
