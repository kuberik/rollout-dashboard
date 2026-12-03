<svelte:options runes={true} />

<script lang="ts">
	/**
	 * HOME, TAKES H2A / H2B / H2C (exp/home-h2; Luka 2026-12-03 on h2: "your changes section looks a bit buggy cramming those environments
	 * in ... something better than fleet ... looks too busy and like a random dump of rollouts"). h2's Spotlight stays; only the half below
	 * changes, the same in all three except the Fleet:
	 *   Your changes   one calm line per change, a segment meter instead of env columns (ChangeLine)
	 *   Fleet          h2a the stage line (FleetStages) · h2b the fleet by state (FleetStates) · h2c elsewhere, by cause (FleetCauses)
	 * Several asks: `?ask=queue` (default) or `?ask=pager` (NeedsSpotlight). The spotlight draws h2's env strip; `&spot=chips` the AD r1 chip line. Calm (nothing needs you): no spotlight; Your changes leads.
	 */
	import { page } from '$app/state';
	import NeedsSpotlight from './NeedsSpotlight.svelte';
	import YourChanges from './YourChanges.svelte';
	import FleetStages from './FleetStages.svelte';
	import FleetStates from './FleetStates.svelte';
	import FleetCauses from './FleetCauses.svelte';
	import { homeFilm } from '../home-film';
	import type { HomeState } from '$lib/components/new/data';
	let { hs, take }: { hs: HomeState; take: 'h2a' | 'h2b' | 'h2c' } = $props();
	const F = $derived(homeFilm(hs));
	const ask = $derived(page.url.searchParams.get('ask') === 'pager' ? 'pager' : 'queue');
	const spot = $derived(page.url.searchParams.get('spot') === 'chips' ? 'chips' : 'strip');
</script>

<div class="w-full px-4 py-6 max-sm:pt-4 sm:px-6" data-page="home" data-truth-page="home" data-home-opt={take} data-home-ask={ask}>
	<h1 class="sr-only">Home</h1>
	<div class="hx">
		{#if F.needs.length}<NeedsSpotlight {F} mode={ask} {spot} />{/if}
		<div class="hx-split" class:hx-level={take === 'h2b'} data-layout="aside-fluid" data-layout-reason="main's Home: your work beside the Fleet (Luka kept it 2026-12-03)">
			<div class="hx-main" data-home-main><YourChanges {F} calmPrefix={!F.needs.length} fill={take === 'h2b'} /></div>
			<aside class="hx-side" aria-label="Fleet" data-home-side>
				{#if take === 'h2a'}<FleetStages {hs} {F} />{:else if take === 'h2b'}<FleetStates {hs} {F} />{:else}<FleetCauses {hs} {F} />{/if}
			</aside>
		</div>
	</div>
</div>

<style>
	.hx { display: flex; flex-direction: column; gap: 24px; }
	.hx-split { display: flex; flex-direction: column; gap: 16px; }
	.hx-main, .hx-side { min-width: 0; }
	@media (min-width: 1024px) {
		.hx-split { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); align-items: start; gap: 16px; }
		/* h2b (AD r1): the two cards end level */
		.hx-level { align-items: stretch; }
	}
</style>
