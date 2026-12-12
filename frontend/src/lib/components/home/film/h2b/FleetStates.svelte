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
	import { fleetStates, lookRows, looksByApp } from './fleet-summary';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import { groupApps, lookCountsByGroup } from '$lib/components/new/label-page';
	import { countWord, paramOf, shortKey } from '$lib/labels/labels';
	import FleetLookRows from './FleetLookRows.svelte';
	import type { HomeState } from '$lib/components/new/data';
	import type { HomeFilm } from '../home-film';
	let { hs, F, bar = true, groupBy = '' }: { hs: HomeState; F: HomeFilm; /** label-grouping: a label key breaks the four counts down per value (one line each, linking to Rollouts filtered to it); '' = the card as it was */ groupBy?: string; /** h3c (film audit 2026-12-04): false = no 4-colour segmented bar (a foreign shape repeating the counts above it) and no mark on Healthy (healthy spends no hue), so the four groups hold one line at 1440 on 200 apps; `/` keeps both until Luka OKs */ bar?: boolean } = $props();
	const S = $derived(fleetStates(environmentsPipeline(hs)));
	/* GROUPED: every app once on its worst state, then counted per label value (an app whose rollouts disagree counts in each of its groups) */
	const GROUPS = $derived.by(() => {
		if (!groupBy) return [];
		const looks = looksByApp(environmentsPipeline(hs));
		const gs = groupApps([...looks.keys()], (a) => a, liveSource()?.rollouts ?? [], groupBy);
		const counts = lookCountsByGroup(looks, gs.map((g) => ({ apps: g.rows })));
		return gs.map((g, i) => ({ ...g, c: counts[i]!, href: g.value ? `/rollouts?${paramOf(groupBy)}=${encodeURIComponent(g.value)}` : null }));
	});
	const groupAria = (title: string, c: { total: number; failing: number }) => [title, countWord(c.total, 'app'), c.failing ? `${c.failing} failing` : ''].filter(Boolean).join(', ');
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
	{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle" data-fleet-rollup>{countWord(S.total, 'app')}</span>{/snippet}
	{#if groupBy}
		<!-- GROUPED (label-grouping 2026-12-12): no card of this shape exists, so it borrows the FleetLookRows row (44px link, mark + figure,
		     hairline between) and the count line's marks. One line per label value: value, its four state counts on four shared tracks, "12 apps". -->
		<ul class="fg m-0 list-none p-0" data-fleet-groups data-group-by={groupBy} data-layout="list">
			{#each GROUPS as g (g.value || '∅')}
				<li><svelte:element this={g.href ? 'a' : 'div'} class="fg-r" href={g.href ?? undefined} data-fleet-group={g.title} aria-label={groupAria(g.title, g.c)}>
					<span class="fg-v" title="{shortKey(groupBy)}: {g.title}">{g.title}</span>
					<span class="fg-c" data-fg-marks>
						<span class="fg-m" class:fg-zero={!g.c.failing}><StatusMark state="failed" /><span class="tabular-nums">{g.c.failing}</span></span>
						<span class="fg-m" class:fg-zero={!g.c.held}><StatusMark state="held" /><span class="tabular-nums">{g.c.held}</span></span>
						<span class="fg-m" class:fg-zero={!g.c.moving}><StatusMark state="deploying" /><span class="tabular-nums">{g.c.moving}</span></span>
						<span class="fg-m" class:fg-zero={!g.c.healthy}><FilmMark mark="done" /><span class="tabular-nums">{g.c.healthy}</span></span>
					</span>
					<span class="fg-n t-meta tabular-nums text-fg-subtle">{countWord(g.c.total, 'app')}</span>
				</svelte:element></li>
			{/each}
		</ul>
	{:else}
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
	{/if}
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
	/* grouped: a narrow card (container < 460) puts the marks on a second line under value + count */
	.fg { container-type: inline-size; }
	.fg > li + li { border-top: 1px solid var(--k-line-subtle); }
	.fg-r { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 0 24px; min-height: 44px; padding: 6px 16px; color: var(--k-fg); }
	a.fg-r:hover { background: var(--k-hover); }
	a.fg-r:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.fg-v { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; line-height: 20px; font-weight: 600; }
	.fg-c { display: grid; grid-template-columns: repeat(4, 3.25rem); gap: 0 4px; }
	.fg-m { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; line-height: 20px; color: var(--k-fg); }
	.fg-zero { color: var(--k-fg-subtle); }
	.fg-n { white-space: nowrap; min-width: 4.5rem; text-align: right; }
	@container (max-width: 459px) {
		.fg-r { grid-template-columns: minmax(0, 1fr) auto; gap: 0 12px; padding-top: 8px; padding-bottom: 8px; }
		.fg-c { grid-column: 1 / -1; grid-row: 2; }
	}
</style>
