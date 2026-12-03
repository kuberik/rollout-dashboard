<svelte:options runes={true} />

<script lang="ts">
	/**
	 * HOME, TAKE H2 "SPOTLIGHT" (exp/home-film, ?opt=h2). One idea: the one thing that needs you is drawn the way the film opens, as an
	 * object with a title row and its environment strip, not as a list item.
	 * The spotlight spans the page above main's split (AD r1: the hero in two lines, title row + strip; the change title cannot sit beside a
	 * 24/600 name in the 3fr column at 1440). Title row: glyph 32 · app 24/600 · / the change · who · the one filled button. Strip: the
	 * film's 28 environment strip (the gate on the hop, the place it waits for named "Waiting"), then why it waits beyond you and for how
	 * long, main's two facts. Further asks follow as 48 rows. Below, main's split: Your changes on fixed env tracks (LaneBoard) | Fleet.
	 * Calm (nothing needs you): no spotlight; Your changes leads.
	 */
	import { InboxOutline, CodeBranchOutline, UndoOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import ApproveButton from '$lib/components/new/ApproveButton.svelte';
	import { stateWord } from '$lib/components/new/state-words';
	import FilmMark from './FilmMark.svelte';
	import StopTrack from './StopTrack.svelte';
	import NeedRow from './NeedRow.svelte';
	import LaneBoard from './LaneBoard.svelte';
	import FleetFilm from './FleetFilm.svelte';
	import { homeFilm, lanesOf } from './home-film';
	import { needsRollup, tracksRollup } from './rollups';
	import type { HomeState } from '$lib/components/new/data';
	let { hs }: { hs: HomeState } = $props();
	/** the film keeps a card to one screen: the rest of your changes are one click away on /changes */
	const LIMIT = 10;
	const F = $derived(homeFilm(hs));
	const lead = $derived(F.needs[0] ?? null);
	const lanes = $derived(lanesOf(F, { needs: false, limit: LIMIT }));
	/* the spotlight's place word: the card already says "Needs you" and the button says Approve, so the pill says the state only ("Waiting") */
	const leadWord = $derived(lead ? (lead.failed ? lead.word : stateWord('approval', { compact: true })) : null);
</script>

<div class="w-full px-4 py-6 max-sm:pt-4 sm:px-6" data-page="home" data-truth-page="home" data-home-opt="h2">
	<h1 class="sr-only">Home</h1>
	<div class="hf-stack">
		{#if lead}
			<Card icon={InboxOutline} title="Needs you" padded={false} id="attention">
				{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle" data-needs-rollup>{needsRollup(F)}</span>{/snippet}
				<div class="sp tap-zone" data-spotlight data-truth-app={lead.app} data-section="attention">
					<div class="sp-title">
						<AppGlyph name={lead.app} size={32} />
						<a href={lead.href} class="tap-link sp-name">{lead.app}</a>
						{#if lead.build}<span class="sp-build" data-need-build>{lead.build}</span>{/if}
						{#if lead.title || lead.cause}<span class="sp-slash" aria-hidden="true">/</span><span class="sp-change">{#if lead.ref}<span class="sp-mono">{lead.ref}</span> {/if}{lead.cause ?? lead.title}</span>{/if}
						{#if lead.person}<span class="sp-who">{lead.person}</span>{/if}
						<span class="sp-act">
							{#if lead.approve}<ApproveButton target={lead.approve} fallbackHref={lead.href} class="btn btn-primary btn-sm max-sm:min-h-11" />
							{:else if lead.rollbackHref}<a href={lead.rollbackHref} class="btn btn-secondary btn-sm relative z-[1] max-sm:min-h-11" data-action="rollback"><UndoOutline class="h-4 w-4" aria-hidden="true" />Roll back</a>{/if}
						</span>
					</div>
					<div class="sp-strip">
						<StopTrack track={lead.track} size="hero" word={leadWord} recovered={lead.recovered} />
						{#if lead.why || lead.age}<span class="sp-why">{#if lead.why}<span>{lead.why}</span>{/if}{#if lead.age}<span class="sp-age">{lead.age}</span>{/if}</span>{/if}
					</div>
				</div>
				{#if F.needs.length > 1}
					<ul class="sp-more m-0 list-none p-0">{#each F.needs.slice(1) as n (n.key)}<NeedRow row={n} />{/each}</ul>
				{/if}
			</Card>
		{/if}
		<div class="hf" data-layout="aside-fluid" data-layout-reason="main's Home: your work beside the Fleet (Luka kept it 2026-12-03)">
			<div class="hf-main" data-home-main>
				<Card icon={CodeBranchOutline} title="Your changes" padded={false} id="your-changes">
					{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle">{#if !lead}Nothing needs you{' · '}{/if}{tracksRollup(F)}{#if F.landedToday}{' · '}<a href={F.landedToday.href} class="relative z-[1] hover:text-fg hover:underline" title={F.landedToday.title} data-landed-today>{F.landedToday.count} landed today ›</a>{/if}</span>{/snippet}
					{#if lanes.length}
						<LaneBoard {lanes} />
						{#if F.tracks.length > LIMIT}<a href="/changes" class="hf-more t-meta" data-more-changes>{F.tracks.length - LIMIT} more on Changes ›</a>{/if}
					{:else}
						<p class="hf-calm"><FilmMark mark="notreached" /><span>Nothing of yours in flight</span></p>
					{/if}
				</Card>
			</div>
			<aside class="hf-side" aria-label="Fleet" data-home-side><FleetFilm trouble={F.fleet.trouble} deploys={F.fleet.deploys} showDeploys={false} builds={F.fleetBuilds} /></aside>
		</div>
	</div>
</div>

<style>
	.hf-stack { display: flex; flex-direction: column; gap: 16px; }
	.hf { display: flex; flex-direction: column; gap: 16px; }
	.hf-main { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	.hf-side { min-width: 0; }
	@media (min-width: 1024px) {
		.hf { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); align-items: start; gap: 16px; }
	}
	.hf-more { display: flex; align-items: center; min-height: 40px; padding: 0 16px 0 48px; border-top: 1px solid var(--k-line-subtle); color: var(--k-fg-subtle); }
	.hf-more:hover { color: var(--k-fg); }
	.hf-calm { display: flex; align-items: center; gap: 12px; min-height: 48px; margin: 0; padding: 0 16px; font-size: 14px; font-weight: 500; color: var(--k-fg-muted); }
	.sp { position: relative; display: flex; flex-direction: column; gap: 16px; padding: 20px 16px 24px; }
	.sp:hover { background: var(--k-hover); }
	.sp-title { display: flex; align-items: center; gap: 12px; min-height: 40px; min-width: 0; }
	.sp-name { flex: none; font-size: 24px; font-weight: 600; letter-spacing: -0.02em; line-height: 1.15; color: var(--k-fg); }
	/* the film's "/ 4.45.0": the build in the title row, 20/500 mono (only when the Fleet shows this app on another build) */
	.sp-build { flex: none; font-family: var(--font-mono, ui-monospace, monospace); font-size: 20px; font-weight: 500; color: var(--k-fg-muted); }
	.sp-slash { flex: none; font-size: 20px; color: var(--k-fg-disabled); }
	.sp-change { min-width: 0; font-size: 16px; font-weight: 500; color: var(--k-fg-muted); }
	.sp-mono { font-family: var(--font-mono, ui-monospace, monospace); font-size: 14px; color: var(--k-fg-subtle); }
	.sp-who { flex: none; font-size: 12px; color: var(--k-fg-subtle); }
	.sp-act { margin-left: auto; display: inline-flex; gap: 8px; flex: none; }
	.sp-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 24px; padding-left: 44px; }
	.sp-why { display: inline-flex; align-items: baseline; gap: 12px; min-width: 0; font-size: 13px; color: var(--k-fg-muted); }
	.sp-age { font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; font-variant-numeric: tabular-nums; }
	.sp-more { border-top: 1px solid var(--k-line); }
	@media (max-width: 639.98px) {
		.sp-title { flex-wrap: wrap; row-gap: 4px; }
		.sp-change { flex-basis: calc(100% - 44px); margin-left: 44px; order: 2; }
		/* the film's "/ 4.45.0": the build in the title row, 20/500 mono (only when the Fleet shows this app on another build) */
	.sp-build { flex: none; font-family: var(--font-mono, ui-monospace, monospace); font-size: 20px; font-weight: 500; color: var(--k-fg-muted); }
	.sp-slash { display: none; }
		.sp-who { order: 3; margin-left: 44px; }
		.sp-act { margin-left: 0; flex-basis: 100%; order: 4; }
		.sp-strip { padding-left: 0; }
	}
</style>
