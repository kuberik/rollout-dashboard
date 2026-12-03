<svelte:options runes={true} />

<script lang="ts">
	/**
	 * HOME, TAKE H2 "SPOTLIGHT" (exp/home-film, ?opt=h2). One idea: the one thing that needs you is drawn the way the film opens,
	 * as an object with a title row and its environment strip, not as a list item.
	 * The spotlight is the film's first scene in miniature: glyph 32 · app 24/600 · tier tag on a title row, the change's environment
	 * strip at the film's 28 (the place it is at raised, the word beside its mark), the change or failing check, and the one action. Any
	 * further asks follow as 48 rows in the same card. Calm (nothing needs you): your newest change in flight takes the spotlight.
	 * Below it Your changes (48 rows with their strips); the Fleet keeps main's fluid side column.
	 */
	import { InboxOutline, CodeBranchOutline, UndoOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import ApproveButton from '$lib/components/new/ApproveButton.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import FilmMark from './FilmMark.svelte';
	import StopTrack from './StopTrack.svelte';
	import NeedRow from './NeedRow.svelte';
	import ChangeRow from './ChangeRow.svelte';
	import FleetFilm from './FleetFilm.svelte';
	import { homeFilm } from './home-film';
	import { needsRollup, tracksRollup } from './rollups';
	import type { HomeState } from '$lib/components/new/data';
	let { hs }: { hs: HomeState } = $props();
	/** the film keeps a card to one screen: the rest of your changes are one click away on /changes */
	const LIMIT = 6;
	const F = $derived(homeFilm(hs));
	const lead = $derived(F.needs[0] ?? null);
	/* calm: the newest change of yours in flight is the spotlight, and leaves the list below */
	const star = $derived(lead ? null : (F.tracks[0] ?? null));
	const tracks = $derived(star ? F.tracks.slice(1) : F.tracks);
</script>

<div class="w-full px-4 py-6 max-sm:pt-4 sm:px-6" data-page="home" data-truth-page="home" data-home-opt="h2">
	<h1 class="sr-only">Home</h1>
	<div class="hf" data-layout="aside-fluid" data-layout-reason="main's Home: your work beside the Fleet (Luka kept it 2026-12-03)">
		<div class="hf-main" data-home-main>
			{#if lead}
				<Card icon={InboxOutline} title="Needs you" padded={false} id="attention">
					{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle" data-needs-rollup>{needsRollup(F)}</span>{/snippet}
					<div class="sp tap-zone" data-spotlight data-truth-app={lead.app} data-section="attention">
						<div class="sp-title">
							<AppGlyph name={lead.app} size={32} />
							<a href={lead.href} class="tap-link sp-name">{lead.app}</a>
							<Chip role="env" theme={envTheme(lead.tier)} label={lead.tier} wide />
							<span class="sp-act">
								{#if lead.approve}<ApproveButton target={lead.approve} fallbackHref={lead.href} class="btn btn-primary btn-sm" />
								{:else if lead.rollbackHref}<a href={lead.rollbackHref} class="btn btn-secondary btn-sm relative z-[1]" data-action="rollback"><UndoOutline class="h-4 w-4" aria-hidden="true" />Roll back</a>{/if}
							</span>
						</div>
						<div class="sp-strip">
							<StopTrack track={lead.track} size="hero" word={lead.word} recovered={lead.recovered} />
							<span class="sp-fact">
								{#if lead.cause}<span class="sp-mono">{lead.cause}</span>
								{:else if lead.title}{#if lead.ref}<span class="sp-mono">{lead.ref}</span>{/if}<span>{lead.title}</span>{/if}
								{#if lead.age}<span class="sp-age">{lead.age}</span>{/if}
							</span>
						</div>
					</div>
					{#if F.needs.length > 1}
						<ul class="sp-more m-0 list-none p-0">
							{#each F.needs.slice(1) as n (n.key)}<NeedRow row={n} />{/each}
						</ul>
					{/if}
				</Card>
			{:else if star}
				<Card icon={CodeBranchOutline} title="Your newest change" padded={false} id="attention">
					{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle" data-needs-rollup>Nothing needs you</span>{/snippet}
					<div class="sp tap-zone" data-spotlight data-calm-spotlight>
						<div class="sp-title">
							<AppGlyph name={star.app} size={32} />
							<a href={star.href} class="tap-link sp-name sp-name--change">{star.title}</a>
							<span class="sp-ref">{star.ref}</span>
						</div>
						<div class="sp-strip">
							<StopTrack track={star.track} size="hero" word={star.word} recovered={star.recovered} />
							<span class="sp-fact"><span class="sp-age">merged {star.age} ago</span></span>
						</div>
					</div>
				</Card>
			{:else}
				<Card icon={InboxOutline} title="Needs you" padded={false} id="attention">
					{#snippet rollup()}<span class="t-meta text-fg-subtle">All clear</span>{/snippet}
					<p class="hf-calm"><FilmMark mark="done" /><span>Nothing needs you</span></p>
				</Card>
			{/if}
			{#if tracks.length || !star}
				<Card icon={CodeBranchOutline} title="Your changes" padded={false} id="your-changes">
					{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle">{tracksRollup(F)}{#if F.landedToday} · <a href={F.landedToday.href} class="relative z-[1] hover:text-fg hover:underline" title={F.landedToday.title} data-landed-today>{F.landedToday.count} landed today ›</a>{/if}</span>{/snippet}
					{#if tracks.length}
						<ul class="m-0 list-none p-0" data-section="mine">{#each tracks.slice(0, LIMIT) as t (t.key)}<ChangeRow row={t} />{/each}</ul>
						{#if tracks.length > LIMIT}<a href="/changes" class="hf-more t-meta" data-more-changes>{tracks.length - LIMIT} more on Changes ›</a>{/if}
					{:else}
						<p class="hf-calm"><FilmMark mark="notreached" /><span>Nothing of yours in flight</span></p>
					{/if}
				</Card>
			{/if}
		</div>
		<aside class="hf-side" aria-label="Fleet" data-home-side><FleetFilm trouble={F.fleet.trouble} deploys={F.fleet.deploys} /></aside>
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
	.sp { position: relative; display: flex; flex-direction: column; gap: 16px; padding: 20px 16px 24px; }
	.sp:hover { background: var(--k-hover); }
	.sp-title { display: flex; align-items: center; gap: 12px; min-height: 40px; }
	.sp-name { font-size: 24px; font-weight: 600; letter-spacing: -0.02em; line-height: 1.15; color: var(--k-fg); }
	.sp-name--change { min-width: 0; }
	.sp-ref { flex: none; font-family: var(--font-mono, ui-monospace, monospace); font-size: 20px; font-weight: 500; color: var(--k-fg-subtle); }
	.sp-act { margin-left: auto; display: inline-flex; gap: 8px; flex: none; }
	.sp-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 24px; padding-left: 44px; }
	.sp-fact { display: inline-flex; align-items: baseline; gap: 8px; min-width: 0; font-size: 13px; color: var(--k-fg-muted); }
	.sp-mono { font-family: var(--font-mono, ui-monospace, monospace); font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; }
	.sp-age { font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; }
	.sp-more { border-top: 1px solid var(--k-line); }
	@media (max-width: 639.98px) {
		.sp-title { flex-wrap: wrap; }
		.sp-act { margin-left: 0; flex-basis: 100%; order: 3; }
		.sp-strip { padding-left: 0; }
	}
</style>
