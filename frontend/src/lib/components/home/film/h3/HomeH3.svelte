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
	import NextLanded from './NextLanded.svelte';
	import { page } from '$app/state';
	import { urlLabelKeys } from '$lib/labels/labels';
	import { nowMoving } from './now-moving';
	import type { HomeFilm } from '../home-film';
	import type { HomeState } from '$lib/components/new/data';
	let { hs, F, opt, groupBy = '' }: { hs: HomeState; F: HomeFilm; opt: 'h3a' | 'h3b' | 'h3c'; /** label-grouping: the label key the Fleet card breaks its counts down by ('' = none) */ groupBy?: string } = $props();
	/* h3c's side slot under the Fleet (Luka 18:27 on Up next: "not sure what it does or is it even useful. could we put anything else?"):
	   ?next=landed | pulse | windows, the same slot and column, nothing else on the page moves. Default stays Up next. */
	/* Luka 2026-12-05 21:08 picked Landed: it is h3c's default; pulse, windows and the old Up next stay reachable by ?next= */
	/* the delivery stats are the hub's fleet-wide daily aggregate (no label on the wire): under a label filter they would count apps the page has filtered out, so those two cards are not drawn */
	const labelFiltered = $derived(urlLabelKeys(page.url.searchParams).length > 0);
	const NEXTS = ['landed', 'pulse', 'windows', 'upnext'] as const;
	const next = $derived(NEXTS.find((n) => n === page.url.searchParams.get('next')) ?? 'landed');
	/* one fact once: the change the Journey draws is not also a row under Your changes */
	const jKey = $derived(opt === 'h3b' ? (collectJourney(hs)?.key ?? null) : null);
	/* h3a: the ONE pick the live canvas draws, derived once; its next wave sits on the tiles, so Up next drops that row (no pop after paint) */
	const moving = $derived(opt === 'h3a' ? nowMoving(hs, F) : undefined);
	const Fb = $derived(jKey ? { ...F, tracks: F.tracks.filter((t) => t.key !== jKey), counts: { ...F.counts, tracks: F.tracks.filter((t) => t.key !== jKey).length } } : F);
</script>

<div class="h3" data-home-take={opt}>
	{#if F.needs.length}<NeedsSpotlight {F} />{/if}
	{#if opt === 'h3a'}
		<!-- r4 (AD r3: failures fell below the fold under a full-width live canvas): two fluid columns, each stacking on its own (no stretched cards):
		     main = live canvas, Your changes; side = Fleet, Up next. Phone order: Spotlight, live canvas, Fleet, Your changes, Up next -->
		<div class="h3-split h3-cols" data-layout="aside-fluid" data-layout-reason="the live canvas and your changes beside the Fleet and what happens next: different content, both fluid">
			<div class="h3-main"><div class="o1"><NowMoving {hs} {F} {moving} /></div><div class="o3"><YourChanges {F} calmPrefix={!F.needs.length} /></div></div>
			<aside class="h3-side" aria-label="Rollouts and what happens next"><div class="o2"><FleetStates {hs} {F} {groupBy} /></div><div class="o4"><UpNext {hs} {F} drawn={moving?.pick?.app ?? null} /></div></aside>
		</div>
	{:else if opt === 'h3b'}
		<ChangeJourney {hs} {F} />
		<div class="h3-split" data-layout="aside-fluid" data-layout-reason="your changes beside the team's delivery pulse: different content, both fluid">
			<div class="h3-main"><YourChanges F={Fb} calmPrefix={!F.needs.length} fill /></div>
			<aside class="h3-side" aria-label="Delivery pulse"><DeliveryPulse /></aside>
		</div>
	{:else}
		<!-- r4 (AD r3: failures fell below the fold under a full-width deploys chart): two fluid columns, each stacking on its own (no stretched cards):
		     main = deploys chart, Your changes; side = Fleet, Up next. Phone order: Spotlight, deploys chart, Fleet, Your changes, Up next -->
		<div class="h3-split h3-cols" data-layout="aside-fluid" data-layout-reason="the deploys chart and your changes beside the Fleet and what happens next: different content, both fluid">
			<div class="h3-main">{#if !labelFiltered}<div class="o1"><EnvPulse /></div>{/if}<div class="o3"><YourChanges {F} calmPrefix={!F.needs.length} landedApart={next === 'landed'} /></div></div>
			<aside class="h3-side" aria-label={next === 'landed' ? 'Rollouts and what landed' : next === 'pulse' ? 'Rollouts and delivery pulse' : next === 'windows' ? 'Rollouts and deploy windows' : 'Rollouts and what happens next'}><div class="o2"><FleetStates {hs} {F} bar={false} {groupBy} /></div><div class="o4" data-home-next={next}>{#if next === 'landed'}<NextLanded {hs} {F} />{:else if next === 'pulse'}{#if !labelFiltered}<DeliveryPulse days={7} line />{/if}{:else if next === 'windows'}<UpNext {hs} {F} only="window" cap={8} />{:else}<UpNext {hs} {F} />{/if}</div></aside>
		</div>
	{/if}
</div>

<style>
	.h3 { display: flex; flex-direction: column; gap: 24px; }
	.h3-split { display: flex; flex-direction: column; gap: 16px; }
	/* cards take their own height (SPEC-R2 D5): no stretch; YourChanges (h3b) keeps its own `fill` */
	.h3-main, .h3-side { min-width: 0; display: flex; flex-direction: column; }
	/* r3 (FILM-BAR "too minimal", 2026-12-04): h2b's Your changes stays; Up next stacks under it */
	.h3-main, .h3-side { gap: 16px; }
	/* phone: the columns dissolve so the Fleet (failures) comes right after the centrepiece */
	@media (max-width: 1023.98px) { .h3-cols { display: flex; flex-direction: column; gap: 16px; } .h3-cols > .h3-main, .h3-cols > .h3-side { display: contents; } .o1 { order: 1; } .o2 { order: 2; } .o3 { order: 3; } .o4 { order: 4; } }
	@media (min-width: 1024px) {
		.h3-split { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); align-items: start; gap: 16px; }
	}
	/* h3c from 1280: the side column never narrower than the Fleet's one count line (four groups at 200 apps, ~400 + 32 gutter); fluid above */
	@media (min-width: 1280px) { .h3-cols { grid-template-columns: minmax(0, 3fr) minmax(432px, 2fr); } }
</style>
