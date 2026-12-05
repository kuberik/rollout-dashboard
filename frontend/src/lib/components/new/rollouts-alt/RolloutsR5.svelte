<svelte:options runes={true} />

<script lang="ts">
	/**
	 * /ROLLOUTS r5 "VIEWS" (?opt=r5; WHY.md 7.6). Role: the same filtered set seen three ways, because "find" differs: by name (List), by where
	 * (Environments), by look (Cards). The operator searches with the one QueryBar; a SegmentedControl (URL ?view=) picks the lens. All three views
	 * read ONE set, dirPage(...).shown, so the counts agree and a filter never changes between views.
	 * Reference: Rollouts.svelte's filter plumbing, Card + SectionHeader, DirRow (r4's row) for List, film env tag. New by design: the env card
	 * (R5EnvCard) and the tile (R5Tile), see their comments. Text budget: no stat strip, no env strip above the env cards (Environments = cards only).
	 * Environments: cards stack (sections), `data-layout="sections"` columns from 1800 since each row stays one line. Cards: `data-layout="grid"`,
	 * auto-fill minmax(280px, 1fr), cap 60 + "Show more" in place. List: one Card, one column, cap 50.
	 */
	import { ListOutline, GridOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import SegmentedControl from '$lib/components/SegmentedControl.svelte';
	import RolloutFilters from '../rollouts/RolloutFilters.svelte';
	import { queryString, EMPTY_QUERY, type FilterQuery } from '$lib/components/filter/filter-model';
	import { parseFilter, filterParams } from '../rollouts-filter';
	import { rolloutsList } from '../rollouts-page';
	import { now } from '$lib/stores/time';
	import { NOW } from '../data';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { dirPage } from './dir-model';
	import DirRow from './DirRow.svelte';
	import R5EnvCard from './R5EnvCard.svelte';
	import R5Tile from './R5Tile.svelte';
	import { VIEWS, parseView, envGroups, cap, rollup as rollupText, CARDS_CAP, ENV_CAP, type View } from './r5-model';
	import type { PageProps } from '../pages';

	let { state: hs }: PageProps = $props();
	const nowMs = $derived((void $now, NOW.getTime()));
	const P = $derived(rolloutsList(hs));
	let f = $state<FilterQuery>(parseFilter(page.url.searchParams));
	let view = $state<View>(parseView(page.url.searchParams));
	let written = page.url.search;
	function write(next: URLSearchParams) {
		written = queryString(next);
		void goto(`${page.url.pathname}${written}${page.url.hash}`, { replaceState: true, keepFocus: true, noScroll: true });
	}
	function setFilter(next: FilterQuery) { f = next; write(filterParams(page.url.searchParams, next)); }
	function setView(v: View) {
		view = v;
		const sp = new URLSearchParams(page.url.searchParams);
		if (v === 'list') sp.delete('view'); else sp.set('view', v);
		write(sp);
	}
	$effect(() => {
		const cur = page.url.search;
		if (cur === written) return;
		written = cur;
		f = parseFilter(page.url.searchParams);
		view = parseView(page.url.searchParams);
	});
	const D = $derived(dirPage(hs, nowMs, f, 'state'));
	const G = $derived(envGroups(D.shown));
	const failing = $derived(D.shown.filter((i) => i.state === 'failing').length);
	let moreCards = $state(false);
	let moreList = $state(false);
	const C = $derived(cap(D.shown, CARDS_CAP, moreCards));
	const L = $derived(cap(D.shown, ENV_CAP, moreList));
</script>

<div class="w-full px-4 py-6 sm:px-6">
	<div class="flex min-w-0 flex-col gap-4" data-rollouts-page data-r5>
		<h1 class="sr-only">Rollouts</h1>

		{#if !D.empty}
			<div class="top" data-r5-top>
				<div class="qb min-w-0"><RolloutFilters {P} filter={f} onchange={setFilter} /></div>
				<SegmentedControl options={VIEWS} value={view} onChange={setView} label="View" class="seg-top" />
			</div>
		{/if}

		{#if D.empty}
			<div class="empty" data-list-empty><ListOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" /><p class="t-ui text-fg">No rollouts yet</p></div>
		{:else if !D.shown.length}
			<div class="empty" data-list-empty data-filter-empty>
				<p class="t-ui text-fg">No rollouts match</p>
				<button type="button" class="btn btn-secondary" onclick={() => setFilter(EMPTY_QUERY)}>Clear filters</button>
			</div>
		{:else if view === 'envs'}
			<div class="envs" data-layout="sections" data-layout-reason="One card per environment: different environments, different content" data-r5-view="envs">
				{#each G as g (g.tier)}<R5EnvCard group={g} />{/each}
			</div>
		{:else if view === 'cards'}
			<section data-r5-view="cards" data-rollout-list class="min-w-0">
				<!-- the card-title role (14/600) over the grid, not the 16/600 section heading: no text above 14 but the page title (FILM-BAR hard rule) -->
				<div class="ch"><GridOutline class="h-4 w-4 shrink-0 text-fg-muted" aria-hidden="true" /><h2 class="t-card-title text-fg">Rollouts</h2><span class="t-card-rollup tabular-nums text-fg-subtle">{rollupText(D.shown.length, failing)}</span></div>
				<ul class="grid" data-layout="grid" data-layout-reason="Rollout cards: one card per rollout, fluid columns">
					{#each C.shown as i (i.key)}<R5Tile item={i} />{/each}
				</ul>
				{#if C.more || (moreCards && D.shown.length > CARDS_CAP)}<div class="more"><button type="button" class="btn btn-secondary" aria-expanded={moreCards} onclick={() => (moreCards = !moreCards)}>{moreCards ? 'Show fewer' : `Show ${C.more} more`}</button></div>{/if}
			</section>
		{:else}
			<section data-r5-view="list" data-rollout-list class="min-w-0">
				<Card icon={ListOutline} title="Rollouts" padded={false}>
					{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle">{rollupText(D.shown.length, failing)}</span>{/snippet}
					<div class="dir-rg" data-row-grid><section class="dir-gp"><ul class="dir-rows">{#each L.shown as i (i.key)}<DirRow item={i} showSpark={false} showVersion={false} />{/each}</ul></section></div>
					{#if L.more || (moreList && D.shown.length > ENV_CAP)}<div class="more"><button type="button" class="btn btn-secondary btn-sm" aria-expanded={moreList} onclick={() => (moreList = !moreList)}>{moreList ? 'Show fewer' : `Show ${L.more} more`}</button></div>{/if}
				</Card>
			</section>
		{/if}
	</div>
</div>

<style>
	.ch { display: flex; align-items: center; gap: 8px; min-height: 32px; margin-bottom: 12px; }
	.ch h2 { margin: 0; }
	.ch .t-card-rollup { margin-left: auto; }
	.top { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
	.qb { flex: 1 1 320px; }
	:global(.seg-top) { flex: none; }
	@media (max-width: 639.98px) { :global(.seg-top) { display: flex; width: 100%; } :global(.seg-top .seg-btn) { flex: 1 1 0; } }
	.envs { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
	@media (min-width: 1800px) { .envs { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
	@media (min-width: 3200px) { .envs { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); gap: 16px; list-style: none; margin: 0; padding: 0; }
	.more { padding: 16px 0 0; }
	.more .btn { min-height: 44px; }
	.empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 32px 16px; border: 1px solid var(--k-line); border-radius: 8px; }
	.empty p { margin: 0; }
</style>
