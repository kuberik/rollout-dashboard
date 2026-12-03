<svelte:options runes={true} />

<script lang="ts">
	/**
	 * HOME, TAKE H3 "BOARD" (exp/home-film, ?opt=h3). One idea: everything of yours on ONE drawing of your environments, the film's
	 * Progress canvas compressed to one line per item (LaneBoard, with the canvas's dot lattice). The environments are named once, as the
	 * film's tags over their columns; the asks lead (raised, with their one action), your changes follow. The eye reads the columns.
	 * The Fleet keeps main's fluid side column at 2fr : 1fr (the board's env columns need the width; held Fleet rows wrap there).
	 */
	import { GridOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import FilmMark from './FilmMark.svelte';
	import FleetFilm from './FleetFilm.svelte';
	import LaneBoard from './LaneBoard.svelte';
	import { homeFilm, lanesOf } from './home-film';
	import { needsRollup, tracksRollup } from './rollups';
	import type { HomeState } from '$lib/components/new/data';
	let { hs }: { hs: HomeState } = $props();
	/** the board keeps to one screen: the rest of your changes are one click away on /changes */
	const LIMIT = 8;
	const F = $derived(homeFilm(hs));
	const lanes = $derived(lanesOf(F, { needs: true, limit: LIMIT }));
	const primaryKey = $derived(F.needs.find((n) => !!n.approve)?.key ?? null);
	const rollupText = $derived([F.needs.length ? needsRollup(F) : '', tracksRollup(F)].filter(Boolean).join(' · '));
</script>

<div class="w-full px-4 py-6 max-sm:pt-4 sm:px-6" data-page="home" data-truth-page="home" data-home-opt="h3">
	<h1 class="sr-only">Home</h1>
	<div class="hf" data-layout="aside-fluid" data-layout-reason="main's Home: your work beside the Fleet (Luka kept it 2026-12-03)">
		<div class="hf-main" data-home-main>
			<Card icon={GridOutline} title="Your work" padded={false} id="attention">
				{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle" data-board-rollup>{rollupText}{#if F.landedToday}{' · '}<a href={F.landedToday.href} class="relative z-[1] hover:text-fg hover:underline" title={F.landedToday.title} data-landed-today>{F.landedToday.count} landed today ›</a>{/if}</span>{/snippet}
				{#if lanes.length}
					<LaneBoard {lanes} canvas {primaryKey} />
					{#if F.tracks.length > LIMIT}<a href="/changes" class="hf-more t-meta" data-more-changes>{F.tracks.length - LIMIT} more on Changes ›</a>{/if}
				{:else}
					<p class="hf-calm"><FilmMark mark="done" /><span>Nothing needs you, nothing in flight</span></p>
				{/if}
			</Card>
		</div>
		<aside class="hf-side" aria-label="Fleet" data-home-side><FleetFilm trouble={F.fleet.trouble} deploys={F.fleet.deploys} showDeploys={false} builds={F.fleetBuilds} /></aside>
	</div>
</div>

<style>
	.hf { display: flex; flex-direction: column; gap: 16px; }
	.hf-main { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	.hf-side { min-width: 0; }
	@media (min-width: 1024px) {
		.hf { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); align-items: start; gap: 16px; }
	}
	.hf-more { display: flex; align-items: center; min-height: 40px; padding: 0 16px 0 48px; border-top: 1px solid var(--k-line-subtle); color: var(--k-fg-subtle); }
	.hf-more:hover { color: var(--k-fg); }
	.hf-calm { display: flex; align-items: center; gap: 12px; min-height: 48px; margin: 0; padding: 0 16px; font-size: 14px; font-weight: 500; color: var(--k-fg-muted); }
	/* the asks lead the board: their lane is raised like the film's current place */
	.hf-main :global(.bd-lane--need) { background: var(--k-surface); box-shadow: inset 0 0 0 1px var(--k-line-strong); border-radius: 6px; margin: 0 8px; padding: 0 8px; }
	.hf-main :global(.bd-lane--need .bd-title) { font-size: 16px; font-weight: 600; }
</style>
