<svelte:options runes={true} />

<script lang="ts">
	/**
	 * FLEET, TAKE H2C: ELSEWHERE, BY CAUSE (exp/home-h2). Question: "what is wrong elsewhere, and why?". Not a list of rollouts: one row
	 * per CAUSE (fleet-summary.ts `causeGroups`, worst first), mark · the cause in the product's words · the apps it touches (names, at most
	 * three, then +N) · the count. Settled apps fold to one closing row. Every word neutral; hue on the mark only (§5a).
	 */
	import { GridOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import FilmMark from '../FilmMark.svelte';
	import { causeGroups, fleetStatesOf } from './fleet-summary';
	import type { HomeState } from '$lib/components/new/data';
	import type { HomeFilm } from '../home-film';
	let { hs, F }: { hs: HomeState; F: HomeFilm } = $props();
	const groups = $derived(causeGroups(F.fleet.trouble));
	const S = $derived(fleetStatesOf(hs));
	const SHOW = 2;
</script>

<Card icon={GridOutline} title="Fleet" padded={false}>
	{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle" data-fleet-rollup>{S.total} apps</span>{/snippet}
	<ul class="m-0 list-none p-0" data-fleet-causes>
		{#each groups as g (g.key)}
			<li class="fc" data-fleet-cause={g.word}>
				<FilmMark mark={g.mark} recovered={g.recovered} />
				<span class="fc-word">{g.word}</span>
				<span class="fc-apps">{#each g.rows.slice(0, SHOW) as r, k (r.key)}{#if k}<span class="fc-sep" aria-hidden="true">·</span>{/if}<a href={r.href} class="fc-app" title={r.places.map((p) => p.tier).join(', ')}>{r.app}</a>{/each}{#if g.rows.length > SHOW}<span class="fc-sep" aria-hidden="true">·</span><a href="/rollouts" class="fc-app fc-plus">+{g.rows.length - SHOW}</a>{/if}</span>
				<span class="fc-n tabular-nums">{g.rows.length}</span>
			</li>
		{/each}
		<li class="fc fc-rest" data-fleet-cause="healthy"><FilmMark mark="done" /><span class="fc-word">{S.healthy} healthy</span><a href="/rollouts" class="fc-all t-meta" data-fleet-all>View all ›</a></li>
	</ul>
</Card>

<style>
	.fc { display: grid; grid-template-columns: 16px auto minmax(0, 1fr) auto; align-items: center; column-gap: 12px; min-height: 44px; padding: 6px 16px; border-top: 1px solid var(--k-line-subtle); }
	.fc:first-child { border-top: 0; }
	.fc-word { font-size: 14px; font-weight: 500; color: var(--k-fg); white-space: nowrap; }
	.fc-apps { min-width: 0; display: flex; flex-wrap: wrap; align-items: baseline; justify-content: flex-end; gap: 2px 6px; font-size: 13px; color: var(--k-fg-muted); }
	.fc-app { color: var(--k-fg-muted); white-space: nowrap; }
	.fc-app:hover { color: var(--k-fg); text-decoration: underline; }
	.fc-plus { color: var(--k-fg-subtle); }
	.fc-sep { color: var(--k-fg-disabled); }
	.fc-n { min-width: 20px; text-align: right; font-size: 12px; font-weight: 500; color: var(--k-fg-subtle); }
	.fc-rest { grid-template-columns: 16px auto minmax(0, 1fr); }
	.fc-rest .fc-word { color: var(--k-fg-muted); }
	.fc-all { justify-self: end; color: var(--k-fg-subtle); }
	.fc-all:hover { color: var(--k-fg); }
	@media (max-width: 639.98px) {
		.fc { grid-template-columns: 16px minmax(0, 1fr) auto; row-gap: 2px; padding: 8px 16px; }
		.fc-apps { grid-column: 2 / 4; grid-row: 2; justify-content: flex-start; }
		.fc-n { grid-column: 3; grid-row: 1; }
	}
</style>
