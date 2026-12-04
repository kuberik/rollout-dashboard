<svelte:options runes={true} />

<script lang="ts">
	/**
	 * /rollouts ALTERNATIVE r4 "Directory" (?opt=r4), the Linear list, film-built (WHY.md §7.5). ROLE: the simplest finder for one rollout among
	 * 15 or 1,000: the shared QueryBar, one line of counted quick filters (state + env, writing the SAME tokens into the bar), Group / Sort, and ONE Card
	 * with one row per ROLLOUT leading with its name and env tag. References: Card (47 header, rollup), the film's row (DirRow), Rollouts.svelte's
	 * URL-held filter plumbing, SegmentedControl for the two view choices. New by design: QuickFilters (no region shows a counted facet row) and DirRow
	 * (no row is one-per-rollout name-first); both in the film's chip/row grammar. Groups are sections inside the one card, never columns.
	 * Core row only (mark, name, env tag + region, state word, age): the film's text budget. No app glyph (multi-hue).
	 */
	import { ListOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import SegmentedControl from '$lib/components/SegmentedControl.svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { queryString } from '$lib/components/filter/filter-model';
	import type { FilterQuery } from '$lib/components/filter/filter-model';
	import { now } from '$lib/stores/time';
	import { NOW } from '../data';
	import { rolloutsList } from '../rollouts-page';
	import RolloutFilters from '../rollouts/RolloutFilters.svelte';
	import { parseFilter, filterParams, EMPTY_QUERY } from '../rollouts-filter';
	import { envTheme } from '../rollout-view';
	import { dirPage, type SortKey } from './dir-model';
	import { parseGroup, parseSort, viewParams, sections, sectionTotals, CAP, GROUPS, SORT_OPTS, type GroupBy } from './dir-view';
	import DirRow from './DirRow.svelte';
	import QuickFilters from './QuickFilters.svelte';
	import type { PageProps } from '../pages';

	let { state: hs }: PageProps = $props();
	const nowMs = $derived((void $now, NOW.getTime()));
	const P = $derived(rolloutsList(hs));
	let f = $state<FilterQuery>(parseFilter(page.url.searchParams));
	let group = $state<GroupBy>(parseGroup(page.url.searchParams));
	let sort = $state<SortKey>(parseSort(page.url.searchParams));
	let written = page.url.search;
	function write() {
		written = queryString(viewParams(filterParams(page.url.searchParams, f), group, sort));
		void goto(`${page.url.pathname}${written}${page.url.hash}`, { replaceState: true, keepFocus: true, noScroll: true });
	}
	const setFilter = (n: FilterQuery) => { f = n; extra = 0; write(); };
	const setGroup = (g: GroupBy) => { group = g; write(); };
	const setSort = (s: SortKey) => { sort = s; write(); };
	$effect(() => {
		const cur = page.url.search;
		if (cur === written) return;
		written = cur;
		f = parseFilter(page.url.searchParams); group = parseGroup(page.url.searchParams); sort = parseSort(page.url.searchParams);
	});
	let extra = $state(0);
	const D = $derived(dirPage(hs, nowMs, f, sort));
	const V = $derived(sections(D.shown, group, sort, CAP + extra));
	const totals = $derived(sectionTotals(D.shown, group));
	const left = $derived(D.shown.length - V.shown);
	const fmt = (n: number) => n.toLocaleString('en-US');
</script>

<div class="w-full px-4 py-6 sm:px-6">
	<div class="flex min-w-0 flex-col gap-4" data-rollouts-page>
		<h1 class="sr-only">Rollouts</h1>

		{#if !D.empty}
			<div class="ctl" data-layout="sections" data-layout-reason="Search bar beside the view choices: different controls on one line">
				<div class="qfw [&_.qb]:max-w-none"><RolloutFilters {P} filter={f} onchange={setFilter} /></div>
				<div class="vw">
					<span class="vl"><span class="t-meta text-fg-subtle">Group</span><SegmentedControl label="Group by" options={GROUPS} value={group} onChange={setGroup} /></span>
					<span class="vl"><span class="t-meta text-fg-subtle">Sort</span><SegmentedControl label="Sort by" options={SORT_OPTS} value={sort} onChange={setSort} /></span>
				</div>
			</div>
			<QuickFilters counts={D.counts} filter={f} onchange={setFilter} />
		{/if}

		<section data-section="directory" data-rollout-list class="min-w-0">
			{#if D.shown.length}
				<Card icon={ListOutline} title="Rollouts" padded={false}>
					{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle" data-dir-count>{V.shown < D.shown.length ? `${fmt(V.shown)} of ${fmt(D.shown.length)}` : D.filtered ? `${fmt(D.shown.length)} of ${fmt(D.total)}` : `${fmt(D.total)} rollouts`}</span>{/snippet}
					<div class="dir-rg" data-row-grid>
						{#each V.sections as s (s.key)}
							<section class="dir-gp" data-group={s.label || undefined}>
								{#if s.kind !== 'none'}
									<div class="gh">{#if s.kind === 'env'}<Chip role="env" theme={envTheme(s.label)} label={s.label} wide />{:else}<span class="gt">{s.label}</span>{/if}<span class="gn">{totals.get(s.label)}</span></div>
								{/if}
								<ul class="dir-rows">{#each s.items as it (it.key)}<DirRow item={it} showTier={group !== 'env'} />{/each}</ul>
							</section>
						{/each}
					</div>
					{#if left > 0}<div class="more"><button type="button" class="btn btn-secondary btn-sm" data-dir-more onclick={() => (extra += CAP)}>Show {Math.min(CAP, left)} more</button></div>{/if}
				</Card>
			{:else if D.empty}
				<div class="empty" data-list-empty>
					<ListOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
					<p class="t-ui text-fg">No rollouts yet</p>
				</div>
			{:else}
				<div class="empty" data-list-empty data-filter-empty>
					<ListOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
					<p class="t-ui text-fg">No rollouts match</p>
					<button type="button" class="btn btn-secondary btn-sm mt-3" onclick={() => setFilter(EMPTY_QUERY)}>Clear filters</button>
				</div>
			{/if}
		</section>
	</div>
</div>

<style>
	.ctl { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
	.qfw { min-width: 0; }
	.vw { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px; }
	.vl { display: inline-flex; align-items: center; gap: 8px; }
	@media (min-width: 1024px) {
		.ctl { flex-direction: row; align-items: center; justify-content: space-between; gap: 16px; }
		.qfw { flex: 1 1 0; }
		.vw { flex: none; flex-wrap: nowrap; }
	}
	.gh { display: flex; align-items: center; gap: 8px; padding: 12px 16px 8px; font-size: 12px; line-height: 16px; font-weight: 600; color: var(--k-fg-muted); }
	.gn { font-weight: 400; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.dir-gp + .dir-gp { border-top: 1px solid var(--k-line-subtle); }
	.more { padding: 12px 16px; border-top: 1px solid var(--k-line-subtle); }
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 32px 16px; text-align: center; border: 1px solid var(--k-line); border-radius: 8px; }
	.empty p { margin: 0; }
	@container (max-width: 719px) { .gh { padding: 12px 12px 4px; } .more { padding: 12px; } }
</style>
