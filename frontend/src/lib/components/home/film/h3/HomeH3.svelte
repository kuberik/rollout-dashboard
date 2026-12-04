<svelte:options runes={true} />

<script lang="ts">
	/**
	 * HOME H3 TAKES (exp/home-h3, Luka 2026-12-03 on h2b: "looks very good" but "just cards with mostly text"; wants new content, real visuals).
	 * Base kept verbatim: the Spotlight with its env strip and the asks queue (NeedsSpotlight, askUrgency). Around it, one take per `opt`:
	 *   h3a "Live"          Now moving (the product's Progress canvas for the one live rollout) · Up next | Fleet
	 *   h3b "Your work"     Journey (your latest change, merged → built → envs, with times) · Your changes | Delivery pulse
	 *   h3c "Estate pulse"  Deploys (the product's ActivityChart, 14 days, today by env) · Up next | Fleet
	 * Every component is the same size at 10 or 1,000 deploys a day (FILM-BAR §5c). Spec: .work/review/film-restyle/home-h3/SPEC.md.
	 */
	import NeedsSpotlight from '../h2b/NeedsSpotlight.svelte';
	import YourChanges from '../h2b/YourChanges.svelte';
	import FleetStates from '../h2b/FleetStates.svelte';
	import NowMoving from './NowMoving.svelte';
	import UpNext from './UpNext.svelte';
	import ChangeJourney from './ChangeJourney.svelte';
	import DeliveryPulse from './DeliveryPulse.svelte';
	import EnvPulse from './EnvPulse.svelte';
	import { collectJourney } from './journey';
	import type { HomeFilm } from '../home-film';
	import type { HomeState } from '$lib/components/new/data';
	let { hs, F, opt }: { hs: HomeState; F: HomeFilm; opt: 'h3a' | 'h3b' | 'h3c' } = $props();
	/* one fact once: the change the Journey draws is not also a row under Your changes */
	const jKey = $derived(opt === 'h3b' ? (collectJourney(hs)?.key ?? null) : null);
	const Fb = $derived(jKey ? { ...F, tracks: F.tracks.filter((t) => t.key !== jKey), counts: { ...F.counts, tracks: F.tracks.filter((t) => t.key !== jKey).length } } : F);
</script>

<div class="h3" data-home-take={opt}>
	{#if F.needs.length}<NeedsSpotlight {F} />{/if}
	{#if opt === 'h3a'}
		<!-- r4 (AD r3: the failures fell below the fold under a full-width live canvas): the live canvas sits beside the Fleet, then Your changes beside Up next.
		     Phone order: Spotlight, live canvas, Fleet, Your changes, Up next -->
		<div class="h3-split" data-layout="aside-fluid" data-layout-reason="the live canvas beside the Fleet: different content, both fluid">
			<div class="h3-main"><NowMoving {hs} {F} /></div>
			<aside class="h3-side" aria-label="Fleet"><FleetStates {hs} {F} /></aside>
		</div>
		<div class="h3-split" data-layout="aside-fluid" data-layout-reason="your changes beside what happens next: different content, both fluid">
			<div class="h3-main"><YourChanges {F} calmPrefix={!F.needs.length} /></div>
			<aside class="h3-side" aria-label="Up next"><UpNext {hs} {F} /></aside>
		</div>
	{:else if opt === 'h3b'}
		<ChangeJourney {hs} {F} />
		<div class="h3-split" data-layout="aside-fluid" data-layout-reason="your changes beside the team's delivery pulse: different content, both fluid">
			<div class="h3-main"><YourChanges F={Fb} calmPrefix={!F.needs.length} fill /></div>
			<aside class="h3-side" aria-label="Delivery pulse"><DeliveryPulse /></aside>
		</div>
	{:else}
		<!-- r4 (AD r3: the failures fell below the fold under a full-width deploys chart): the deploys chart sits beside the Fleet, then Your changes beside Up next.
		     Phone order: Spotlight, deploys chart, Fleet, Your changes, Up next -->
		<div class="h3-split" data-layout="aside-fluid" data-layout-reason="the deploys chart beside the Fleet: different content, both fluid">
			<div class="h3-main"><EnvPulse /></div>
			<aside class="h3-side" aria-label="Fleet"><FleetStates {hs} {F} /></aside>
		</div>
		<div class="h3-split" data-layout="aside-fluid" data-layout-reason="your changes beside what happens next: different content, both fluid">
			<div class="h3-main"><YourChanges {F} calmPrefix={!F.needs.length} /></div>
			<aside class="h3-side" aria-label="Up next"><UpNext {hs} {F} /></aside>
		</div>
	{/if}
</div>

<style>
	.h3 { display: flex; flex-direction: column; gap: 24px; }
	.h3-split { display: flex; flex-direction: column; gap: 16px; }
	/* cards take their own height (SPEC-R2 D5): no stretch; YourChanges (h3b) keeps its own `fill` */
	.h3-main, .h3-side { min-width: 0; display: flex; flex-direction: column; }
	/* r3 (FILM-BAR "too minimal", 2026-12-04): h2b's Your changes stays; Up next stacks under it */
	.h3-main { gap: 16px; }
	@media (min-width: 1024px) {
		.h3-split { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); align-items: start; gap: 16px; }
	}
</style>
