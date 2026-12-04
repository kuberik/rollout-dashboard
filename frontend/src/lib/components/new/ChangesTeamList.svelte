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

	import { RocketOutline, CheckOutline, ChevronDownOutline, ChevronUpOutline, CodeBranchOutline } from 'flowbite-svelte-icons';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import ChangeRow from './identity/ChangeRow.svelte';
	import { changeRef, repoName } from './identity/identity';
	import SectionHeader from '$lib/components/SectionHeader.svelte';
	import { toneInk } from '$lib/view-models/state-tone';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import QueryBar from '$lib/components/filter/QueryBar.svelte';
	import { isFiltered, EMPTY_QUERY, type FilterQuery, queryString } from '$lib/components/filter/filter-model';
	import { parseChangeFilter, changeParams, keepChangeAuthor, changeDefsAuthor, changeText } from './changes-filter';
	import { stateWord } from './state-words';
	import { ago, type HomeState } from './data';
	import { serviceWord, servicesByUrgency, type PlumbRow } from './changes-plumb';
	import { allChanges, legacyScope, capRows, capLanded, changesRollup, STOP_CAP, LANDED_CAP, entryOfRow, entryOfLanded, PRESETS, presetActive, togglePreset, type ScopeRow, type ScopeLanded } from './changes-scope';
	import type { Svc } from './change/service-spread';

	let { state: hs, merged = false, mineByDefault = false }: { state: HomeState; merged?: boolean; /** ?opt=all: the ONE list opens on `author:me` (Mine is a query, not a section); clearing it shows everyone (?everyone=1 remembers that) */ mineByDefault?: boolean } = $props();
	/* the query the list reads: the address, plus author:me when the list opens mine-first and nothing says otherwise */
	const effective = (q: URLSearchParams): URLSearchParams => {
		if (!mineByDefault || q.has('author') || q.has('author!') || q.has('everyone')) return q;
		const p = new URLSearchParams(q); p.set('author', 'me'); return p;
	};
	let f = $state<FilterQuery>(parseChangeFilter(effective(page.url.searchParams), changeDefsAuthor));
	let written = page.url.search;
	function go(params: URLSearchParams) {
		written = queryString(params);
		void goto(`${page.url.pathname}${written}${page.url.hash}`, { replaceState: true, noScroll: true, keepFocus: true });
	}
	function setFilter(next: FilterQuery) {
		f = next;
		const p = changeParams(page.url.searchParams, next, changeDefsAuthor);
		if (mineByDefault) { if (p.has('author') || p.has('author!')) p.delete('everyone'); else p.set('everyone', '1'); }
		go(p);
	}
	$effect(() => {
		/* an old ?scope= link: mine is author:me now, team / all are the whole list */
		const legacy = legacyScope(page.url.searchParams);
		if (legacy) { f = parseChangeFilter(effective(legacy), changeDefsAuthor); go(legacy); return; }
		const cur = page.url.search;
		if (cur === written) return;
		written = cur;
		f = parseChangeFilter(effective(page.url.searchParams), changeDefsAuthor);
	});
	const all = $derived(allChanges(hs));
	/* the bar's options and the quick filters' counts: every in-flight row and every landed one, unfiltered */
	const rows = $derived([...all.stops.flatMap((s) => s.rows.map(entryOfRow)), ...all.rest.map(entryOfRow), ...all.landed.map(entryOfLanded)]);
	/* AD opts r2 #7: a preset counts what pressing it would leave (within the rest of the query) */
	const counts = $derived(Object.fromEntries(PRESETS.map((q) => [q.id, rows.filter(keepChangeAuthor(presetActive(f, q) ? f : togglePreset(f, q))).length])) as Record<string, number>);
	const P = $derived(allChanges(hs, keepChangeAuthor(f), { pinMine: merged }));
	const filtered = $derived(isFiltered(f));
	/* the fold rows (AD opts r1 #4): one press reveals the whole stop (or Landed); "Show less" in the same place folds it back */
	let open = $state<Record<string, boolean>>({});
	const ALL = 1e6;
	const views = $derived(Object.fromEntries(P.stops.map((s) => [s.col, capRows(s.rows, open[s.col] ? ALL : 0)])));
	const landedView = $derived(capLanded(P.landed, open['landed'] ? ALL : 0));
	const more = (k: string) => (open[k] = !open[k]);
	const foldable = (n: number, cap: number) => n > cap;
	/* the person on a row: EVERY row names its author, the viewer's own the same way (Luka 14:31: "don't treat it special", as GitHub does) */
	const showWho = (r: { mine: boolean; person: string | null }) => !!r.person;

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
		if (r.col === 'merged' && r.state !== 'failed') return ['Queued', 'text-fg-muted']; /* one word (glanceable rule); the group head says released */
		/* a failed change whose checks are all OK again: "Failed" in neutral ink beside the ring; failing now keeps the danger word */
		if (r.state === 'failed' && r.recovered) return [stateWord('failed', { recovered: true }) ?? 'Failed', 'text-fg-muted'];
		/* AD opts r2 #9: one state word; an approval (anyone's) is "Waiting", the quick filter's word */
		if (r.state === 'approval' || r.state === 'approval-yours') return ['Waiting', 'text-fg'];
		const w = stateWord(r.state, {});
		/* ship-feeds: a change at rest at its stop (healthy there) is "Deployed", in no hue; the stop header already names the place */
		if (!w && r.state === 'healthy') return ['Deployed', 'text-fg-muted'];
		return [w ?? 'In ' + r.col, toneInk(r.state)];
	};
	/* ship-feeds: healthy is the done dot, never the checking clock it used to fall through to */
	const markOf = (state: string, col?: string, recovered = false): { state: 'failed' | 'held' | 'deploying' | 'checking' | 'approval' | 'none' | 'newest'; tone?: 'held' | 'neutral'; recovered?: boolean } =>
		col === 'merged' && state !== 'failed' ? { state: 'none' } : state === 'healthy' ? { state: 'newest' } : state === 'failed' ? { state: 'failed', recovered } : state === 'approval-yours' ? { state: 'approval', tone: 'held' } : state === 'approval' ? { state: 'approval', tone: 'neutral' } : { state: (['failed', 'held', 'deploying', 'checking'].includes(state) ? state : 'checking') as 'failed' };
</script>

<!-- ONE snippet: the row of an in-flight change (ChangeRow: title over app · #PR · author, mark, word, age) and its per-service fold -->
{#snippet row(it: ScopeRow)}
	{@const w = word(it)}
	{@const sv = it.services}
	<ChangeRow app={it.app ?? repoName(it.repo)} title={it.title} href={it.href} ref={changeRef({ prNumber: it.prNumber, prHref: it.refHref, commitHref: it.refHref, ref: it.ref, repo: it.repo })} author={showWho(it) ? it.login ?? it.person : null} viewerAsYou={false}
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

<!-- a change deployed and resting at a stop: not in flight (Home's rule); its env tag says where it rests -->
{#snippet rrow(r: ScopeRow)}
	<ChangeRow app={r.app ?? repoName(r.repo)} title={r.title} href={r.href} ref={changeRef({ prNumber: r.prNumber, prHref: r.refHref, commitHref: r.refHref, ref: r.ref, repo: r.repo })} author={showWho(r) ? r.login ?? r.person : null} viewerAsYou={false}
		tier={r.col === 'merged' ? null : r.col} word="Deployed" wordClass="text-fg-muted" age={r.age} class="plb-l" attrs={{ 'data-rest': r.key }}>
		{#snippet mark()}<StatusMark state="newest" />{/snippet}
	</ChangeRow>
{/snippet}

{#snippet lrow(l: ScopeLanded)}
	<ChangeRow app={l.app ?? repoName(l.repo)} title={l.title} href={l.href} ref={changeRef({ prNumber: l.prNumber ?? null, prHref: l.refHref ?? null, commitHref: l.refHref ?? null, ref: l.ref, repo: l.repo })} author={showWho(l) ? l.login ?? l.person : null} viewerAsYou={false} age={l.age} class="plb-l" />
{/snippet}

<div class="plb-all" data-plumb>
	<SectionHeader film title="Changes" icon={CodeBranchOutline} rollup={changesRollup(all)} />
	<div class="plb-filter" data-repo-filter>
		<QueryBar {rows} defs={changeDefsAuthor} text={changeText} query={f} onchange={setFilter} placeholder="Search or filter changes" placeholderShort="Search or filter" label="Search and filter changes" hints={{ repo: 'a repository', author: 'a person, or me' }} />
		<div class="qf" role="group" aria-label="Quick filters" data-quick-filters>
			{#each PRESETS as q (q.id)}
				{@const on = presetActive(f, q)}
				<button type="button" class="qf-chip" aria-pressed={on} data-quick={q.id} onclick={() => setFilter(togglePreset(f, q))}>{q.label}<span class="qf-n">{counts[q.id].toLocaleString('en-US')}</span></button>
			{/each}
		</div>
	</div>
	<div class="plb-wrap"><div class="plb" data-layout="aside-fluid" data-layout-reason="Landed is a different list from In flight: what finished, beside what moves">
		<div class="plb-main" id="in-flight" data-group="In flight">
			<Card icon={RocketOutline} title="In flight" padded={false}>
				{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle" data-inflight-count>{filtered ? `${P.total} of ${all.total}` : `${P.total} ${P.total === 1 ? 'change' : 'changes'}`}</span>{/snippet}
				{#if filtered && !P.total}
					<div class="flex items-center justify-between gap-3 px-4 py-3" data-filter-empty>
						<p class="t-meta text-fg-subtle">No changes match this filter.</p>
						<button type="button" class="btn btn-secondary" onclick={() => setFilter(EMPTY_QUERY)} data-filter-clear>Clear filters</button>
					</div>
				{/if}
				{#if !(filtered && !P.total)}
				<div class="plb-cq">
					<ol class="plb-route change-rows">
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
								<ul class="plb-rows">
									{#each views[s.col].shown as it (it.key)}{@render row(it)}{/each}
									{#if views[s.col].more > 0 || (open[s.col] && foldable(s.rows.length, STOP_CAP))}
										<li class="plb-more-li"><button type="button" class="plb-more tap-link fold-ring" data-more={s.col} aria-expanded={!!open[s.col]} onclick={() => more(s.col)}>{#if open[s.col]}Show less<ChevronUpOutline class="h-3.5 w-3.5" aria-hidden="true" />{:else}{views[s.col].more} more at {s.col === 'merged' ? 'released' : s.col}<ChevronDownOutline class="h-3.5 w-3.5" aria-hidden="true" />{/if}</button></li>
									{/if}
								</ul>
							</li>
						{/each}
					</ol>
				</div>
				{/if}
			</Card>
		</div>
		<section class="plb-side" id="landed" data-group="Landed">
			<Card icon={CheckOutline} title="Landed" padded={false}>
				{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle" data-landed-count>{filtered ? `${P.landed.length} of ${all.landed.length}` : `${P.landed.length} ${P.landed.length === 1 ? 'change' : 'changes'}`}</span>{/snippet}
				{#if P.landed.length}
					<ul class="plb-landed change-rows">
						{#each landedView.shown as l (l.key)}{@render lrow(l)}{/each}
					</ul>
					{#if landedView.more > 0 || (open['landed'] && foldable(P.landed.length, LANDED_CAP))}<button type="button" class="plb-more plb-more-l tap-link fold-ring" data-more="landed" aria-expanded={!!open['landed']} onclick={() => more('landed')}>{#if open['landed']}Show less<ChevronUpOutline class="h-3.5 w-3.5" aria-hidden="true" />{:else}{landedView.more} more landed<ChevronDownOutline class="h-3.5 w-3.5" aria-hidden="true" />{/if}</button>{/if}
				{:else}
					<p class="t-meta px-4 py-3 text-fg-subtle" data-filter-empty>{filtered ? 'No changes match this filter.' : 'Nothing has landed yet.'}</p>
				{/if}
				{#if P.rest.length}
					<button type="button" class="plb-more plb-more-l tap-link fold-ring" data-more="rest" aria-expanded={!!open['rest']} onclick={() => more('rest')}>{#if open['rest']}Hide at rest<ChevronUpOutline class="h-3.5 w-3.5" aria-hidden="true" />{:else}{P.rest.length} at rest<ChevronDownOutline class="h-3.5 w-3.5" aria-hidden="true" />{/if}</button>
					{#if open['rest']}<ul class="plb-landed change-rows" data-at-rest>{#each P.rest as r (r.key)}{@render rrow(r)}{/each}</ul>{/if}
				{/if}
			</Card>
		</section>
	</div></div>
</div>

<style>
	.plb-filter { min-width: 0; }
	/* the fold row: a quiet text button on the title's x (44) like the "N services" toggle, 40px tall, snaps to the row rhythm */
	.plb-more-li { grid-column: 1 / -1; list-style: none; }
	.plb-more { display: flex; align-items: center; gap: 4px; min-height: 40px; margin: 0; padding: 0 16px 0 76px; width: 100%; border: 0; background: transparent; color: var(--k-fg-muted); font-size: 13px; font-weight: 500; text-align: left; cursor: pointer; }
	.plb-more:hover { color: var(--k-fg); background: var(--k-hover); }
	.plb-more:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.plb-more-l { padding-left: 16px; border-top: 1px solid var(--k-line); min-height: 40px; }
	@container (max-width: 560px) { .plb-more { padding-left: 36px; min-height: 44px; } .plb-more-l { padding-left: 12px; } }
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
	/* QUICK FILTERS: the rollouts r6 saved-view chip grammar (32 tall, r6, 12/500, count at meta size). The active one is filled and in fg,
	   with a 1px line, so it reads as pressed (coordinator: "the active chip must be clearly marked"). */
	.qf { display: flex; align-items: center; gap: 4px; margin-top: 8px; overflow-x: auto; scrollbar-width: none; }
	.qf-chip { display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px; border-radius: 6px; border: 1px solid transparent; background: transparent; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); white-space: nowrap; cursor: pointer; }
	.qf-chip:hover { background: var(--k-hover); }
	.qf-chip[aria-pressed='true'] { background: var(--k-surface); border-color: var(--k-fg-subtle); color: var(--k-fg); font-weight: 600; }
	.qf-chip[aria-pressed='true'] .qf-n { color: var(--k-fg-muted); }
	.qf-chip:focus-visible { outline: 2px solid var(--k-active); outline-offset: 2px; }
	.qf-n { font-weight: 400; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	/* phone: every preset in view, wrapping to a second line (AD opts r2 #4: a scrolled-off chip had no hint) */
	@media (max-width: 639.98px) { .qf-chip { height: 44px; } .qf { flex-wrap: wrap; overflow: visible; } }
</style>
