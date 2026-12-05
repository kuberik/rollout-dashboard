<svelte:options runes={true} />

<script lang="ts">
	/**
	 * FLEET, TAKE H2B: THE FLEET BY STATE (exp/home-h2). Question: "how is everything else, in one look?". Four counts, every app once on
	 * its worst state (failing · held · moving · healthy), each a mark, a 20/600 figure and one word, each opening /rollouts filtered to it;
	 * under them ONE bar of the same split (settled spends no hue). Then at most three rows that need a look (name, badge, mark: the
	 * count above already says the state, AD r1) and "View all", held to the card's foot so the two columns end level.
	 * Reference: Vercel's usage summary (figures over one bar), Linear's cycle scope bar. Model: fleet-summary.ts `fleetStates`.
	 */
	import { GridOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { environmentsPipeline } from '$lib/components/new/env/pipeline';
	import { SEG_COLOR } from '$lib/components/new/env/stage-model';
	import FilmMark from '../FilmMark.svelte';
	import { fleetStates, lookRows } from './fleet-summary';
	import FleetLookRows from './FleetLookRows.svelte';
	import type { HomeState } from '$lib/components/new/data';
	import type { HomeFilm } from '../home-film';
	let { hs, F, bar = true }: { hs: HomeState; F: HomeFilm; /** h3c (film audit 2026-12-04): false = no 4-colour segmented bar (a foreign shape repeating the counts above it) and no mark on Healthy (healthy spends no hue), so the four groups hold one line at 1440 on 200 apps; `/` keeps both until Luka OKs */ bar?: boolean } = $props();
	const S = $derived(fleetStates(environmentsPipeline(hs)));
	const look = $derived(lookRows(F.fleet.trouble));
	/* "4 Failing" over three rows: the rest is one tap away (stress 18 -> "+15 more") */
	const moreFailing = $derived(Math.max(0, S.failing - look.filter((t) => t.mark === 'failed').length));
	const cells = $derived([
		{ k: 'failing', n: S.failing, word: 'Failing', href: '/rollouts?state=failing', color: SEG_COLOR.failing },
		{ k: 'held', n: S.held, word: 'Held', href: '/rollouts?state=held', color: SEG_COLOR.held },
		{ k: 'moving', n: S.moving, word: 'Moving', href: '/rollouts?state=in-flight', color: SEG_COLOR.moving },
		{ k: 'healthy', n: S.healthy, word: 'Healthy', href: '/rollouts?state=at-rest', color: SEG_COLOR.healthy }
	]);
</script>

<Card icon={GridOutline} title="Rollouts" titleHref="/rollouts" padded={false} class="h-full" bodyClass="flex flex-col">
	{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle" data-fleet-rollup>{S.total} apps</span>{/snippet}
	<div class="fx" class:fx--bare={!bar} data-fleet-states>
		<!-- data-layout="canvas": four counts of one summary side by side (a stat row), not one list split into columns -->
		<ul class="fx-cells m-0 list-none p-0" data-layout="canvas">
			{#each cells as c (c.k)}
				<li><a class="fx-c" href={c.href} data-fleet-count={c.k} class:fx-zero={!c.n}>
					<span class="fx-top">{#if c.k === 'failing'}<StatusMark state="failed" />{:else if c.k === 'held'}<StatusMark state="held" />{:else if c.k === 'moving'}<StatusMark state="deploying" />{:else if bar}<FilmMark mark="done" />{/if}<span class="fx-n tabular-nums">{c.n}</span></span>
					<span class="fx-w">{c.word}</span>
				</a></li>
			{/each}
		</ul>
		{#if bar && S.total}
			<span class="fx-bar" role="img" aria-label={cells.map((c) => `${c.n} ${c.word.toLowerCase()}`).join(', ')}>
				{#each cells.filter((c) => c.n) as c (c.k)}<span style:flex-grow={c.n} style:background={c.color}></span>{/each}
			</span>
		{/if}
	</div>
	<FleetLookRows rows={look} builds={F.fleetBuilds} all="View all on Rollouts ›" words={false} more={moreFailing} moreHref="/rollouts?state=failing" />
</Card>

<style>
	.fx { display: flex; flex-direction: column; gap: 16px; padding: 16px 16px 20px; }
	/* h3c (no bar): the count band is one 48 row, the film's row rhythm (AD h3c r4: 72 tall once the bar was cut) */
	.fx--bare { padding: 6px 16px; }
	/* groups sized to their content (a count and its word never part), whole groups wrap when they cannot fit; never stretched to quarters */
	.fx-cells { display: flex; flex-wrap: wrap; gap: 0 12px; }
	/* a phone card (~326 wide) cannot hold the four groups on one line (demo 347, stress 383): a designed 2x2 at two fixed x instead of a
	   ragged wrap ("12 Healthy" alone on line 2) */
	@media (max-width: 639.98px) {
		.fx-cells { display: grid; grid-template-columns: repeat(2, max-content); gap: 0 24px; }
	}
	.fx-c { display: flex; flex-direction: row; align-items: center; flex-wrap: nowrap; white-space: nowrap; gap: 8px; min-height: 44px; padding: 8px; margin: -4px -8px; border-radius: 8px; }
	.fx-c:hover { background: var(--k-hover); }
	.fx-c:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.fx-top { display: inline-flex; align-items: center; gap: 8px; }
	/* Luka 2026-12-04: no large text except the 24/600 page title; the count is 14/600 beside its mark, the word 13 muted on the same line */
	.fx-n { font-size: 14px; font-weight: 600; line-height: 20px; color: var(--k-fg); }
	.fx-w { font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	.fx-zero .fx-n, .fx-zero .fx-w { color: var(--k-fg-subtle); }
	.fx-bar { display: flex; gap: 2px; height: 6px; border-radius: 3px; overflow: hidden; }
	.fx-bar > span { min-width: 3px; }
</style>
