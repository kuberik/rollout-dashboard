<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGE JOURNEY (exp/home-h3). Role: "where is my latest change, and how long did each hop take?" One change, drawn as stops on a line:
	 * Merged, Built, then the tiers of its app, a clock under each stop and the hop duration on each connector whose two ends are known.
	 * Why not StopTrack: it draws one app's environments only (no Merged/Built stops, no times). The pill, the connector and the raised
	 * "here" box below are StopTrack `size="hero"`'s CSS copied verbatim (28-tall, radius 6, 32px hairline, tier word 13/500); the only
	 * change is that the connector may grow to hold its hop label. No new shape. A phone stacks the stops vertically (a 5-pill strip does
	 * not fit 390), keeping the same pill and hairline. Reference: Your changes (Card, 47 header), the Spotlight env strip. Model: journey.ts.
	 */
	import { CodeBranchOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import FilmMark from '../FilmMark.svelte';
	import { NOW } from '$lib/components/home/sketch/home-data';
	import { displayTimeZone } from '$lib/timezone.svelte';
	import type { HomeState } from '$lib/components/new/data';
	import type { HomeFilm } from '../home-film';
	import SkeletonBar from '$lib/components/skeleton/SkeletonBar.svelte';
	import { collectJourney, clockOf } from './journey';
	let { hs, F }: { hs: HomeState; F: HomeFilm } = $props();
	const J = $derived(collectJourney(hs));
</script>

<Card icon={CodeBranchOutline} title="Latest change" padded={false} id="change-journey">
	{#snippet rollup()}<span class="t-meta text-fg-subtle">{#if J}{J.app}{:else if F.loading}<SkeletonBar width="w-16" height="h-3" inline />{:else}None yet{/if}</span>{/snippet}
	{#if J}
		<div class="cj tap-zone" data-change-journey>
			<div class="cj-head">
				<AppGlyph name={J.app} size={20} />
				<a href={J.href} class="tap-link cj-title" title="{J.ref} {J.title}">{J.title}</a>
				<span class="cj-ref">{J.ref}</span>
			</div>
			<ol class="cj-track">
				{#each J.stops as s, i (s.id)}
					{#if i > 0}<li class="cj-join" class:cj-join--done={s.kind !== 'next'} aria-hidden="true"><span class="cj-hop" data-hop>{J.hops[i - 1] ?? ''}</span></li>{/if}
					<li class="cj-stop" data-journey-stop={s.id} data-stop-kind={s.kind}>
						<span class="st-stop st-stop--{s.kind}"><span class="st-tier">{s.label}</span><FilmMark mark={s.mark} /></span>
						<span class="cj-at" data-at>{s.at !== null ? clockOf(s.at, NOW.getTime(), displayTimeZone()) : ''}</span>
					</li>
				{/each}
			</ol>
		</div>
	{:else if F.loading}
		<p class="cj-calm cj-sk" aria-hidden="true" data-cj-loading><SkeletonBar width="w-4" height="h-4" /><SkeletonBar width="w-48" height="h-3.5" /></p>
	{:else}
		<p class="cj-calm"><FilmMark mark="notreached" /><span>No change of yours yet</span></p>
	{/if}
</Card>

<style>
	.cj { position: relative; display: flex; flex-direction: column; gap: 16px; padding: 16px; }
	.cj-head { display: flex; align-items: center; gap: 12px; min-width: 0; }
	.cj-title { min-width: 0; font-size: 14px; font-weight: 500; color: var(--k-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.cj-ref { font-family: var(--font-mono, ui-monospace, monospace); font-size: 13px; color: var(--k-fg-subtle); white-space: nowrap; }
	.cj-calm { display: flex; align-items: center; gap: 12px; min-height: 48px; margin: 0; padding: 0 16px; font-size: 14px; font-weight: 500; color: var(--k-fg-muted); }
	.cj-sk { min-height: 114px; }
	.cj-track { display: flex; align-items: flex-start; justify-content: flex-start; margin: 0; padding: 0; list-style: none; }
	.cj-stop { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; flex: none; }
	.cj-at { font-size: 12px; font-weight: 500; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; min-height: 16px; padding-left: 2px; }
	/* the connector: StopTrack's 1px hairline (28 tall box, line at its middle) grown to hold the hop label above the line */
	.cj-join { position: relative; flex: 1 1 32px; min-width: 40px; max-width: 160px; height: 28px; }
	.cj-join::after { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 1px; background: var(--k-line); }
	.cj-join--done::after { background: var(--k-line-strong); }
	.cj-hop { position: absolute; left: 0; right: 0; top: 0; text-align: center; font-size: 11px; font-weight: 500; line-height: 13px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }

	/* ── copied verbatim from StopTrack.svelte (size="hero", from 640px up) ── */
	.st-stop { display: inline-flex; align-items: center; gap: 6px; border-radius: 6px; background: var(--k-subtle); border: 1px solid transparent; white-space: nowrap; }
	.st-tier { font-size: 12px; font-weight: 500; line-height: 16px; color: var(--k-fg-muted); }
	.st-stop--here { background: var(--k-surface); border-color: var(--k-line-strong); box-shadow: 0 1px 2px color-mix(in oklab, var(--k-fg) 8%, transparent); }
	.st-stop--here .st-tier { color: var(--k-fg); }
	.st-stop--next { background: transparent; border-color: var(--k-line); border-style: dashed; }
	.st-stop--next .st-tier { color: var(--k-fg-subtle); }
	.st-stop { height: 28px; padding: 0 10px 0 12px; gap: 8px; }
	.st-tier { font-size: 13px; color: var(--k-fg); }
	.st-stop--next .st-tier { color: var(--k-fg-subtle); }

	/* a phone: the same pills stacked, the clock beside each pill and the hop beside the hairline between */
	@media (max-width: 639.98px) {
		.cj-track { flex-direction: column; align-items: stretch; }
		.cj-stop { flex-direction: row; align-items: center; justify-content: space-between; gap: 12px; }
		.cj-at { padding: 0; }
		.cj-join { flex: none; width: 1px; min-width: 0; height: 24px; margin-left: 20px; background: var(--k-line); }
		.cj-join--done { background: var(--k-line-strong); }
		.cj-join::after { display: none; }
		.cj-hop { left: 12px; right: auto; top: 5px; text-align: left; white-space: nowrap; }
	}
</style>
