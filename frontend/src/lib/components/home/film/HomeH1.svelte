<svelte:options runes={true} />

<script lang="ts">
	/**
	 * HOME, TAKE H1 "DESK" (exp/home-film, ?opt=h1). One idea: main's Home, redrawn in the film's grammar.
	 * Main's structure is kept (your work on the left, the Fleet as a fluid side column), and every region becomes a film card of one-line
	 * rows: Needs you (48 rows with the one action), Your changes (48 rows, each change's environment strip at its right), Fleet (44 rows).
	 * The focal object is the Needs you card: first in the reading order, the only buttons on the page, the only filled one.
	 */
	import { InboxOutline, CodeBranchOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import FilmMark from './FilmMark.svelte';
	import NeedRow from './NeedRow.svelte';
	import ChangeRow from './ChangeRow.svelte';
	import FleetFilm from './FleetFilm.svelte';
	import { homeFilm } from './home-film';
	import { needsRollup, tracksRollup } from './rollups';
	import type { HomeState } from '$lib/components/new/data';
	let { hs }: { hs: HomeState } = $props();
	/** the film keeps a card to one screen: the rest of your changes are one click away on /changes */
	const LIMIT = 10;
	const F = $derived(homeFilm(hs));
	const firstApproval = $derived(F.needs.findIndex((n) => !!n.approve));
</script>

<div class="w-full px-4 py-6 max-sm:pt-4 sm:px-6" data-page="home" data-truth-page="home" data-home-opt="h1">
	<h1 class="sr-only">Home</h1>
	<div class="hf" data-layout="aside-fluid" data-layout-reason="main's Home: your work beside the Fleet (Luka kept it 2026-12-03)">
		<div class="hf-main" data-home-main>
			<Card icon={InboxOutline} title="Needs you" padded={false} class="hf-focal" id="attention">
				{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle" data-needs-rollup>{needsRollup(F)}</span>{/snippet}
				{#if F.needs.length}
					<ul class="m-0 list-none p-0" data-section="attention">
						{#each F.needs as n, i (n.key)}<NeedRow row={n} primary={i === firstApproval} />{/each}
					</ul>
				{:else}
					<p class="hf-calm" data-needs-calm><FilmMark mark="done" /><span>Nothing needs you</span></p>
				{/if}
			</Card>
			<Card icon={CodeBranchOutline} title="Your changes" padded={false} id="your-changes">
				{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle">{tracksRollup(F)}{#if F.landedToday}{' · '}<a href={F.landedToday.href} class="relative z-[1] hover:text-fg hover:underline" title={F.landedToday.title} data-landed-today>{F.landedToday.count} landed today ›</a>{/if}</span>{/snippet}
				{#if F.tracks.length}
					<ul class="m-0 list-none p-0" data-section="mine">
						{#each F.tracks.slice(0, LIMIT) as t (t.key)}<ChangeRow row={t} />{/each}
					</ul>
					{#if F.tracks.length > LIMIT}<a href="/changes" class="hf-more t-meta" data-more-changes>{F.tracks.length - LIMIT} more on Changes ›</a>{/if}
				{:else}
					<p class="hf-calm"><FilmMark mark="notreached" /><span>Nothing of yours in flight</span></p>
				{/if}
			</Card>
		</div>
		<aside class="hf-side" aria-label="Fleet" data-home-side><FleetFilm trouble={F.fleet.trouble} deploys={F.fleet.deploys} builds={F.fleetBuilds} /></aside>
	</div>
</div>

<style>
	.hf { display: flex; flex-direction: column; gap: 16px; }
	.hf-main { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	.hf-side { min-width: 0; }
	@media (min-width: 1024px) {
		.hf { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); align-items: start; gap: 16px; }
	}
	.hf-more { display: flex; align-items: center; min-height: 40px; padding: 0 16px 0 48px; border-top: 1px solid var(--k-line-subtle); color: var(--k-fg-subtle); }
	.hf-more:hover { color: var(--k-fg); }
	.hf-calm { display: flex; align-items: center; gap: 12px; min-height: 48px; margin: 0; padding: 0 16px; font-size: 14px; font-weight: 500; color: var(--k-fg-muted); }
</style>
