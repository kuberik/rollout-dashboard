<svelte:options runes={true} />

<script lang="ts">
	import { queryString } from '$lib/components/filter/filter-model';
	/**
	 * ROLLOUTS (r39 build, 2026-11-08; mock .work/home-r34/direction/r39/rollouts.html, FINAL.md "Rollouts", LANGUAGE.md §1/§5/§7).
	 * The operator's question: "what failed, what needs me, what is moving, what is waiting".
	 * ONE page template, three bands: the failure banner (the page's one StatementBanner) -> Attention (kit compact cards) -> "All rollouts"
	 * (one list card: In flight / Waiting / Held groups of strand rows, then the At rest group of quiet rows). No page title, no header facts.
	 * 2026-11-21 (owner, R1-R7): from `lg` the list sits in the tab Overview's split (3fr main | 22rem+ rail): main = "All rollouts" header, the filter bar
	 * (ONE query bar, filter/QueryBar.svelte: key:value tokens + free words, rollouts-filter.ts, URL-held) and ONE list card (never two columns, at any width); the rail =
	 * Recent deploys + Deploy cadence (a rail, since removed). The banner and Attention stay full width ABOVE the split and are never filtered away; the filter
	 * narrows the list only. Below `lg` the rail stacks under the list. Every row, At rest included, draws its step strand. References: StatementBanner via FailureBanner (the tab's banner, `change` line), SectionHeader (icon · 16/600 · rollup), AttentionBand/Card, the
	 * StrandRow list card (kit `.lc` / `.lr`). A rollout in the banner or in Attention is not repeated in the groups; the header counts say so.
	 * All composition lives in rollouts-page.ts (unit-tested); this file draws.
	 * SHIP LANE (owner 2026-11-30: "/rollouts doesn't need attention cards"; "most pages don't need sidebars"): Attention and the rail are gone.
	 * The page is ONE focal column: the banner states the lead failure and holds the page's one primary Roll back; below it ONE list
	 * (rolloutsList): Also failing (each with a quiet Roll back, shown on hover / focus with a pointer, always on touch) · In flight · Waiting
	 * (your approvals first) · Held · At rest. No rail at any width (Luka 2026-11-30: "on big screens the sidebar is fixed, which is weird"): Recent deploys live on /activity; Deploy cadence is dropped.
	 */
	import { GridOutline, ListOutline } from 'flowbite-svelte-icons';
	import FailureBanner from './FailureBanner.svelte';
	import SectionHeader from '$lib/components/SectionHeader.svelte';
	import ChangeRowItem from './rollouts/ChangeRowItem.svelte';
	import RestAppRow from './rollouts/RestAppRow.svelte';
	import { changesList, shortCheck } from './rollouts/change-rows';
	import ListCard from './ListCard.svelte';
	import { truthAttrs, heldCauses } from './data';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import { heldChain, fleetGraph } from './held-chain';
	import { rolloutsList } from './rollouts-page';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import RolloutFilters from './rollouts/RolloutFilters.svelte';
	import RolloutsSide from './rollouts/RolloutsSide.svelte';
	import { parseFilter, filterParams, filterList, EMPTY_QUERY } from './rollouts-filter';
	import type { FilterQuery } from '$lib/components/filter/filter-model';
	import type { PageProps } from './pages';

	let { state: hs }: PageProps = $props();
	const P = $derived(rolloutsList(hs));
	/* An old /rollouts?state=held link redirects to /rollouts#held, but the sections render once the fleet has answered, after the browser
	   already tried the anchor and found nothing: scroll to the section the hash names as soon as it exists (once per hash, so a person who
	   scrolls away is not pulled back by the next fleet update). */
	let scrolledTo = '';
	$effect(() => {
		void P.groups.length; void P.rest.length;
		const id = typeof location === 'undefined' ? '' : decodeURIComponent(location.hash.slice(1));
		if (!id || id === scrolledTo) return;
		const el = document.getElementById(id);
		if (!el) return;
		scrolledTo = id;
		el.scrollIntoView({ block: 'start' });
	});
	/* the filter lives in the URL (?q=&state=&env=&ns=). `f` is what the page reads; typing updates it at once and the URL follows (replaceState, focus kept).
	   An address that changes from outside (a palette link, back/forward) is adopted, but never the echo of the address this page just wrote itself. */
	let f = $state<FilterQuery>(parseFilter(page.url.searchParams));
	let written = page.url.search;
	function setFilter(next: FilterQuery) {
		f = next;
		written = queryString(filterParams(page.url.searchParams, next));
		void goto(`${page.url.pathname}${written}${page.url.hash}`, { replaceState: true, keepFocus: true, noScroll: true });
	}
	$effect(() => {
		const cur = page.url.search;
		if (cur === written) return;
		written = cur;
		f = parseFilter(page.url.searchParams);
	});
	const F = $derived(filterList(P, f));
	/* zero terms are dropped everywhere; a rollup is never empty ("0 rollouts" when nothing matches) */
	const nFailing = $derived((F.counts.failing ?? 0) + (P.banner ? 1 : 0));
	const allRollup = $derived.by(() => {
		const parts: (string | { text: string; fold?: boolean; ink?: 'danger' })[] = [
			/* the banner's lead counts with the list's Also failing rows; the rollup speaks the group words; a phone keeps failing, held and at rest
			   (in flight and waiting fold there: their group headers sit just below; SectionHeader never folds the last part) */
			...(nFailing ? [{ text: `${nFailing} failing`, ink: 'danger' as const }] : []),
			...(F.counts.moving ? [{ text: `${F.counts.moving} in flight`, fold: true }] : []),
			...(F.counts.waiting ? [{ text: `${F.counts.waiting} waiting`, fold: true }] : []),
			...(F.counts.held ? [`${F.counts.held} held`] : []),
			...(F.counts.rest ? [`${F.counts.rest} at rest`] : [])
		];
		return parts.length ? parts : ['0 rollouts'];
	});
	/* the banner keeps the shared FailureBanner; only its check line is passed in short (Luka 2026-12-04: no raw check names) */
	const b = $derived(P.banner ? { ...P.banner, check: shortCheck(P.banner.row.app, P.banner.check) ?? null, evidence: P.banner.evidence ? { ...P.banner.evidence, check: shortCheck(P.banner.row.app, P.banner.evidence.check)! } : P.banner.evidence } : null);
	/* one row per change; At rest one row per app, capped so the list is the same size at any volume (FILM-BAR §5c) */
	const C = $derived(changesList({ ...P, ...F }));
	const REST_CAP = 10;
	/* In flight is the one group that grows with deploy volume (nothing in it needs a person): the newest 10, the rest behind one fold (never a fold that hides one or two rows) */
	const FLIGHT_CAP = 10;
	let flightAll = $state(false);
	let restAll = $state(false);
	const restShown = $derived(restAll ? C.restByApp : C.restByApp.slice(0, REST_CAP));
	/** a holder that is itself held (dependency chain): one quiet line under the Held group; none when there is no chain */
	const chain = $derived(heldChain(heldCauses(hs), fleetGraph(liveSource())));
	/* the FLUID side column (aside-fluid, 3fr | 1fr from the 1440 viewport; under the list below it): Recent deploys, capped (Luka 2026-11-30:
	   "either needs to have a sidebar or offer more information on each rollout on bigger screen"; main's side column, restored as a fluid column) */
	const src = $derived(liveSource());
</script>

<div class="w-full px-4 py-6 sm:px-6">
	<div class="flex min-w-0 flex-col gap-8" data-rollouts-page>
		{#if b}
			<div class="contents" data-truth-kind="banner" data-truth-app={b.row.app} data-truth-href={b.row.href} data-truth-group={b.row.group} {...truthAttrs(b.row)}>
			<FailureBanner {b} />
			</div>
		{/if}

		<div class="split min-w-0" data-rollouts-split data-layout="aside-fluid" data-layout-reason="Recent deploys: what landed, beside the list of what is moving (different content)">
		<section id="all-rollouts" class="min-w-0" data-section="all" data-rollout-list>
			<SectionHeader title="All rollouts" icon={GridOutline} rollup={allRollup} />
			{#if P.groups.length || P.rest.length}
				<div class="mb-4"><RolloutFilters {P} filter={f} onchange={setFilter} /></div>
			{/if}
			{#if F.groups.length || F.rest.length}
				<ListCard>
					{#each C.cgroups as g (g.key)}
						<section class="lc-g" id={g.key === 'moving' ? 'in-flight' : g.key} data-group={g.word}>
							<div class="lc-gh"><span class="lc-gt">{g.word}</span><span class="lc-gn">{g.places}</span></div>
							<ul class="lc-rows">{#each g.key === 'moving' && !flightAll && g.rows.length > FLIGHT_CAP + 2 ? g.rows.slice(0, FLIGHT_CAP) : g.rows as r (r.key)}<ChangeRowItem row={r} />{/each}</ul>
							{#if g.key === 'moving' && g.rows.length > FLIGHT_CAP + 2}<div class="rest-more"><button type="button" class="nav-link t-meta" aria-expanded={flightAll} data-flight-more onclick={() => (flightAll = !flightAll)}>{flightAll ? 'Show fewer' : `${g.rows.length - FLIGHT_CAP} more in flight`}</button></div>{/if}
							{#if g.key === 'held' && chain.length}
								<div class="chain" data-held-chain>
									{#each chain as c (c.text)}
										<p class="t-meta text-fg-subtle">{c.provider} is itself waiting on {#if c.href}<a href={c.href} class="chain-a">{c.upstream}</a>{:else}{c.upstream}{/if}</p>
									{/each}
								</div>
							{/if}
						</section>
					{/each}
					{#if F.rest.length}
						<section class="lc-g" id="at-rest" data-group="At rest">
							<div class="lc-gh"><span class="lc-gt">At rest</span><span class="lc-gn">{F.rest.length}</span><span class="lc-gr">{C.restByApp.length} app{C.restByApp.length === 1 ? "" : "s"}</span></div>
							<ul class="lc-rows">{#each C.restByApp.length > REST_CAP + 2 ? restShown : C.restByApp as a (a.key)}<RestAppRow app={a} />{/each}</ul>
							{#if C.restByApp.length > REST_CAP + 2}<div class="rest-more"><button type="button" class="nav-link t-meta" aria-expanded={restAll} data-rest-more onclick={() => (restAll = !restAll)}>{restAll ? 'Show fewer' : `${C.restByApp.length - REST_CAP} more apps at rest`}</button></div>{/if}
						</section>
					{/if}
				</ListCard>
			{:else if P.groups.length || P.rest.length}
				<div class="empty" data-list-empty data-filter-empty>
					<ListOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
					<p class="t-ui text-fg">No rollouts match</p>
					<p class="t-meta text-fg-subtle">Nothing in the list fits this search and these filters.</p>
					<button type="button" class="btn btn-secondary btn-sm mt-3" onclick={() => setFilter(EMPTY_QUERY)}>Clear filters</button>
				</div>
			{:else}
				<div class="empty" data-list-empty>
					<ListOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
					<p class="t-ui text-fg">No rollouts yet</p>
					<p class="t-meta text-fg-subtle">Rollouts appear here as soon as one is deployed.</p>
				</div>
			{/if}
		</section>
		{#if src}<aside class="side-col min-w-0" aria-label="Recent deploys" data-rollouts-side><RolloutsSide rollouts={src.rollouts} environments={src.environments} /></aside>{/if}
		</div>
	</div>
</div>

<style>
	section { scroll-margin-top: 16px; }
	/* the side column is FLUID (fr, grows with the screen) from the 1440 viewport (a ~1150px body); below that it follows the list */
	.split { display: flex; flex-direction: column; gap: 32px; }
	@media (min-width: 1400px) {
		.split { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 1fr); column-gap: 16px; align-items: start; }
	}
	.rest-more { padding: 8px 16px 12px 48px; border-top: 1px solid var(--k-line-subtle); }
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 32px 16px; text-align: center; border: 1px solid var(--k-line); border-radius: 8px; }
	.empty p { margin: 0; }
	.chain { padding: 8px 16px 12px; border-top: 1px solid var(--k-line); }
	.chain p { margin: 0; }
	.chain-a { color: var(--k-fg-muted); text-decoration: underline; text-underline-offset: 2px; }
	.chain-a:hover { color: var(--k-fg); }
	@container (max-width: 600px) { .chain { padding: 8px 12px 12px; } }
</style>
