<svelte:options runes={true} />

<script lang="ts">
	/**
	 * /ROLLOUTS ALTERNATIVE r6 "Search + preview" (?opt=r6; WHY.md §7.7; v2 after Luka 13:21: the product QueryBar with tokens, the preview = the film overview at card scale).
	 * ROLE: find one rollout fast in a compact list and read its film pipeline without leaving the page.
	 * Who: the on-call and the developer who knows the name (or the env, or "mine") and wants the state and the change at once.
	 *   QueryBar (the shared searchbar)  ·  saved views: All · Needs you · Mine · Prod · Held, each a count
	 *   >= 1024  data-layout="aside-fluid" 3fr | 2fr: the finder list Card (rows 44: identity . state . where . age, ROW-SPEC-r6; ↑/↓ moves, Enter opens,
	 *            ?sel= keeps the selection on reload) | the Preview Card for the selected rollout, sticky; the first row (the top needs-you one) preselected.
	 *   < 1024   the list alone; a row tap opens the preview as a sheet (R6Sheet: bottom < 640, right 640-1023), never a silent navigation.
	 * NEW BY DESIGN: R6Row (a finder row: no existing row is one line of mark, name, tag, age) and R6Preview (no existing card shows one rollout
	 * beside a list). Reuses Card, QueryBar (RolloutFilters), StatusMark/FilmMark, Chip env tag, StopTrack, AppGlyph, nav-link, .btn.
	 * Scale: EVERY rollout is in the list (Luka 18:20): a virtual list, only the window the viewer sees plus an overscan is in the DOM (fixed heights: rows
	 * 44 / 56 phone, group dividers 32), the scroller is <main> from sm up and the window below (frontend/src/lib/CLAUDE.md scroll model), never an inner
	 * scrollbar. The preview is one object of constant size. Views and sort sit on one line under the bar: chips with a leading mark + a sort menu.
	 */
	import { untrack, tick, type Snippet } from 'svelte';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import { ListOutline, UserOutline, UserCircleOutline, SortOutline, CheckOutline, ChevronDownOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { now } from '$lib/stores/time';
	import { NOW } from '../data';
	import QueryBar from '$lib/components/filter/QueryBar.svelte';
	import { EMPTY_QUERY, queryString, type FilterQuery } from '$lib/components/filter/filter-model';
	import R6Row from './R6Row.svelte';
	import R6Preview from './R6Preview.svelte';
	import EnvFilterHeader from '../fleet/EnvFilterHeader.svelte';
	import ClusterFilterHeader from '../fleet/ClusterFilterHeader.svelte';
	import { soleValue } from '../fleet/filter-head';
	import R6Sheet from './R6Sheet.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { apps } from '../data';
	import { laneOf } from '../Footprint.svelte';
	import { r6Base, r6Filter, selectedKey, listItems, offsetsOf, virtualRange, type ListItem, moveSel, viewQuery, parseR6, r6Params, r6Text, placesOf, sortOf, withSort, GROUPS, groupOf, SORTS, type SortId, type ViewId } from './r6-model';
	import type { PageProps } from '../pages';

	let { state: hs, header }: PageProps & { header?: Snippet } = $props();
	const nowMs = $derived((void $now, NOW.getTime()));

	/* the query and the selection live in the URL (?q=&state=&env=&ns=&needs=&by=&sel=); same echo rule as Rollouts.svelte. A saved view is
	   only a preset query: it writes its token into the bar, so the bar is the ONE filter source */
	let f = $state<FilterQuery>(parseR6(page.url.searchParams));
	let written = page.url.search;
	/* M1: the selection is local state (an arrow press never waits for the URL round trip); the URL follows, and an outside change of ?sel= wins */
	let sel = $state<string | null>(page.url.searchParams.get('sel'));
	let urlTimer: ReturnType<typeof setTimeout> | undefined;
	function write(nextF: FilterQuery, nextSel: string | null, lazy = false) {
		f = nextF;
		sel = nextSel;
		const p = r6Params(page.url.searchParams, nextF);
		p.delete('view');
		if (nextSel) p.set('sel', nextSel); else p.delete('sel');
		written = queryString(p);
		/* the list follows `f` at once; the URL catches up after a pause in typing (a navigation per keystroke cost ~200 ms on 1,000 rollouts) */
		clearTimeout(urlTimer);
		const to = `${page.url.pathname}${written}${page.url.hash}`;
		urlTimer = setTimeout(() => void goto(to, { replaceState: true, keepFocus: true, noScroll: true }), lazy ? 200 : nextF === f && nextSel !== null ? 0 : 250);
	}
	$effect(() => {
		const cur = page.url.search;
		if (cur === written) return;
		written = cur;
		f = parseR6(page.url.searchParams);
		sel = page.url.searchParams.get('sel');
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
	$effect(() => {
		void srcKey; void minute; void hs;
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
	/* the selection is NOT an input of the filter (limit Infinity keeps every row): an arrow press re-derives only `key`, never the 1,000-row list (lag fix) */
	const M = $derived(r6Filter(B, fList, Infinity, null));
	const key = $derived(selectedKey(M.rows, sel, B.asks));
	const rowOf = $derived(new Map(M.rows.map((r) => [r.key, r])));
	/* the highlight (`key`) moves at once; the preview follows on an 80 ms trailing beat, so holding an arrow never rebuilds it per row */
	let pvKey = $state<string | null>(untrack(() => key));
	let pvTimer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		const k = key;
		if (untrack(() => pvKey) === k) return;
		clearTimeout(pvTimer);
		pvTimer = setTimeout(() => (pvKey = k), 80);
		return () => clearTimeout(pvTimer);
	});
	const cur = $derived((pvKey && rowOf.get(pvKey)) || (key ? rowOf.get(key) : null) || null);
	const filtered = $derived(M.matched !== M.D.total);

	/* column C: the app's lane (the preview's own), built lazily for the rows on screen only, once per app */
	const A = $derived(apps(hs));
	const laneCache = $derived(new Map<string, ReturnType<typeof laneOf>['lane'] | null>());
	function whereOf(it: { name: string; tier: string }) {
		if (!laneCache.has(it.name)) {
			const a = A.items.find((x) => x.app === it.name);
			laneCache.set(it.name, a ? laneOf(a, A.R.c.m as never, A.R.c.events as never).lane : null);
		}
		return placesOf(laneCache.get(it.name) ?? null, it.tier);
	}

	/* the split is >= 1024; below it a row tap opens the sheet. ↑/↓ move only in the split */
	let split = $state(false);
	let sheet = $state(false);
	$effect(() => {
		const mq = matchMedia('(min-width: 1024px)');
		const on = () => (split = mq.matches);
		on();
		mq.addEventListener('change', on);
		return () => mq.removeEventListener('change', on);
	});
	const select = (k: string | null) => write(f, k, true);
	function tap(k: string) { select(k); if (!split) sheet = true; }
	/* ↑/↓ from the search bar while its panel is closed move the selection too (capture: before the bar would open its panel) */
	function barkey(e: KeyboardEvent) {
		if (!split || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.metaKey || e.ctrlKey || e.altKey) return;
		const t = e.target as HTMLElement | null;
		if (!t?.closest('.qb') || document.querySelector('.qb-panel')) return;
		const k = moveSel(M.rows, key, e.key === 'ArrowDown' ? 1 : -1);
		if (!k) return;
		e.preventDefault(); e.stopPropagation();
		select(k);
		reveal(k);
	}
	function onkey(e: KeyboardEvent) {
		if (!split || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
		const t = e.target as HTMLElement | null;
		if (t && (t.closest('input, textarea, select, [contenteditable]') || (t.closest('a, button') && !t.closest('[data-r6-list]')))) return;
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			const k = moveSel(M.rows, key, e.key === 'ArrowDown' ? 1 : -1);
			if (!k) return;
			e.preventDefault();
			select(k);
			reveal(k);
			void tick().then(() => document.querySelector<HTMLElement>(`[data-r6-row][data-key="${CSS.escape(k)}"] a`)?.focus({ preventScroll: true }));
		} else if (e.key === 'Enter' && cur && (t === document.body || t?.closest('[data-r6-list]'))) {
			e.preventDefault();
			void goto(cur!.href);
		}
	}
	const HINTS: Record<string, string> = { state: 'In flight, Waiting, Held, At rest', sort: 'State, Recent, Name, Env' };
	const pick = (id: ViewId) => write(viewQuery(id, f), null);
	const sortNow = $derived(sortOf(f));
	const setSort = (id: SortId) => write(withSort(f, id), sel);
	const SORT_LABEL: Record<SortId, string> = { state: 'State', recent: 'Recent', name: 'Name', env: 'Env' };
	/* the bar's counts treat the sort token as matching every row (it orders, it never filters) */
	const barDefs = $derived(M.defs.map((d) => (d.key === 'sort' ? { ...d, of: () => sortNow } : d)));
	const GROUP = new Map(GROUPS.map((g) => [g.id, g]));
	const grp = (it: Parameters<typeof groupOf>[0]) => (M.grouped ? (B.group.get(it) ?? groupOf(it, B.asks)) : null);

	/* the virtual list: a flat run of items (dividers and rows) of fixed heights; the range follows the scroller */
	let phone = $state(false);
	$effect(() => {
		const mq = matchMedia('(min-width: 640px)');
		const on = () => (phone = !mq.matches);
		on();
		mq.addEventListener('change', on);
		return () => mq.removeEventListener('change', on);
	});
	const rowH = $derived(phone ? 56 : 44);
	const items = $derived(listItems(M.rows, M.grouped ? (i) => grp(i)! : null));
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
	/* an arrow press scrolls the selected row into view (a row outside the window is not in the DOM, so scroll by arithmetic, then render it now) */
	function reveal(k: string) {
		if (!listEl) return;
		const i = items.findIndex((x) => x.kind === 'row' && x.item.key === k);
		if (i < 0) return;
		const { sc, view, rel } = geometry();
		const padT = sc ? 8 : 64, padB = sc ? 8 : 72;
		const t = offsets[i]!, b = offsets[i + 1]!;
		/* a divider right above the row stays with it */
		const tt = items[i - 1]?.kind === 'group' ? offsets[i - 1]! : t;
		const dy = tt < rel + padT ? tt - rel - padT : b > rel + view - padB ? b - (rel + view - padB) : 0;
		if (!dy) return;
		if (sc) sc.scrollTop += dy; else window.scrollBy({ top: dy, behavior: 'instant' });
		update();
	}
	const itemKey = (x: ListItem) => (x.kind === 'group' ? `g:${x.group}` : x.item.key);
	let sortOpen = $state(false);
	$effect(() => {
		if (!sortOpen) return;
		const away = (e: Event) => { if (!(e.target as HTMLElement | null)?.closest('[data-r6-sort]')) sortOpen = false; };
		const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { sortOpen = false; document.querySelector<HTMLElement>('[data-sort-btn]')?.focus(); } };
		document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
		return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
	});
</script>

<svelte:window onkeydown={onkey} onkeydowncapture={barkey} />

<div class="w-full px-4 py-6 sm:px-6" data-rollouts-page data-page="rollouts-r6">
	<h1 class="sr-only">Rollouts</h1>
	{#if M.D.empty}
		<div class="empty" data-list-empty><ListOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" /><p class="t-ui text-fg">No rollouts yet</p><p class="t-meta text-fg-subtle">Rollouts appear here as soon as one is deployed.</p></div>
	{:else}
		<div class="qbw mb-4"><QueryBar rows={M.all} defs={barDefs} text={r6Text} query={f} onchange={(n) => write(n, null)} hints={HINTS} placeholder="Search rollouts, or filter by state, env, needs:you, by:me" placeholderShort="Search or filter" label="Search and filter rollouts" /></div>
		<div class="vr"><div class="vw" role="tablist" aria-label="Saved views" data-r6-views>
			{#each M.views as v (v.id)}
				<button type="button" role="tab" class="vt" aria-selected={v.active} data-view={v.id} onclick={() => pick(v.id)}>
					{#if v.id === 'needs'}<UserCircleOutline class="vi" size="sm" aria-hidden="true" />{:else if v.id === 'mine'}<UserOutline class="vi" size="sm" aria-hidden="true" />{:else if v.id === 'failing'}<span class="vd"><WaveMark mark={waveMark([{ state: 'failed' }])} /></span>{:else if v.id === 'held'}<span class="vd"><WaveMark mark={waveMark([{ state: 'held' }])} /></span>{/if}{v.label}<span class="vn">{v.count.toLocaleString('en-US')}</span></button>
			{/each}
		</div>
		<div class="sw" data-r6-sort><button type="button" class="vt vs" aria-haspopup="menu" aria-expanded={sortOpen} data-sort-btn title="Sort" onclick={() => (sortOpen = !sortOpen)}><SortOutline class="vi" size="sm" aria-hidden="true" />{SORT_LABEL[sortNow]}<ChevronDownOutline class="vi" size="sm" aria-hidden="true" /></button>
			{#if sortOpen}<div class="sm" role="menu" aria-label="Sort by">{#each SORTS as id (id)}<button type="button" role="menuitemradio" aria-checked={sortNow === id} class="si" data-sort={id} onclick={() => { setSort(id); sortOpen = false; }}><span class="sc">{#if sortNow === id}<CheckOutline class="vi" size="sm" aria-hidden="true" />{/if}</span>{SORT_LABEL[id]}</button>{/each}</div>{/if}
		</div></div>
		<!-- the header slot: a caller's own, else the Fleet lane's slim strip when the query names exactly one env: or cluster: (exp/fleet filter-head) -->
		{#if header}<div class="mb-4" data-r6-header-slot>{@render header()}</div>
		{:else if soleValue(f, 'env') && !soleValue(f, 'cluster')}<div class="mb-4" data-r6-header-slot><EnvFilterHeader {f} now={nowMs} /></div>
		{:else if soleValue(f, 'cluster') && !soleValue(f, 'env')}<div class="mb-4" data-r6-header-slot><ClusterFilterHeader {f} now={nowMs} /></div>{/if}
		<div class="sp" data-layout="aside-fluid" data-layout-reason="Finder list beside the preview of the selected rollout: different content, one object">
			<section class="min-w-0" data-rollout-list data-r6-list>
				{#if M.rows.length}
					<Card icon={ListOutline} title="Rollouts" padded={false}>
						{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle">{filtered ? `${M.rows.length.toLocaleString('en-US')} of ${M.D.total.toLocaleString('en-US')}` : M.D.total.toLocaleString('en-US')}</span>{/snippet}
						<ul class="rows" data-row-grid bind:this={listEl}>
							{#if topPad}<li class="sp-h" style="height:{topPad}px" aria-hidden="true"></li>{/if}
							{#each slice as x (itemKey(x))}{#if x.kind === 'group'}<li class="gh" data-r6-group={x.group}><WaveMark mark={waveMark([{ state: GROUP.get(x.group)!.mark }])} /><span class="gw">{GROUP.get(x.group)!.label}</span><span class="gn">{M.groupCounts[x.group].toLocaleString('en-US')}</span></li>{:else}<R6Row item={x.item} selected={split && x.item.key === key} where={whereOf(x.item)} onselect={tap} />{/if}{/each}
							{#if botPad}<li class="sp-h" style="height:{botPad}px" aria-hidden="true"></li>{/if}
						</ul>
					</Card>
				{:else}
					<div class="empty" data-list-empty data-filter-empty>
						<ListOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
						<p class="t-ui text-fg">No rollouts match</p>
						<button type="button" class="btn btn-secondary btn-sm mt-3" onclick={() => write(EMPTY_QUERY, null)}>Clear filters</button>
					</div>
				{/if}
			</section>
			{#if cur && split}<aside class="pvw" aria-label="Preview" data-r6-aside><R6Preview item={cur} {hs} /></aside>{/if}
		</div>
		{#if cur && sheet && !split}<R6Sheet onclose={() => (sheet = false)}><R6Preview item={cur} {hs} /></R6Sheet>{/if}
	{/if}
</div>

<style>
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 32px 16px; text-align: center; border: 1px solid var(--k-line); border-radius: 8px; }
	.empty p { margin: 0; }
	.rows { display: grid; grid-template-columns: minmax(0, 1fr); list-style: none; margin: 0; padding: 0; }
	/* the four columns of ROW-SPEC-r6 (>= 640); the 0-wide edge tracks + the 16 gap = the card's 16 inset */
	@media (min-width: 640px) { .rows { grid-template-columns: 0 minmax(7rem, 1.2fr) 9rem minmax(7rem, 1fr) 6.5rem 2.5rem 0; column-gap: 16px; } }
	/* the spec's tracks (15rem / 12rem) once the list is wide enough for them; the 1024-1279 split gives the list ~470-600 */
	/* 1024-1279: the preview takes 2fr, so the list (~470 at 1100) drops column C (the wave dots; the preview strip draws the places) and its
	   tracks shrink to fit: nothing overflows the card or pushes the age out (1100 check, 2026-12-04) */
	@media (min-width: 1024px) and (max-width: 1279.98px) { .rows { grid-template-columns: 0 minmax(0, 1.2fr) 8rem minmax(0, 1fr) 0 2.5rem 0; } }
	@media (min-width: 1280px) { .rows { grid-template-columns: 0 minmax(10rem, 1.2fr) 10rem minmax(9rem, 1fr) 7rem 2.5rem 0; } }
	/* D2: the long form "2 of 3 regions deployed" (>= 1536) needs a wider where column than the short "2/3 deployed" */
	@media (min-width: 1536px) { .rows { grid-template-columns: 0 minmax(10rem, 1.2fr) 10rem minmax(9rem, 1fr) 11rem 2.5rem 0; } }
	/* the shared searchbar spans the page here (QueryBar caps itself at 720 for the pages that sit it beside other controls) */
	.qbw :global(.qb) { max-width: none; }
	.sp-h { grid-column: 1 / -1; padding: 0; }
	.vr { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; margin-bottom: 16px; }
	.sw { position: relative; }
	.sm { position: absolute; right: 0; top: calc(100% + 4px); z-index: 20; min-width: 10rem; padding: 4px; border-radius: 8px; background: var(--k-surface); border: 1px solid var(--k-line-strong); box-shadow: 0 8px 24px rgb(0 0 0 / 0.16); display: flex; flex-direction: column; }
	.si { display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px 0 4px; border: 0; border-radius: 6px; background: transparent; font-size: 13px; line-height: 20px; color: var(--k-fg); text-align: left; cursor: pointer; }
	.si:hover, .si:focus-visible { background: var(--k-hover); outline: none; }
	.sc { display: inline-flex; width: 16px; justify-content: center; flex: none; }
	.gh { grid-column: 1 / -1; display: flex; align-items: center; gap: 4px; height: 32px; padding: 0 16px 0 12px; border-top: 1px solid var(--k-line-subtle); background: var(--k-surface); font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg); }
	.gh:first-child { border-top: 0; }
	.gn { font-weight: 400; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; margin-left: 4px; }
	.rows :global(.gh + .r .in) { border-top: 0; }
	.vw { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-width: 0; flex: 0 1 auto; }
	.vt { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 6px; border: 1px solid transparent; background: transparent; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); white-space: nowrap; cursor: pointer; }
	.vt:hover { background: var(--k-hover); }
	.vt[aria-selected='true'] { background: var(--k-surface); border-color: var(--k-line-strong); color: var(--k-fg); }
	.vt :global(.vi) { width: 16px; height: 16px; color: var(--k-fg-subtle); flex: none; }
	.vd { display: inline-flex; margin: 0 -4px 0 -5px; }
	.vs[aria-expanded='true'] { background: var(--k-hover); }
	.vt:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
	.vn { font-weight: 400; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.sp { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; min-width: 0; }
	@media (min-width: 1024px) {
		.sp { grid-template-columns: minmax(0, 5fr) minmax(0, 3fr); align-items: start; }
		.pvw { display: block; position: sticky; top: 16px; min-width: 0; }
	}
	/* phone: the views scroll sideways; the last one fades at the edge so the row reads as more than the screen (AD r2 M5) */
	@media (max-width: 639.98px) { .vt { height: 44px; } .si { height: 44px; } .vr { gap: 4px; justify-content: flex-start; } .vw { display: contents; } .sw { margin-left: auto; } }
</style>
