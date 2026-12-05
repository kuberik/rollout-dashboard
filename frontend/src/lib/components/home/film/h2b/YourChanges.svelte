<svelte:options runes={true} />

<script lang="ts">
	/**
	 * YOUR CHANGES, ONE LINE EACH (exp/home-h2). Role: "where are my changes?" under the Spotlight: at most `limit` ChangeLines, the rest
	 * one click away on /changes. Calm: one quiet row. Model: home-film.ts `tracks` (an ask is never repeated here).
	 */
	import { CodeBranchOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import FilmMark from '../FilmMark.svelte';
	import SkeletonBar from '$lib/components/skeleton/SkeletonBar.svelte';
	import ChangeLine from './ChangeLine.svelte';
	import { tracksRollup } from '../rollups';
	import type { HomeFilm } from '../home-film';
	let { F, limit = 5, calmPrefix = false, fill = false, landedApart = false }: { F: HomeFilm; limit?: number; calmPrefix?: boolean; /** stretch to the row's height (h2b: the two columns end level) */ fill?: boolean;
		/** h3c with its Landed card: what landed is that card's fact, so the rollup does not also say "N landed today" (each fact once) */ landedApart?: boolean } = $props();
</script>

<Card icon={CodeBranchOutline} title="Your changes" padded={false} id="your-changes" class={fill ? "h-full" : ""} bodyClass={fill ? "flex flex-col" : ""}>
	{#snippet rollup()}{#if F.loading}<span class="flex h-4 items-center" data-yc-loading-rollup><SkeletonBar width="w-24" height="h-3" /></span>{:else}<span class="t-meta tabular-nums text-fg-subtle">{#if calmPrefix}Nothing needs you{' · '}{/if}{tracksRollup(F)}{#if F.landedToday && !landedApart}{' · '}<a href={F.landedToday.href} class="relative z-[1] hover:text-fg hover:underline" title={F.landedToday.title} data-landed-today>{F.landedToday.count} landed today ›</a>{/if}</span>{/if}{/snippet}
	{#if F.loading}
		<!-- loading (r5): four rows in ChangeRow's final shape (glyph, title over meta; 57 tall, 77 on a phone where titles wrap), no count, no calm
		     sentence; the card keeps its size when the data lands -->
		<ul class="m-0 list-none p-0" aria-hidden="true" data-yc-loading>{#each [0, 1, 2, 3].slice(0, limit) as i (i)}<li class="yc-sk"><SkeletonBar width="w-5" height="h-5" /><span class="yc-sk-t"><SkeletonBar width="w-48" height="h-3.5" /><SkeletonBar width="w-32" height="h-3" /></span></li>{/each}</ul>
	{:else if F.tracks.length}
		<ul class="change-rows" data-change-lines>{#each F.tracks.slice(0, limit) as t (t.key)}<ChangeLine row={t} />{/each}</ul>
		{#if F.tracks.length > limit}<a href="/changes" class="yc-more t-meta" data-more-changes>{F.tracks.length - limit} more on Changes ›</a>{/if}
	{:else}
		<p class="yc-calm"><FilmMark mark="notreached" /><span>Nothing of yours in flight</span></p>
	{/if}
</Card>

<style>
	.yc-more { margin-top: auto; display: flex; align-items: center; min-height: 44px; padding: 0 16px 0 48px; border-top: 1px solid var(--k-line-subtle); color: var(--k-fg-subtle); }
	.yc-more:hover { color: var(--k-fg); }
	.yc-sk { display: flex; align-items: center; gap: 16px; min-height: 57px; padding: 0 16px; border-top: 1px solid var(--k-line-subtle); }
	.yc-sk-t { display: flex; flex-direction: column; gap: 10px; }
	@media (max-width: 639.98px) { .yc-sk { min-height: 82px; } } /* a phone row is 77-97 (titles wrap): the mean of the four */
	.yc-sk:first-child { border-top: 0; }
	.yc-calm { display: flex; align-items: center; gap: 12px; min-height: 48px; margin: 0; padding: 0 16px; font-size: 14px; font-weight: 500; color: var(--k-fg-muted); }
	/* the rollup link's own box is 44 tall (a measured tap target, not a pseudo-element), its negative margin keeps the 16px line */
	:global([data-landed-today]) { display: inline-flex; align-items: center; min-height: 44px; margin: -14px 0; }
</style>
