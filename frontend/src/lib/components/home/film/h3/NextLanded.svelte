<svelte:options runes={true} />

<script lang="ts">
	/**
	 * LANDED (?next=landed). Role: "what shipped in the last day?", the satisfying end of the loop Your changes starts. ONE list of identity
	 * ChangeRows (glyph | title over app · #PR · author | PROD | done mark | age), the change-rows grid every change list uses, on Your changes'
	 * tracks (AD landed r1: the tag column keeps the mark and title edge at Your changes' x; every row
	 * reached prod, the card title says so). At most 5 rows, then a plain link to /changes (Landed 24h); never a count fold. Model: landed.ts.
	 */
	import { CheckOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import ChangeRow from '$lib/components/new/identity/ChangeRow.svelte';
	import FilmMark from '../FilmMark.svelte';
	import SkeletonBar from '$lib/components/skeleton/SkeletonBar.svelte';
	import { bareAge } from '../h2b/ask-words';
	import type { HomeState } from '$lib/components/new/data';
	import type { HomeFilm } from '../home-film';
	import { landedRecent } from './landed';
	let { hs, F, cap = 5 }: { hs: HomeState; F: HomeFilm; cap?: number } = $props();
	const L = $derived(landedRecent(hs, cap));
</script>

<Card icon={CheckOutline} title="Landed" padded={false} id="landed-today">
	{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle">{#if F.loading}<SkeletonBar width="w-16" height="h-3" inline />{:else}Last 24 hours{/if}</span>{/snippet}
	{#if F.loading}
		<ul class="m-0 list-none p-0" aria-hidden="true" data-landed-loading>{#each [0, 1] as i (i)}<li class="ld-sk"><SkeletonBar width="w-5" height="h-5" /><span class="ld-sk-t"><SkeletonBar width="w-48" height="h-3.5" /><SkeletonBar width="w-32" height="h-3" /></span></li>{/each}</ul>
	{:else if L.rows.length}
		<ul class="change-rows" data-landed-list>
			{#each L.rows as r (r.key)}
				{#snippet more()}+{r.more}{/snippet}
				<ChangeRow app={r.app} appMore={r.more ? more : undefined} title={r.title} href={r.href} ref={r.ref} author={r.author} tier="prod" age={bareAge(r.age)} attrs={{ 'data-landed-row': r.key }}>
					{#snippet mark()}<FilmMark mark="done" label="In prod" />{/snippet}
				</ChangeRow>
			{/each}
		</ul>
		<!-- no "+N more" count fold (Luka): a plain link to the full list, /changes with its "Landed 24h" quick filter on -->
		{#if L.more}<a href="/changes?opt=all&landed=today" class="ld-more t-meta" data-landed-more>All landed in the last 24 hours ›</a>{/if}
	{:else}
		<p class="ld-end t-meta" data-landed-end><FilmMark mark="notreached" /><span>Nothing reached prod in 24 hours</span></p>
	{/if}
</Card>

<style>
	.ld-sk { display: flex; align-items: center; gap: 16px; min-height: 57px; padding: 0 16px; border-top: 1px solid var(--k-line-subtle); }
	.ld-sk:first-child { border-top: 0; }
	.ld-sk-t { display: flex; flex-direction: column; gap: 10px; }
	@media (max-width: 639.98px) { .ld-sk { min-height: 77px; } }
	.ld-more { display: flex; align-items: center; min-height: 44px; padding: 0 16px; border-top: 1px solid var(--k-line-subtle); color: var(--k-fg-subtle); }
	.ld-more:hover { color: var(--k-fg); }
	.ld-end { display: flex; align-items: center; gap: 12px; min-height: 48px; margin: 0; padding: 0 16px; color: var(--k-fg-subtle); }
</style>
