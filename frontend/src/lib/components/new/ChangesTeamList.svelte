<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGES, EVERYONE'S (?opt=all, ?opt=team-list alias, ?opt=merged). ROLE: the one list of every change: In flight grouped by stop, then
	 * Landed, with the exact rows of ?opt=before's "Your changes" (ChangesPlumbBefore.svelte, whose markup and look this copies). No scope
	 * switch: the viewer's own changes are `author:me` in the shared search (Author facet), the same bar as Your changes. A row of somebody
	 * else's change names the person (avatar + name) in its meta line. `merged` (the page's only list): the viewer's rows are pinned first in
	 * each stop and Landed, each row carries its author avatar (the viewer's own too). Bounded: each stop and Landed fold ("N more at dev").
	 * Composition lives in changes-scope.ts (unit-tested). The row is ONE snippet (`row`) so the identity row can replace it.
	 * WHY NEW: no reference region lists everyone's changes by stop. It borrows: Card + 47px header + rollup (Home), the plumb rows of
	 * ?opt=before, QueryBar (the shared search).
	 */

	import { RocketOutline, CheckOutline, ChevronDownOutline, CodeBranchOutline } from 'flowbite-svelte-icons';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import SectionHeader from '$lib/components/SectionHeader.svelte';
	import { toneInk } from '$lib/view-models/state-tone';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import QueryBar from '$lib/components/filter/QueryBar.svelte';
	import { isFiltered, EMPTY_QUERY, type FilterQuery, queryString } from '$lib/components/filter/filter-model';
	import { parseChangeFilter, changeParams, keepChangeAuthor, changeEntries, changeDefsAuthor, changeText } from './changes-filter';
	import { stateWord } from './state-words';
	import { ago, type HomeState } from './data';
	import { serviceWord, servicesByUrgency, type PlumbRow } from './changes-plumb';
	import { allChanges, legacyScope, capRows, capLanded, changesRollup, type ScopeRow, type ScopeLanded } from './changes-scope';
	import type { Svc } from './change/service-spread';

	let { state: hs, merged = false }: { state: HomeState; merged?: boolean } = $props();
	let f = $state<FilterQuery>(parseChangeFilter(page.url.searchParams, changeDefsAuthor));
	let written = page.url.search;
	function go(params: URLSearchParams) {
		written = queryString(params);
		void goto(`${page.url.pathname}${written}${page.url.hash}`, { replaceState: true, noScroll: true, keepFocus: true });
	}
	function setFilter(next: FilterQuery) {
		f = next;
		go(changeParams(page.url.searchParams, next, changeDefsAuthor));
	}
	$effect(() => {
		/* an old ?scope= link: mine is author:me now, team / all are the whole list */
		const legacy = legacyScope(page.url.searchParams);
		if (legacy) { f = parseChangeFilter(legacy, changeDefsAuthor); go(legacy); return; }
		const cur = page.url.search;
		if (cur === written) return;
		written = cur;
		f = parseChangeFilter(page.url.searchParams, changeDefsAuthor);
	});
	const all = $derived(allChanges(hs));
	const rows = $derived(changeEntries(all));
	const P = $derived(allChanges(hs, keepChangeAuthor(f), { pinMine: merged }));
	const filtered = $derived(isFiltered(f));
	/* the fold rows: batches opened per stop (and for Landed) */
	let batches = $state<Record<string, number>>({});
	const views = $derived(Object.fromEntries(P.stops.map((s) => [s.col, capRows(s.rows, batches[s.col] ?? 0)])));
	const landedView = $derived(capLanded(P.landed, batches['landed'] ?? 0));
	const more = (k: string) => (batches[k] = (batches[k] ?? 0) + 1);
	/* the person on a row: everyone's but the viewer's own, except on the merged page where every row carries its author */
	const showWho = (r: { mine: boolean; person: string | null }) => !!r.person && (merged || !r.mine);

	let opened = $state<Record<string, boolean>>({});
	$effect.pre(() => {
		const o = page.url.searchParams.get('open');
		if (!o) return;
		for (const s of P.stops) for (const r of s.rows) if ((r.key === o || `${r.repo} ${r.ref}` === o) && opened[r.key] === undefined) opened[r.key] = true;
	});
	/* an idle service (nothing moving at its stop, not done) only falls back to 'checking': it reads "In <tier>", never "Checking" (spreadOf agrees) */
	const svcWord = (x: Svc) => (x.idle && x.state === 'checking' ? `In ${x.tier}` : serviceWord(x));
	const svcInk = (x: Svc) => (x.idle && x.state === 'checking' ? 'text-fg-muted' : x.state === 'failed' && x.recovered ? 'text-fg-muted' : x.done || x.state === 'landed' ? 'text-fg-muted' : toneInk(x.state));
	const svcMark = (x: Svc) => (x.done || x.state === 'landed' || (x.idle && x.state === 'checking') ? { state: 'newest' as const } : mark(x.state, x.tier, !!x.recovered));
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
	const mark = (state: string, col?: string, recovered = false): { state: 'failed' | 'held' | 'deploying' | 'checking' | 'approval' | 'none' | 'newest'; tone?: 'held' | 'neutral'; recovered?: boolean } =>
		col === 'merged' && state !== 'failed' ? { state: 'none' } : state === 'healthy' ? { state: 'newest' } : state === 'failed' ? { state: 'failed', recovered } : state === 'approval-yours' ? { state: 'approval', tone: 'held' } : state === 'approval' ? { state: 'approval', tone: 'neutral' } : { state: (['failed', 'held', 'deploying', 'checking'].includes(state) ? state : 'checking') as 'failed' };
</script>

<!-- ONE snippet: the row of an in-flight change (title / meta, state word, age) and its per-service fold -->
{#snippet row(it: ScopeRow)}
									{@const w = word(it)}
									{@const sv = it.services}
									<div class="plb-row tap-zone" data-state={it.state} data-key={it.key}>
										<span class="plb-mark"><StatusMark {...mark(it.state, it.col, !!it.recovered)} /></span>
										<span class="plb-glyph"><AppGlyph name={it.repo} size={20} /></span>
										<a href={it.href} class="plb-title tap-link t-ui text-fg">{it.title}</a>
										<span class="plb-word"><span class="t-ui-sm {w[1]}">{w[0]}</span></span>
										<span class="plb-sub t-meta text-fg-subtle"><span class="text-fg-muted">{it.repo}</span> <span class="t-code-sm">{it.ref}</span>{#if showWho(it) && it.person}{' '}<span class="plb-who" data-row-person><Avatar name={it.person} src={it.src} size={16} /><span>{it.person}</span></span>{/if}{#if it.worst}<span class="plb-worst" data-worst>{' · '}{it.worst}</span>{/if}{#if it.noReleases}<span class="plb-norel" data-no-releases>{' · '}{it.noReleases.toLowerCase()}</span>{/if}{#if sv}{' · '}<button type="button" class="plb-svcs-n tap-link" data-services-count aria-expanded={!!opened[it.key]} aria-controls="svcs-{it.key}" onclick={() => (opened[it.key] = !opened[it.key])}>{sv.length} services<ChevronDownOutline class="plb-chev h-3.5 w-3.5" aria-hidden="true" /></button>{/if}</span>
										<span class="plb-age t-meta tabular-nums text-fg-subtle" title="at this stop">{it.age}</span>
									</div>
									{#if sv && opened[it.key]}
										<ul class="plb-svcs" id="svcs-{it.key}" data-services={it.key}>
											{#each servicesByUrgency(sv) as x (x.app)}
												<li class="plb-svc" data-service={x.app}>
													<span class="plb-mark"><StatusMark {...svcMark(x)} /></span>
													<AppGlyph name={x.app} size={20} />
													<span class="plb-svc-name t-ui-sm">{#if x.href}<a href={x.href} class="tap-link text-fg">{x.app}</a>{:else}<span class="text-fg">{x.app}</span>{/if}{#if sage(x.since)}<span class="t-meta tabular-nums text-fg-subtle">{' · '}{sage(x.since)}</span>{/if}</span>
													<span class="plb-svc-word t-ui-sm {svcInk(x)}">{svcWord(x)}</span>
												</li>
											{/each}
										</ul>
									{/if}
{/snippet}

<div class="plb-all" data-plumb>
	<SectionHeader title="Changes" icon={CodeBranchOutline} rollup={changesRollup(all)} />
	<div class="plb-filter" data-repo-filter>
		<QueryBar {rows} defs={changeDefsAuthor} text={changeText} query={f} onchange={setFilter} placeholder="Search or filter changes" placeholderShort="Search or filter" label="Search and filter changes" hints={{ repo: 'a repository', author: 'a person, or me' }} />
	</div>
	<div class="plb-wrap"><div class="plb" data-layout="aside-fluid" data-layout-reason="Landed is a different list from In flight: what finished, beside what moves">
		<div class="plb-main" id="in-flight" data-group="In flight">
			<Card icon={RocketOutline} title="In flight" padded={false}>
				{#snippet rollup()}{#if filtered}<span class="t-card-rollup tabular-nums text-fg-subtle">{P.total} of {all.total}</span>{/if}{/snippet}
				{#if filtered && !P.total}
					<div class="flex items-center justify-between gap-3 border-b border-line px-4 py-3" data-filter-empty>
						<p class="t-ui text-fg-muted">No change in flight matches this filter.</p>
						<button type="button" class="btn btn-secondary" onclick={() => setFilter(EMPTY_QUERY)} data-filter-clear>Clear filters</button>
					</div>
				{/if}
				<div class="plb-cq">
					<ol class="plb-route">
						{#each P.stops as s (s.col)}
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
								{#each views[s.col].shown as it (it.key)}
									{@render row(it)}
								{/each}
								{#if views[s.col].more > 0}
									<button type="button" class="plb-more tap-link" data-more={s.col} onclick={() => more(s.col)}>{views[s.col].more} more at {s.col === 'merged' ? 'released' : s.col}<ChevronDownOutline class="h-3.5 w-3.5" aria-hidden="true" /></button>
								{/if}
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
					<ul class="plb-landed">
						{#each landedView.shown as l (l.key)}
							<li class="plb-l tap-zone">
								<AppGlyph name={l.repo} size={20} />
								<a href={l.href} class="tap-link t-ui text-fg">{l.title}</a>
								<span class="plb-l-sub t-meta text-fg-subtle"><span class="text-fg-muted">{l.repo}</span> <span class="t-code-sm">{l.ref}</span>{#if showWho(l) && l.person}{' '}<span class="plb-who" data-row-person><Avatar name={l.person} src={l.src} size={16} /><span>{l.person}</span></span>{/if}</span>
								<span class="plb-l-age t-meta tabular-nums text-fg-subtle">{l.age}</span>
							</li>
						{/each}
					</ul>
					{#if landedView.more > 0}<button type="button" class="plb-more plb-more-l tap-link" data-more="landed" onclick={() => more('landed')}>{landedView.more} more landed<ChevronDownOutline class="h-3.5 w-3.5" aria-hidden="true" /></button>{/if}
				{:else}
					<p class="t-meta px-4 py-4 text-fg-subtle">Nothing has landed{filtered ? ' in this selection' : ''} yet.</p>
				{/if}
			</Card>
		</section>
	</div></div>
</div>

<style>
	.plb-filter { min-width: 0; }
	.plb-who { display: inline-flex; align-items: center; gap: 4px; vertical-align: bottom; max-width: 100%; }
	.plb-who::before { content: '·'; margin-right: 0; }
	.plb-who > :global(*) { flex: 0 0 auto; }
	.plb-who > span { min-width: 0; overflow-wrap: anywhere; }
	/* the fold row: a quiet text button on the title's x (44) like the "N services" toggle, 40px tall, snaps to the row rhythm */
	.plb-more { display: flex; align-items: center; gap: 4px; min-height: 40px; margin: 0; padding: 0 16px 0 104px; width: 100%; border: 0; background: transparent; color: var(--k-fg-muted); font-size: 13px; font-weight: 500; text-align: left; cursor: pointer; }
	.plb-more:hover { color: var(--k-fg); background: var(--k-hover); }
	.plb-more:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.plb-more-l { padding-left: 16px; border-top: 1px solid var(--k-line); }
	@container (max-width: 560px) { .plb-who { display: flex; } .plb-who::before { display: none; } .plb-more { padding-left: 36px; min-height: 44px; } .plb-more-l { padding-left: 12px; } }
	.plb-all { display: flex; flex-direction: column; gap: 12px; min-width: 0; container: plball / inline-size; }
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
	.plb-stop + .plb-stop { margin-top: 4px; }
	.plb-head { position: relative; display: flex; align-items: baseline; gap: 8px; min-height: 40px; padding: 12px 16px 4px 44px; }
	.plb-node { position: absolute; left: 20px; top: 18px; width: 8px; height: 8px; border-radius: 50%; background: var(--k-fg-muted); box-shadow: 0 0 0 4px var(--k-surface); }
	.plb-stop.empty .plb-head { min-height: 24px; padding-top: 4px; padding-bottom: 0; }
	.plb-stop.empty .plb-node { top: 10px; background: var(--k-surface); box-shadow: inset 0 0 0 1.5px var(--k-fg-disabled), 0 0 0 4px var(--k-surface); }
	/* r5 changes (scan): two tracks per row. Left: title over repo #ref. Right: the state word over its age, both right-aligned on the card's
	   edge, so every row's answer sits on ONE x (it used to float mid-row, 300-1100px from the title at 1440-2560). */
	.plb-row { position: relative; display: grid; grid-template-columns: 16px 20px minmax(0, 1fr) auto; column-gap: 12px; row-gap: 2px; align-items: center; padding: 8px 16px 8px 44px; min-height: 56px; }
	.plb-row:hover { background: var(--k-hover); }
	.plb-mark { display: inline-flex; }
	.plb-row > .plb-mark, .plb-glyph { grid-row: 1 / span 2; display: inline-flex; }
	.plb-title { grid-column: 3; grid-row: 1; min-width: 0; overflow-wrap: anywhere; }
	.plb-sub { grid-column: 3; grid-row: 2; line-height: 16px; min-width: 0; overflow-wrap: anywhere; }
	.plb-word { grid-column: 4; grid-row: 1; justify-self: end; display: inline-flex; white-space: nowrap; }
	.plb-age { grid-column: 4; grid-row: 2; justify-self: end; line-height: 16px; }
	.plb-svcs-n { white-space: nowrap; display: inline-flex; align-items: center; gap: 2px; position: relative; z-index: 2; color: var(--k-fg-muted); }
	.plb-svcs-n:hover { color: var(--k-fg); }
	.plb-svcs-n:focus-visible { outline: 2px solid var(--k-active); outline-offset: 1px; border-radius: 4px; }
	.plb-svcs-n :global(.plb-chev) { transition: transform 120ms ease; }
	.plb-svcs-n[aria-expanded='true'] :global(.plb-chev) { transform: rotate(180deg); }
	/* the fold: one line per service, its mark under the title's x (44 + 16 + 12 + 20 + 12), the word on the row's right edge (one x with the rows above) */
	.plb-svcs { list-style: none; margin: 0 0 8px; padding: 0; }
	.plb-svc { display: grid; grid-template-columns: 16px 20px minmax(0, 1fr) auto; column-gap: 10px; align-items: center; min-height: 36px; padding: 0 16px 0 104px; }
	.plb-svc-name { min-width: 0; overflow-wrap: anywhere; }
	.plb-svc-word { justify-self: end; white-space: nowrap; }
	/* the spread is a button (hover is not required: it is a visible control at rest on every width) */
	.plb-landed { list-style: none; margin: 0; padding: 4px 0; }
	.plb-l { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; grid-template-rows: auto auto; column-gap: 12px; row-gap: 2px; align-items: center; padding: 8px 16px; min-height: 56px; }
	.plb-l:hover { background: var(--k-hover); }
	.plb-l > :global(.app-glyph) { grid-row: 1 / span 2; }
	.plb-l > a { grid-column: 2; grid-row: 1; min-width: 0; overflow-wrap: anywhere; }
	.plb-l-sub { grid-column: 2; grid-row: 2; overflow-wrap: anywhere; }
	.plb-l-age { grid-column: 3; grid-row: 1 / span 2; text-align: right; }
	@container (max-width: 560px) {
		.plb-route::before { left: 19.5px; }
		.plb-node { left: 16px; }
		.plb-head { padding-left: 36px; padding-right: 12px; }
		.plb-row { grid-template-columns: 16px minmax(0, 1fr) auto; padding: 10px 12px 10px 36px; row-gap: 4px; }
		.plb-glyph { display: none !important; }
		.plb-row > .plb-mark { grid-row: 1; align-self: start; padding-top: 2px; }
		.plb-title, .plb-sub { grid-column: 2; }
		.plb-word { grid-column: 3; grid-row: 1; align-self: start; }
		.plb-age { grid-column: 3; grid-row: 2; }
		.plb-svcs-n { min-height: 44px; margin: -14px 0; }
		.plb-svc { padding: 4px 12px 4px 36px; grid-template-columns: 16px 20px minmax(0, 1fr); row-gap: 0; min-height: 44px; }
		.plb-svc-word { grid-column: 3; grid-row: 2; justify-self: start; }
	}
</style>
