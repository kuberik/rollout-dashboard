<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGES · "Plumb line, with services" (gallery candidate 10b, design/visuals-r42 226ffc78, built on the product's own placement).
	 * ROLE: the Changes page's main object. Question: "where are my changes, and is anything wrong?" The stage order is drawn ONCE as a vertical
	 * line (merged -> dev -> test -> staging -> prod); each change hangs off its stop as a two-line row (title / repo #ref, age / state word).
	 * A change that ships as several services is ONE row at its least advanced service's stop (PChange.col, service-spread.ts), the state word
	 * is the worst service's with that service named; line 3 is the spread (stage + service monograms) and opens one row per service.
	 * No buttons on rows: Attention above carries Roll back / Approve for the same changes (one action, once).
	 * WHY NEW: no reference region answers "where along the pipeline is each change" as a list (RepoCards are per-repo; Rollouts is per-place).
	 * It borrows its proportions from: Card + 47px header + rollup (Home / rollout tab), the 3fr / minmax(22rem,2fr) main + side of the rollout
	 * tab, the state-words vocabulary, FilterChip for the repo filter (multi-select, no "All" chip, selection in ?repo=).
	 * "Landed" (side) = landed today + the at-rest repos, one list.
	 */
	import { RocketOutline, CheckOutline, ChevronDownOutline, ChevronUpOutline } from 'flowbite-svelte-icons';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import ChangeRow from './identity/ChangeRow.svelte';
	import { changeRef, repoName } from './identity/identity';
	import { toneInk } from '$lib/view-models/state-tone';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import QueryBar from '$lib/components/filter/QueryBar.svelte';
	import { isFiltered, EMPTY_QUERY, type FilterQuery, queryString } from '$lib/components/filter/filter-model';
	import { parseChangeFilter, changeParams, keepChange, changeEntries, changeDefs, changeText } from './changes-filter';
	import { stateWord } from './state-words';
	import { ago, type HomeState } from './data';
	import { plumbOf, serviceWord, servicesByUrgency, type PlumbRow } from './changes-plumb';
	import type { Svc } from './change/service-spread';

	let { state: hs }: { state: HomeState } = $props();
	/* the filter lives in the URL (?q=&repo=). `f` is what the page reads; typing updates it at once and the URL follows (replaceState, focus kept);
	   an address changed from outside is adopted, never the echo of the one this page just wrote. */
	let f = $state<FilterQuery>(parseChangeFilter(page.url.searchParams));
	let written = page.url.search;
	function setFilter(next: FilterQuery) {
		f = next;
		written = queryString(changeParams(page.url.searchParams, next));
		void goto(`${page.url.pathname}${written}${page.url.hash}`, { replaceState: true, noScroll: true, keepFocus: true });
	}
	$effect(() => {
		const cur = page.url.search;
		if (cur === written) return;
		written = cur;
		f = parseChangeFilter(page.url.searchParams);
	});
	const all = $derived(plumbOf(hs));
	const rows = $derived(changeEntries(all));
	const P = $derived(plumbOf(hs, keepChange(f)));
	const filtered = $derived(isFiltered(f));

	/* changes-r6 (Luka 2026-12-03 "missing stuff"): the per-service list is back as a fold under its row (closed by default, the row stays two
	   lines); "N services" is the toggle. ?open=<key or "repo #ref"> opens one on load (main's deep link). */
	let opened = $state<Record<string, boolean>>({});
	$effect.pre(() => {
		const o = page.url.searchParams.get('open');
		if (!o) return;
		for (const s of P.stops) for (const r of s.rows) if ((r.key === o || `${r.repo} ${r.ref}` === o) && opened[r.key] === undefined) opened[r.key] = true;
	});
	/* an idle service (nothing moving at its stop, not done) only falls back to 'checking': it reads "In <tier>", never "Checking" (spreadOf agrees) */
	const svcWord = (x: Svc) => (x.idle && x.state === 'checking' ? `In ${x.tier}` : serviceWord(x));
	const svcInk = (x: Svc) => (x.idle && x.state === 'checking' ? 'text-fg-muted' : x.state === 'failed' && x.recovered ? 'text-fg-muted' : x.done || x.state === 'landed' ? 'text-fg-muted' : toneInk(x.state));
	const svcMark = (x: Svc) => (x.done || x.state === 'landed' || (x.idle && x.state === 'checking') ? { state: 'newest' as const } : markOf(x.state, x.tier, !!x.recovered));
	const sage = (t: number | null) => (t ? ago(new Date(t).toISOString()) : '');

	const word = (r: PlumbRow): [string, string] => {
		if (r.col === 'merged' && r.state !== 'failed') return ['Not deployed yet', 'text-fg-muted'];
		/* a failed change whose checks are all OK again: "Failed" in neutral ink beside the ring; failing now keeps the danger word */
		if (r.state === 'failed' && r.recovered) return [stateWord('failed', { recovered: true }) ?? 'Failed', 'text-fg-muted'];
		const w = stateWord(r.state === 'approval-yours' ? 'approval' : r.state, { yours: r.state === 'approval-yours' });
		/* ship-feeds: a change at rest at its stop (healthy there) is "Deployed", in no hue; the stop header already names the place */
		if (!w && r.state === 'healthy') return ['Deployed', 'text-fg-muted'];
		return [w ?? 'In ' + r.col, toneInk(r.state)];
	};
	/* ship-feeds: healthy is the done dot, never the checking clock it used to fall through to */
	const markOf = (state: string, col?: string, recovered = false): { state: 'failed' | 'held' | 'deploying' | 'checking' | 'approval' | 'none' | 'newest'; tone?: 'held' | 'neutral'; recovered?: boolean } =>
		col === 'merged' && state !== 'failed' ? { state: 'none' } : state === 'healthy' ? { state: 'newest' } : state === 'failed' ? { state: 'failed', recovered } : state === 'approval-yours' ? { state: 'approval', tone: 'held' } : state === 'approval' ? { state: 'approval', tone: 'neutral' } : { state: (['failed', 'held', 'deploying', 'checking'].includes(state) ? state : 'checking') as 'failed' };
	let restOpen = $state(false);
	const liveN = $derived(P.liveStops.reduce((n, s) => n + s.rows.length, 0));
	const allLiveN = $derived(all.liveStops.reduce((n, s) => n + s.rows.length, 0));
</script>

{#snippet prow(it: PlumbRow)}
	{@const w = word(it)}
	{@const sv = it.services}
	<ChangeRow app={it.app ?? repoName(it.repo)} title={it.title} href={it.href} ref={changeRef({ prNumber: it.prNumber, prHref: it.refHref, commitHref: it.refHref, ref: it.ref, repo: it.repo })} author={null}
		word={w[0]} wordClass={w[1]} age={it.age} ageTitle="at this stop" class="plb-row" attrs={{ 'data-state': it.state, 'data-key': it.key }}>
		{#snippet mark()}<StatusMark {...markOf(it.state, it.col, !!it.recovered)} />{/snippet}
		{#snippet tail()}{#if it.noReleases}<span class="plb-norel" data-no-releases>{it.noReleases.toLowerCase()}</span>{/if}{#if sv}<span><button type="button" class="plb-svcs-n" data-services-count aria-expanded={!!opened[it.key]} aria-controls="svcs-{it.key}" onclick={() => (opened[it.key] = !opened[it.key])}>{sv.length} services<ChevronDownOutline class="plb-chev h-3.5 w-3.5" aria-hidden="true" /></button></span>{/if}{/snippet}
	</ChangeRow>
	{#if sv && opened[it.key]}
		<li class="plb-svcs-li">
		<ul class="plb-svcs" id="svcs-{it.key}" data-services={it.key}>
			{#each servicesByUrgency(sv) as x (x.app)}
				<li class="plb-svc" data-service={x.app}>
					<span class="plb-mark"><StatusMark {...svcMark(x)} /></span>
					<AppGlyph name={x.app} size={20} />
					<span class="plb-svc-name">{#if x.href}<a href={x.href} class="tap-link text-fg">{x.app}</a>{:else}<span class="text-fg">{x.app}</span>{/if}{#if sage(x.since)}<span class="t-meta tabular-nums text-fg-subtle">{' \u00b7 '}{sage(x.since)}</span>{/if}</span>
					<span class="plb-svc-word t-ui-sm {svcInk(x)}">{svcWord(x)}</span>
				</li>
			{/each}
		</ul>
		</li>
	{/if}
{/snippet}

{#snippet lrow(l: { key: string; repo: string; ref: string; title: string; href: string; age: string; app?: string; prNumber?: number | null; refHref?: string | null })}
	<ChangeRow app={l.app ?? repoName(l.repo)} title={l.title} href={l.href} ref={changeRef({ prNumber: l.prNumber ?? null, prHref: l.refHref ?? null, commitHref: l.refHref ?? null, ref: l.ref, repo: l.repo })} author={null} age={l.age} class="plb-l" />
{/snippet}

<div class="plb-all" data-plumb>
	{#if all.chips.length > 1}
		<div class="plb-filter" data-repo-filter>
			<QueryBar {rows} defs={changeDefs} text={changeText} query={f} onchange={setFilter} placeholder="Search or filter changes" placeholderShort="Search or filter" label="Search and filter changes" hints={{ repo: 'a repository' }} />
		</div>
	{/if}
	<div class="plb-wrap"><div class="plb" data-layout="aside-fluid" data-layout-reason="Landed is a different list from In flight: what finished, beside what moves">
		<div class="plb-main" id="in-flight" data-group="In flight">
			<Card icon={RocketOutline} title="In flight" padded={false}>
				{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle" data-inflight-count>{filtered ? `${liveN} of ${allLiveN} changes` : `${liveN} ${liveN === 1 ? 'change' : 'changes'}`}</span>{/snippet}
				{#if filtered && !P.total}
					<div class="flex items-center justify-between gap-3 border-b border-line px-4 py-3" data-filter-empty>
						<p class="t-ui text-fg-muted">No change in flight matches this filter.</p>
						<button type="button" class="btn btn-secondary" onclick={() => setFilter(EMPTY_QUERY)} data-filter-clear>Clear filters</button>
					</div>
				{/if}
				<div class="plb-cq">
					<ol class="plb-route change-rows">
						{#each P.liveStops as s (s.col)}
							<li class="plb-stop" class:empty={!s.rows.length} data-stop={s.col}>
								<div class="plb-head">
									<span class="plb-node" aria-hidden="true"></span>
									{#if s.rows.length}
										<span class="t-card-title text-fg">{s.col === 'merged' ? 'released' : s.col}</span>
										<span class="t-meta tabular-nums text-fg-subtle">{s.rows.length}</span>
									{:else}
										<span class="t-ui-sm text-fg-subtle">{s.col === 'merged' ? 'released' : s.col}</span>
									{/if}
								</div>
								<ul class="plb-rows">{#each s.rows as it (it.key)}{@render prow(it)}{/each}</ul>
							</li>
						{/each}
					</ol>
				</div>
			</Card>
		</div>
		<section class="plb-side" id="landed" data-group="Landed">
			<Card icon={CheckOutline} title="Landed" padded={false}>
				{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle">{P.landed.length} {P.landed.length === 1 ? 'change' : 'changes'}</span>{/snippet}
				{#if P.landed.length}
					<ul class="plb-landed change-rows">
						{#each P.landed as l (l.key)}{@render lrow(l)}{/each}
					</ul>
				{:else}
					<p class="t-meta px-4 py-4 text-fg-subtle">Nothing has landed{filtered ? ' in this selection' : ''} yet.</p>
				{/if}
				<!-- deployed and resting: not in flight (Home's one rule, coordinator 2026-12-04), folded under Landed -->
				{#if P.rest.length}
					<button type="button" class="plb-more-rest tap-link fold-ring" data-more="rest" aria-expanded={restOpen} onclick={() => (restOpen = !restOpen)}>{#if restOpen}Hide at rest<ChevronUpOutline class="h-3.5 w-3.5" aria-hidden="true" />{:else}{P.rest.length} at rest<ChevronDownOutline class="h-3.5 w-3.5" aria-hidden="true" />{/if}</button>
					{#if restOpen}<ul class="plb-landed change-rows" data-at-rest>{#each P.rest as it (it.key)}{@render prow(it)}{/each}</ul>{/if}
				{/if}
			</Card>
		</section>
	</div></div>
</div>

<style>
	.plb-all { display: flex; flex-direction: column; gap: 12px; min-width: 0; container: plball / inline-size; }
	.plb-filter { min-width: 0; }
	/* the filter ends on In flight's right edge (the 3fr track) when Landed sits beside it */
	@container plball (min-width: 1080px) { .plb-filter { width: calc((100% - 16px) * 3 / 5); } .plb-filter > :global(.qb) { max-width: none !important; } }
	/* r5 sidebars (Luka 2026-11-30, the side column was good): from a ~1080px body Landed is a FLUID side column beside In flight (3fr / 2fr,
	   it grows with the screen; never a fixed track). Below that it follows In flight. Two different lists, each one column. */
	.plb-wrap { container: plbwrap / inline-size; min-width: 0; }
	.plb { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
	@container plbwrap (min-width: 1080px) { .plb { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); } .plb-side { position: sticky; top: 16px; } }
	.plb-cq { container-type: inline-size; min-width: 0; }
	.plb-route { list-style: none; margin: 0; padding: 4px 0 8px; position: relative; }
	.plb-route::before { content: ''; position: absolute; left: 23.5px; top: 26px; bottom: 30px; width: 1px; background: var(--k-line); }
	.plb-stop + .plb-stop .plb-head { margin-top: 4px; }
	.plb-head { grid-column: 1 / -1; position: relative; display: flex; align-items: baseline; gap: 8px; min-height: 40px; padding: 12px 16px 4px 44px; }
	.plb-node { position: absolute; left: 20px; top: 18px; width: 8px; height: 8px; border-radius: 50%; background: var(--k-fg-muted); box-shadow: 0 0 0 4px var(--k-surface); }
	.plb-stop.empty .plb-head { min-height: 24px; padding-top: 4px; padding-bottom: 0; }
	.plb-stop.empty .plb-node { top: 10px; background: var(--k-surface); box-shadow: inset 0 0 0 1.5px var(--k-fg-disabled), 0 0 0 4px var(--k-surface); }
	/* identity: the stops and their lists are transparent to the route's ONE grid (change-rows, 36px first track for the line and its
	   nodes); a stop head and an opened fold span the whole row. Same as ChangesPlumb. */
	.plb-route.change-rows { grid-template-columns: 36px 20px minmax(0, 1fr) max-content 16px max-content max-content 8px; }
	.plb-stop, .plb-rows { display: contents; }
	.plb-svcs-li { grid-column: 1 / -1; list-style: none; }
	.plb-route :global(.plb-row) { border-top: 0; }
	.plb-mark { display: inline-flex; }
	.plb-svcs-n { white-space: nowrap; display: inline-flex; align-items: center; gap: 2px; position: relative; z-index: 2; color: var(--k-fg-muted); }
	.plb-svcs-n:hover { color: var(--k-fg); }
	.plb-svcs-n { margin-inline: 2px; }
	.plb-svcs-n:focus-visible { outline: 2px solid var(--k-active); outline-offset: 1px; border-radius: 4px; }
	.plb-svcs-n :global(.plb-chev) { transition: transform 120ms ease; }
	.plb-svcs-n[aria-expanded='true'] :global(.plb-chev) { transform: rotate(180deg); }
	/* the fold: one line per service, its mark under the title's x (44 + 16 + 12 + 20 + 12), the word on the row's right edge (one x with the rows above) */
	.plb-svcs { list-style: none; margin: 0 0 8px; padding: 0; }
	.plb-svc { display: grid; grid-template-columns: 16px 20px minmax(0, 1fr) auto; column-gap: 10px; align-items: center; min-height: 36px; padding: 0 16px 0 104px; }
	.plb-svc-name { font-size: 13px; line-height: 18px; /* the identity meta size (identity r2 #6) */ min-width: 0; overflow-wrap: anywhere; }
	.plb-svc-word { justify-self: end; white-space: nowrap; }
	/* the spread is a button (hover is not required: it is a visible control at rest on every width) */
	.plb-landed { padding: 4px 0; }
	@container (max-width: 560px) {
		.plb-route::before { left: 19.5px; }
		.plb-node { left: 16px; }
		.plb-head { padding-left: 36px; padding-right: 12px; }
		/* phone: the word goes (the mark carries the state), the title gets the room */
		.plb-route.change-rows { grid-template-columns: 28px 20px minmax(0, 1fr) 0 16px 0 max-content 8px; }
		.plb-route :global(.crow-word) { display: none; }
		.plb-svcs-n { min-height: 44px; margin: -14px 0; }
		.plb-svc { padding: 4px 12px 4px 36px; grid-template-columns: 16px 20px minmax(0, 1fr); row-gap: 0; min-height: 44px; }
		.plb-svc-word { grid-column: 3; grid-row: 2; justify-self: start; }
	}
	.plb-svcs-n :global(.plb-chev) { margin-right: -3px; }
	.plb-more-rest { display: flex; align-items: center; gap: 4px; min-height: 40px; width: 100%; padding: 0 16px; border: 0; border-top: 1px solid var(--k-line); background: transparent; color: var(--k-fg-muted); font-size: 13px; font-weight: 500; text-align: left; cursor: pointer; }
	.plb-more-rest:hover { color: var(--k-fg); background: var(--k-hover); }
	@media (max-width: 639.98px) { .plb-more-rest { min-height: 44px; } }
</style>
