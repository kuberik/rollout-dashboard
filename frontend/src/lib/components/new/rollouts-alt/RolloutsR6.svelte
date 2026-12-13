<svelte:options runes={true} />

<script lang="ts">
	/**
	 * /ROLLOUTS r6 a-tweak "Search + open" (Luka 2026-12-07: the preview pane confused him; clicking a rollout opens the rollout page).
	 * ROLE: find one rollout fast in a compact list and open it. No preview, no selection, no sheet: each row is ONE link (R6Row, chevron at the end).
	 *   QueryBar (the shared searchbar)  .  view chips: Needs you . Mine . Failing . Held (no "All": the bar is the filter; tapping an active chip clears it) + a sort menu
	 *   the list Card: sticky state dividers (Needs you, In flight, Held, At rest) name each state ONCE; a row repeats a state word only when it differs
	 *   from its group's, and carries the facts the preview had: app glyph, "-> target" (current version at rest), the change moving, an inline Approve.
	 *   Columns are sized by the list's CONTAINER (not the viewport): >= 800 one 44px line, below it the 3-line row (88px), so 1280 with the sidebar no longer squeezes.
	 * NEW BY DESIGN: R6Row's carried facts (no existing row shows target version + change + Approve on one line). Reuses Card, QueryBar, QuickFilters, WaveMark, Chip, AppGlyph.
	 * LABELS (label-grouping, 2026-12-12): the bar also filters by the rollouts' Kubernetes labels (`team:payments`, URL `?label.team=payments`); the
	 *   Group menu (LabelControl) swaps the state dividers for dividers of one label's values ("payments  12 rollouts"), remembered under `kuberik.groupBy.rollouts`;
	 *   the Label menu writes the same tokens into the bar. Default (no group, no label token) = the page as it was.
	 * Scale: EVERY rollout is in the list (virtual window, fixed heights: rows 44 / 88 narrow, dividers 32); the scroller is <main> from sm up and the window below.
	 */
	import { untrack, tick, type Snippet } from 'svelte';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import { ListOutline, SortOutline, CheckOutline } from 'flowbite-svelte-icons';
	import ToolbarMenu from '$lib/components/labels/ToolbarMenu.svelte';
	import GroupRollup from '$lib/components/labels/GroupRollup.svelte';
	import LabelControl from '$lib/components/labels/LabelControl.svelte';
	import { unappliedTokens, clearUnapplied } from '../label-unapplied';
	import { labelClausesOf, clearWord as clearWordOf, labelKeyOf, withoutLabelClauses, tokenKeyOf, toggleLabelValue } from '$lib/labels/labels';
	import LabelEmpty from '$lib/components/labels/LabelEmpty.svelte';
	import { groupByState } from '../group-by.svelte';
	import Card from '$lib/components/Card.svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { now } from '$lib/stores/time';
	import { NOW } from '../data';
	import QueryBar from '$lib/components/filter/QueryBar.svelte';
	import { EMPTY_QUERY, queryString, toggleValue, removeClause, type FilterQuery } from '$lib/components/filter/filter-model';
	import R6Row from './R6Row.svelte';
	import QuickFilters, { type QuickItem, type QuickLead } from '$lib/components/filter/QuickFilters.svelte';
	import EnvFilterHeader from '../fleet/EnvFilterHeader.svelte';
	import ClusterFilterHeader from '../fleet/ClusterFilterHeader.svelte';
	import { soleValue } from '../fleet/filter-head';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import CardSkeleton from '$lib/components/skeleton/CardSkeleton.svelte';
	import { setValues, clauseOf } from '$lib/components/filter/filter-model';
	import { toggleView, fleetPending, OWN_KEYS } from './r6-model';
	import { r6Base, r6Filter, r6LabelMenu, listItems, offsetsOf, virtualRange, type ListItem, viewQuery, parseR6, r6Params, r6Text, sortOf, withSort, GROUPS, groupOf, SORTS, type SortId, type ViewId, type GroupId } from './r6-model';
	import type { PageProps } from '../pages';
	import { narrowHeightOf } from './r6-facts';

	let { state: hs, header }: PageProps & { header?: Snippet } = $props();
	const nowMs = $derived((void $now, NOW.getTime()));

	/* the query and the selection live in the URL (?q=&state=&env=&ns=&needs=&by=&sel=); same echo rule as Rollouts.svelte. A saved view is
	   only a preset query: it writes its token into the bar, so the bar is the ONE filter source */
	let f = $state<FilterQuery>(parseR6(page.url.searchParams));
	let written = page.url.search;
	let urlTimer: ReturnType<typeof setTimeout> | undefined;
	function write(nextF: FilterQuery, lazy = false) {
		f = nextF;
		const p = r6Params(page.url.searchParams, nextF);
		p.delete('view');
		p.delete('sel');
		written = queryString(p);
		/* the list follows `f` at once; the URL catches up after a pause in typing (a navigation per keystroke cost ~200 ms on 1,000 rollouts) */
		clearTimeout(urlTimer);
		const to = `${page.url.pathname}${written}${page.url.hash}`;
		urlTimer = setTimeout(() => void goto(to, { replaceState: true, keepFocus: true, noScroll: true }), lazy ? 200 : 250);
	}
	$effect(() => {
		const cur = page.url.search;
		if (cur === written) return;
		written = cur;
		f = parseR6(page.url.searchParams);
	});

	/* derive once: the fleet half follows the state (and the clock by the minute, for the ages), a keystroke only re-filters */
	const minute = $derived(Math.floor(nowMs / 60000));
	/* derive once, then at most once a second: the fleet half (1,000+ items, ~150 ms) is built at once on the first data, then follows the live
	   source's DATA (its arrays) or the minute on a 1 s trailing beat, never on every update or clock tick; a keystroke only re-filters (stress: the
	   main thread was blocked 0.6-1.6 s at a time while the source streamed in, so typing lagged for 5 s) */
	const srcKey = $derived.by(() => { const s = liveSource(); return s ? [s.rollouts, s.environments, s.changes, s.kustomizations, s.healthChecks, s.schedules, s.rolloutTests, s.me] : null; });
	let B = $state.raw(untrack(() => r6Base(hs, minute * 60000)));
	let baseTimer: ReturnType<typeof setTimeout> | undefined;
	let first = true;
	/* R4-UX-01: until the viewer's identity and changes land, Needs you / Mine / change titles are unknown: the list waits (a skeleton, never a
	   first paint that rewrites itself), at most 5 s, and is built the moment they land (not on the 1 s beat) */
	let waited = $state(false);
	$effect(() => { const t = setTimeout(() => (waited = true), 5000); return () => clearTimeout(t); });
	const pending = $derived(fleetPending() && !waited);
	let wasPending = untrack(() => pending);
	$effect(() => {
		void srcKey; void minute; void hs;
		const p = pending;
		if (wasPending && !p) { wasPending = false; first = false; clearTimeout(baseTimer); B = untrack(() => r6Base(hs, minute * 60000)); return; }
		wasPending = p;
		if (first) { first = false; return; }
		clearTimeout(baseTimer);
		baseTimer = setTimeout(() => (B = untrack(() => r6Base(hs, minute * 60000))), 1000);
		return () => clearTimeout(baseTimer);
	});
	/* the list follows the bar on a 120 ms trailing beat while TEXT is typed (tokens, views and sorts apply at once): a keystroke repaints only the
	   bar, and the list, the groups and the preview catch up when the typing pauses (stress: the first key cost ~300 ms re-deriving the preview) */
	let fList = $state.raw(untrack(() => f));
	let listTimer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		const next = f;
		const prev = untrack(() => fList);
		clearTimeout(listTimer);
		const onlyText = next.q !== prev.q && JSON.stringify(next.clauses) === JSON.stringify(prev.clauses);
		if (onlyText) listTimer = setTimeout(() => (fList = next), 120);
		else fList = next;
		return () => clearTimeout(listTimer);
	});
	/* GROUP BY A LABEL: the key is remembered per page; a key the fleet no longer carries groups nothing (r6Filter) */
	const gb = groupByState('rollouts');
	const groupBy = $derived(gb.key);
	const setGroup = (key: string) => gb.set(key);
	const M = $derived(r6Filter(B, fList, Infinity, null, groupBy));
	const labelClauses = $derived(labelClausesOf(f, OWN_KEYS));
	/* R5-UX-3: with words or another filter on too, the empty state's button clears them all and says so; label-only it names the label */
	const mixedFilter = $derived(!!f.q.trim() || f.clauses.some((c) => OWN_KEYS.has(c.key)));
	const clearWord = $derived(clearWordOf(labelClauses.map((c) => labelKeyOf(c.key, OWN_KEYS)), mixedFilter));
	/* R4-UX-1: menu counts = the rows the list keeps by everything but the label clauses (the autocomplete's numbers) */
	const menuKeys = $derived(r6LabelMenu(B, fList));
	/* the Label menu writes bar tokens (`team:payments`), the bar stays the one filter source */
	const toggleLabel = (key: string, value: string) => write(toggleLabelValue(f, tokenKeyOf(key, OWN_KEYS), value));
	const filtered = $derived(M.matched !== M.D.total);

	/* the saved views as the shared QuickFilters chips (lib/components/filter, lifted from this page unchanged): Needs you = approval icon,
	   Mine = user icon, Failing / Held = their state dot, All = none */
	const LEAD: Partial<Record<ViewId, QuickLead>> = { needs: { icon: 'approval' }, mine: { icon: 'user' }, failing: { dot: 'failed' }, held: { dot: 'held' } };
	const quick = $derived<QuickItem[]>(M.views.map((v) => ({ id: v.id, label: v.label, count: v.count, active: v.active, pending: pending && (v.id === 'needs' || v.id === 'mine'), lead: LEAD[v.id] })));
	const HINTS: Record<string, string> = { state: 'Needs you, In flight, Held, At rest', sort: 'State, Recent, Name, Env' };
	/* an active chip clears itself (there is no All chip to go back to) */
	const pick = (id: ViewId) => write(toggleView(id, f));
	const sortNow = $derived(sortOf(f));
	const setSort = (id: SortId) => write(withSort(f, id));
	const SORT_LABEL: Record<SortId, string> = { state: 'State', recent: 'Recent', name: 'Name', env: 'Env' };
	/* the bar's counts treat the sort token as matching every row (it orders, it never filters) */
	const barDefs = $derived(M.defs.map((d) => (d.key === 'sort' ? { ...d, of: () => sortNow } : d)));
	const GROUP = new Map(GROUPS.map((g) => [g.id, g]));
	/* a row's divider id: its state group, or (grouped by a label) its label group; null = no dividers */
	const grp = (it: Parameters<typeof groupOf>[0]): string | null => (M.groupKey ? (M.labelGroupOf.get(it) ?? null) : M.grouped ? (B.group.get(it) ?? groupOf(it, B.asks)) : null);
	const LG = $derived(new Map(M.labelGroups.map((g) => [g.id, g])));

	/* the virtual list: a flat run of items (dividers and rows) of fixed heights; the range follows the scroller */
	let cw = $state(typeof innerWidth === 'number' ? Math.max(0, innerWidth - (innerWidth >= 640 ? 280 : 34)) : 1000);
	/* the same 800 the row's @container rule uses: wide = one 44px line, narrow = 88px with a third line (change / Approve), 64px without (R2-DES-2) */
	const rowH = $derived(cw < 800 ? (it: Parameters<typeof narrowHeightOf>[0]) => narrowHeightOf(it, M.grouped ? gword(grp(it) as GroupId) : '') : 44);
	const items = $derived(listItems(M.rows, M.grouped || M.groupKey ? (i) => grp(i)! : null));
	const offsets = $derived(offsetsOf(items, rowH));
	let listEl = $state<HTMLElement | null>(null);
	let range = $state({ from: 0, to: 40 });
	/* D3: overscan = max(1200 px, 2 viewports) each side, in update(); ~two viewports of rows each side (>= 1200 px) so a fling never outruns the DOM; dividers are items in `offsets`, so they cannot break the window math */
	/* the scroller: the nearest scrolling ancestor (<main> from sm up), else the window (phone) */
	function scrollerOf(el: HTMLElement): HTMLElement | null {
		for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if (o === 'auto' || o === 'scroll') return p; }
		return null;
	}
	function geometry() {
		const sc = listEl ? scrollerOf(listEl) : null;
		const top = sc ? sc.getBoundingClientRect().top : 0;
		const view = sc ? sc.clientHeight : innerHeight;
		const rel = top - listEl!.getBoundingClientRect().top; /* list px at the scroller's top edge */
		return { sc, view, rel };
	}
	function update() {
		if (!listEl) return;
		const { view, rel } = geometry();
		const r = virtualRange(offsets, rel, view, Math.max(1200, 2 * view));
		if (r.from !== range.from || r.to !== range.to) range = r;
	}
	let raf = 0;
	const onscroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; update(); }); };
	$effect(() => {
		if (!listEl) return;
		const sc = scrollerOf(listEl);
		const tgt: HTMLElement | Window = sc ?? window;
		tgt.addEventListener('scroll', onscroll, { passive: true });
		window.addEventListener('resize', onscroll);
		return () => { tgt.removeEventListener('scroll', onscroll); window.removeEventListener('resize', onscroll); };
	});
	$effect(() => { void offsets; void listEl; untrack(update); });
	const slice = $derived(items.slice(range.from, range.to));
	const topPad = $derived(offsets[Math.min(range.from, items.length)] ?? 0);
	const botPad = $derived((offsets[items.length] ?? 0) - (offsets[Math.min(range.to, items.length)] ?? 0));
	/* the divider of the group the window starts inside, when its own divider is above the window: kept in the DOM so the sticky divider never vanishes in a long group */
	const pinned = $derived.by(() => {
		if (!(M.grouped || M.groupKey) || range.from <= 0 || items[range.from]?.kind === 'group') return null;
		for (let i = Math.min(range.from, items.length) - 1; i >= 0; i--) { const x = items[i]!; if (x.kind === 'group') return x.group; }
		return null;
	});
	/* a state's mark in a label group's rollup: the marks the state dividers and rows already use */
	const RMARK = { failing: 'failed', held: 'held', moving: 'deploying', waiting: 'approval' } as const;
	const gword = (g: GroupId) => GROUP.get(g)!.label;
	const itemKey = (x: ListItem) => (x.kind === 'group' ? `g:${x.group}` : x.item.key);
</script>

{#snippet rmark(state: 'failing' | 'held' | 'moving' | 'waiting' | 'total')}{#if state !== 'total'}<WaveMark mark={waveMark([{ state: RMARK[state] }])} />{/if}{/snippet}

{#snippet divider(g: string, pin: boolean)}
	{#if LG.has(g)}{@const lg = LG.get(g)!}<li class="gh lgh" class:gp={pin} data-r6-group={g} data-label-divider data-pinned={pin || undefined}><span class="gmk" aria-hidden="true"></span><span class="gw">{lg.title}</span><span class="gn gr"><GroupRollup parts={lg.rollup} mark={rmark} /></span></li>
	{:else}<li class="gh" class:gp={pin} data-r6-group={g} data-pinned={pin || undefined}><WaveMark mark={waveMark([{ state: GROUP.get(g as GroupId)!.mark }])} /><span class="gw">{gword(g as GroupId)}</span><span class="gn">{M.groupCounts[g as GroupId].toLocaleString('en-US')}</span></li>{/if}
{/snippet}

<div class="w-full px-4 py-6 sm:px-6" data-rollouts-page data-page="rollouts-r6">
	<h1 class="sr-only">Rollouts</h1>
	{#if M.D.empty}
		<div class="empty" data-list-empty><ListOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" /><p class="t-ui text-fg">No rollouts yet</p><p class="t-meta text-fg-subtle">Rollouts appear here as soon as one is deployed.</p></div>
	{:else}
		<div class="tb"><div class="qbw"><QueryBar strict notApplied={unappliedTokens(page.url.searchParams, OWN_KEYS)} onclearnotapplied={(k) => clearUnapplied(k, OWN_KEYS)} rows={M.all} defs={barDefs} text={r6Text} query={f} onchange={(n) => write(n)} hints={HINTS} placeholder="Search rollouts, or filter by state, env, needs:you, by:me" placeholderShort="Search or filter" label="Search and filter rollouts" /></div>
		<div class="vr"><div class="vw" data-r6-views><QuickFilters items={quick} onpick={(id) => pick(id as ViewId)} role="group" label="Saved views" /></div>
		{#if B.universe.length}<div class="vl"><LabelControl universe={menuKeys} taken={OWN_KEYS} {groupBy} ongroup={setGroup} clauses={labelClauses} ontoggle={toggleLabel} phoneWord={false} /></div>{/if}
		<div class="vc">
			<div class="sw" data-r6-sort><ToolbarMenu icon={SortOutline} text={SORT_LABEL[sortNow]} ariaLabel="Sort: {SORT_LABEL[sortNow]}" title="Sort" menuLabel="Sort by" data-sort-btn>
				{#snippet children(close)}{#each SORTS as id (id)}<button type="button" role="menuitemradio" aria-checked={sortNow === id} class="si" data-sort={id} onclick={() => { setSort(id); close(); }}><span class="sc">{#if sortNow === id}<CheckOutline class="vi" size="sm" aria-hidden="true" />{/if}</span>{SORT_LABEL[id]}</button>{/each}{/snippet}
			</ToolbarMenu></div>
		</div></div></div>
		<!-- the header slot: a caller's own, else the Fleet lane's slim strip when the query names exactly one env: or cluster: (exp/fleet filter-head) -->
		{#if header}<div class="mb-4" data-r6-header-slot>{@render header()}</div>
		{:else if soleValue(f, 'env') && !soleValue(f, 'cluster')}<div class="mb-4" data-r6-header-slot><EnvFilterHeader {f} now={nowMs} /></div>
		{:else if soleValue(f, 'cluster') && !soleValue(f, 'env')}<div class="mb-4" data-r6-header-slot><ClusterFilterHeader {f} now={nowMs} /></div>{/if}
		<section class="min-w-0 rl" data-rollout-list data-r6-list>
			{#if pending}
				<div aria-busy="true" data-r6-pending><CardSkeleton titleWidth="w-32" rollupWidth="w-16" rows={8} rowHeight={44} /></div>
			{:else if M.rows.length}
				{#if M.unknown.length}{@const u = M.unknown[0]!}<p class="unk t-meta text-fg-subtle" data-r6-unknown-note>No {u.label.toLowerCase()} “{u.value}”<button type="button" class="btn btn-secondary btn-xs" onclick={() => write(setValues(f, u.key, (clauseOf(f, u.key)?.values ?? []).filter((v) => !M.unknown.some((x) => x.key === u.key && x.value === v)), 'is'))}>Remove</button></p>{/if}
				<!-- R5-DES-7: the card is titled by what it holds (its count), never a second "Rollouts" under the page title -->
				<Card icon={ListOutline} title={filtered ? `${M.rows.length.toLocaleString('en-US')} of ${M.D.total.toLocaleString('en-US')} rollouts` : `${M.D.total.toLocaleString('en-US')} rollouts`} padded={false}>
					<div class="cq" bind:clientWidth={cw}>
					<ul class="rows" data-row-grid bind:this={listEl}>
						{#if pinned}{@render divider(pinned, true)}{/if}
						{#if topPad}<li class="sp-h" style="height:{topPad}px" aria-hidden="true"></li>{/if}
						{#each slice as x (itemKey(x))}{#if x.kind === 'group'}{@render divider(x.group, false)}{:else}<R6Row item={x.item} {hs} groupWord={M.grouped ? gword(grp(x.item) as GroupId) : ''} />{/if}{/each}
						{#if botPad}<li class="sp-h" style="height:{botPad}px" aria-hidden="true"></li>{/if}
					</ul>
					</div>
				</Card>
			{:else}
				{#if labelClauses.length && !M.unknown.length}
					<!-- R4-UX-5: a label filter that matches nothing is the ONE LabelEmpty every page uses -->
					<div data-list-empty data-filter-empty><LabelEmpty noun="rollout" {clearWord} onclear={() => write(mixedFilter ? EMPTY_QUERY : withoutLabelClauses(f, OWN_KEYS))} /></div>
				{:else}
				<div class="empty" data-list-empty data-filter-empty>
					<ListOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
					{#if M.unknown.length}{@const u = M.unknown[0]!}
						<p class="t-ui text-fg">No {u.label.toLowerCase()} “{u.value}”</p>
						<div class="uv" data-r6-unknown>{#each u.valid as v (v.value)}<button type="button" class="btn btn-secondary btn-sm" onclick={() => write(setValues(f, u.key, [v.value], 'is'))}>{v.word}</button>{/each}</div>
					{:else}<p class="t-ui text-fg">No rollouts match</p>{/if}
					<button type="button" class="btn btn-secondary btn-sm mt-3" onclick={() => write(EMPTY_QUERY)}>Clear filters</button>
				</div>
				{/if}
			{/if}
		</section>
	{/if}
</div>

<style>
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 32px 16px; text-align: center; border: 1px solid var(--k-line); border-radius: 8px; }
	.empty p { margin: 0; }
	.unk { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; }
	.uv { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px; margin-top: 8px; }
	.rows { display: grid; grid-template-columns: minmax(0, 1fr); list-style: none; margin: 0; padding: 0; }
	.cq { container: rl / inline-size; }
	/* Card clips with overflow: clip (not hidden) so the sticky dividers still stick to <main> / the window while the corners stay round */
	.rl :global(.card-cq) { overflow: clip; }
	/* wide (container >= 800): the row's subgrid; the 0-wide edge tracks + the 16 gap = the card's 16 inset. Tracks: name, env, state, version, change, age, chevron */
	/* R5-DES-1/2: what tells two rows apart is never cut: the env track holds the widest chip + the longest region ("STAGING" + "ap-southeast-2",
	   ~156px), the name track the longest app, the version track "4.41.0-41 -> 4.42.0-42"; the change takes the rest (minmax(0, 1fr)) and is the one
	   that gives way. 800-1099 (1280 beside the sidebar): the state stacks word over reason in a 7.5rem track; from 1100 it is one line */
	@container rl (min-width: 800px) { .rows { grid-template-columns: 0 10rem 9.75rem 7.5rem 9.75rem minmax(0, 1fr) 3rem 1rem 0; column-gap: 12px; } }
	@container rl (min-width: 1100px) { .rows { grid-template-columns: 0 10rem 9.75rem 11rem 9.75rem minmax(0, 1fr) 3rem 1rem 0; } }
	@container rl (min-width: 1300px) { .rows { column-gap: 16px; grid-template-columns: 0 minmax(11rem, 14rem) 11.5rem 14rem 11.5rem minmax(0, 1fr) 3rem 1rem 0; } }
	/* the shared searchbar spans the page here (QueryBar caps itself at 720 for the pages that sit it beside other controls) */
	.qbw :global(.qb) { max-width: none; }
	.qbw { margin-bottom: 16px; }
	.sp-h { grid-column: 1 / -1; padding: 0; }
	.vr { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; margin-bottom: 16px; }
	.vl { margin-left: auto; min-width: 0; }
	.vc { display: flex; align-items: center; min-width: 0; }
	.gh { grid-column: 1 / -1; position: sticky; top: var(--r6-top, 0px); z-index: 2; display: flex; align-items: center; gap: 4px; height: 32px; padding: 0 16px 0 12px; border-top: 1px solid var(--k-line-subtle); background: var(--k-surface); font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg); }
	.gh:first-child { border-top: 0; }
	.gp { margin-bottom: -32px; }
	/* a label divider's words start where a state divider's do (its 16px mark + the 4px gap), its rollup is the one grammar of every page: "2 failing · 1 held · 25 rollouts" (R2 s1) */
	/* R3-DES-2: 24px (the mark column 16 + 8) so the value starts exactly where the row names below it start */
	.gmk { width: 28px; flex: none; }
	/* R4-DES-5: tie the divider to the ROW NAME column, not to the title: the row's gap is 12px at container 800-1299 and 16px below/above it, so the name sits 4px further right there */
	@container rl (min-width: 800px) and (max-width: 1299.98px) { .gmk { width: 24px; } }
	.lgh .gw { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.gr { display: inline-flex; align-items: center; margin-left: 8px; min-width: 0; line-height: 16px; }
	@media (max-width: 639.98px) { .gr { margin-left: 6px; } }
	.gn { font-weight: 400; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; margin-left: 4px; }
	.rows :global(.gh + .r .in) { border-top: 0; }
	.vw { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-width: 0; flex: 0 1 auto; }
	/* phone: the views scroll sideways; the last one fades at the edge so the row reads as more than the screen (AD r2 M5) */
	/* phone: the document scrolls under the fixed header group; the divider sits under it, and at 0 while the header is slid away (AppsRefined's lane head idiom) */
	@media (max-width: 639.98px) { .rows { --r6-top: var(--header-h, 0px); } :global(html:has(.header-group[data-hidden='true'])) .rows { --r6-top: 0px; } 
		/* R1-DES-8: Group and Label are icon-only buttons at the right of the SEARCH row (the chips + sort row has no room for three more 44px targets at 390): no new row */
		.tb { display: grid; grid-template-columns: minmax(0, 1fr) 44px 44px; column-gap: 0; row-gap: 16px; align-items: center; margin-bottom: 16px; } .tb .vr { display: contents; } .qbw { grid-column: 1; grid-row: 1; margin-bottom: 0; } .vl { grid-column: 2 / 4; grid-row: 1; margin-left: 4px; align-self: start; } .vl :global(.lc) { gap: 0; } .vw { grid-column: 1 / 3; grid-row: 2; flex-wrap: nowrap; } .vc { grid-column: 3; grid-row: 2; } .vw :global(.qfs) { flex-wrap: nowrap; }
		/* R5-DES-12 / R5-UX-11: the four chips and the sort on ONE line at 390: tighter chip padding, the sort as its icon (its label stays for AT) */
		.vw :global(.qfs) { gap: 2px; } .vw :global(.qft) { padding: 0 4px; gap: 4px; } }
</style>
