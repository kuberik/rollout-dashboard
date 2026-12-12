<svelte:options runes={true} />

<script lang="ts">
	/**
	 * HOME (Luka picked h2b with the queue and the film env strip, 2026-12-03). Route "/".
	 * The operator's question: "what needs me, and where are my changes".
	 *   Needs you     the Spotlight (first ask, its film env strip) with the rest as a one-line queue (NeedsSpotlight)
	 *   Your changes  one calm line per change, a segment meter (YourChanges) · beside it the Fleet by state (FleetStates), level at the bottom
	 * Calm (nothing needs you): no Spotlight; Your changes leads. Composition: home-film.ts (tested) over home-page.ts.
	 */
	import NeedsSpotlight from '$lib/components/home/film/h2b/NeedsSpotlight.svelte';
	import YourChanges from '$lib/components/home/film/h2b/YourChanges.svelte';
	import FleetStates from '$lib/components/home/film/h2b/FleetStates.svelte';
	import HomeH3 from '$lib/components/home/film/h3/HomeH3.svelte';
	import { page } from '$app/state';
	import { homeFilm } from '$lib/components/home/film/home-film';
	import LabelRow from './LabelRow.svelte';
	import { groupByState } from './group-by.svelte';
	import type { PageProps } from './pages';

	let { state: hs }: PageProps = $props();
	const F = $derived(homeFilm(hs));
	/* label-grouping: Group breaks the Fleet card's counts down per label value; Label filters everything drawn from the live source (FleetGate `labels`) */
	const by = groupByState('home');
	/* exp/home-h3: three takes with new visual components around this base, behind ?opt=h3a|h3b|h3c (default stays h2b) */
	/* Luka 2026-12-05: h3c (Landed beside Your changes) is the default; ?opt=before draws the previous Home (h2b) */
	const opt = $derived(((o) => (o === 'before' ? null : o === 'h3a' || o === 'h3b' ? o : 'h3c'))(page.url.searchParams.get('opt')));
</script>

<div class="w-full px-4 py-6 max-sm:pt-4 sm:px-6" data-page="home" data-truth-page="home">
	<h1 class="sr-only">Home</h1>
	<LabelRow {by} />
	{#if opt}<HomeH3 {hs} {F} {opt} groupBy={by.key} />{:else}
	<div class="hx">
		{#if F.needs.length}<NeedsSpotlight {F} />{/if}
		<div class="hx-split" data-layout="aside-fluid" data-layout-reason="your work beside the Fleet: different content, both fluid (Luka kept it 2026-12-03)">
			<div class="hx-main" data-home-main><YourChanges {F} calmPrefix={!F.needs.length} fill /></div>
			<aside class="hx-side" aria-label="Rollouts" data-home-side><FleetStates {hs} {F} groupBy={by.key} /></aside>
		</div>
	</div>
	{/if}
</div>

<style>
	.hx { display: flex; flex-direction: column; gap: 24px; }
	.hx-split { display: flex; flex-direction: column; gap: 16px; }
	.hx-main, .hx-side { min-width: 0; }
	@media (min-width: 1024px) {
		/* the two cards end level */
		.hx-split { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); align-items: stretch; gap: 16px; }
	}
</style>
