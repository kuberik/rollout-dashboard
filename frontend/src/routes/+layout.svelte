<script lang="ts">
	import '../app.css';
	import Navbar from '../lib/Navbar.svelte';
	import Sidebar from '../lib/Sidebar.svelte';
	import MobileTabBar from '../lib/MobileTabBar.svelte';
	import FailureToasts from '../lib/components/FailureToasts.svelte';
	import LiveRegion from '$lib/components/LiveRegion.svelte';
	import MarksFlag from '$lib/components/MarksFlag.svelte';
	import FleetAppNames from '$lib/components/FleetAppNames.svelte';
	import FleetGate from '$lib/components/new/FleetGate.svelte';
	import ApprovalLayer from '$lib/components/new/ApprovalLayer.svelte';
	import { installApprovalCache } from '$lib/components/new/approvals.svelte';
	import { QueryClient, QueryClientProvider } from '@tanstack/svelte-query';
	import { queryRetry, queryRetryDelay, pollWhenHealthy, staleTimeWhenHealthy } from '$lib/api/errors';
	import { startEventStream } from '$lib/api/events';
	import { installHoverPrefetch } from '$lib/api/hover-prefetch';
	import { installGithubPersistence } from '$lib/api/github-persist';
	import { installFleetPersistence } from '$lib/api/fleet-persist';
	import { installReleaseCatalogueFeed } from '$lib/releases/feed';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { onDestroy, onMount, tick } from 'svelte';
	import { provideShellChrome } from '$lib/shell-chrome.svelte';
	import { ScrollDirectionTracker } from '$lib/scroll-direction.svelte';
	import { scrollMemoryKey, saveScrollPosition, getScrollPosition } from '$lib/scroll-memory';
	import { isQueryOnlyNavigation } from '$lib/nav-scroll';

	// ⭐ FIX PASS ITEM 7 (2026-09-10). Namespaces a document-scroller entry
	// apart from an `<main>`-scroller entry for the SAME url — see the
	// `beforeNavigate` doc comment below for why the two must never share a
	// key.
	const DOC_KEY_PREFIX = 'doc:';

	/**
	 * ⛔ P12 — FOCUS RESET TO BODY ON EVERY NAVIGATION. (2026-09-03,
	 * operator walk)
	 *
	 * > *"Enter on a card navigates and leaves activeElement === BODY.
	 * > Reaching content again is 10 tabs (skip link → logo → theme → 6
	 * > sidebar items → Collapse)."*
	 *
	 * SvelteKit's client router swaps the page component but does nothing
	 * about focus — the element that was activated (a card, a row) is
	 * destroyed with the old page, and the browser's only remaining option
	 * is `<body>`. `#main-content` already carries `tabindex="-1"` for the
	 * skip link; landing focus there after a REAL navigation puts a keyboard
	 * user one Tab from the new page's own content instead of ten.
	 *
	 * Three guards keep this from misfiring:
	 *  - `nav.type === 'enter'` is the very first load — never steal focus
	 *    from wherever the browser or a fragment/`autofocus` already put it.
	 *  - same-route navigations (a tab strip's `?tab=` swap, `?deploy=`
	 *    arrival, a filter pill) are excluded by comparing route IDs — those
	 *    are page-local state changes with their own, more specific focus
	 *    handling (e.g. rollout detail's own arrival-row focus), not a trip
	 *    to a new page.
	 *  - if something has already claimed focus by the time this runs (an
	 *    arrival feature that focused a specific row), it is not overridden.
	 *
	 * ⚠️ MEASURED RACE: checking `document.activeElement` synchronously
	 * inside `afterNavigate` is NOT safe on its own. The OLD page's focused
	 * element (the card that was just activated) is sometimes still
	 * `document.activeElement` at the instant this callback runs — it has
	 * not been torn down yet — so the naive guard reads "something already
	 * has focus" and skips, and only AFTER that does the old element's
	 * removal blank focus to `<body>` with nothing left to claim it. One
	 * `requestAnimationFrame` is enough to run after that teardown (and
	 * before it, if any other page-level effect wants to claim focus more
	 * specifically) — verified over repeated runs against the synchronous
	 * version, which landed on `<body>` roughly one time in three.
	 */
	let { children }: { children?: import('svelte').Snippet } = $props();
	let mainEl: HTMLElement | undefined = $state();
	// ⭐ KEYBOARD SCROLLING ON A FRESH LOAD. From `sm` up `<main>` is the scroller,
	// and a scroller only answers PageDown / End / arrows when focus is inside
	// it. On a fresh load focus is on `<body>` — the document — which no longer
	// scrolls, so those keys were dead until the first click. `afterNavigate`
	// already moves focus here on every navigation; this is the first paint.
	$effect(() => {
		if (!mainEl || document.activeElement !== document.body) return;
		if (getComputedStyle(mainEl).overflowY !== 'auto') return;
		mainEl.focus({ preventScroll: true });
	});

	// ⭐ THE SHELL SLOT A ROUTE'S SECONDARY NAV RENDERS INTO. See
	// `shell-chrome.svelte.ts`'s own doc comment for why this exists at all
	// (Chrome's rubber-band bounce visibly detaching the rollout tab strip
	// from the navbar) — this root layout is the ONE place that provides it.
	const shellChrome = provideShellChrome();

	// ⭐ THE MOBILE HEADER'S AUTO-HIDE DECISION. (2026-09-05) Below `sm` the
	// DOCUMENT is the scroller (see app.css's "THE DOCUMENT SCROLLS"), so a
	// plain `window`/document `scroll` listener is exactly the right signal
	// — at `sm`+ the document never scrolls (the shell is `h-dvh
	// overflow-hidden`), so `window.scrollY` stays 0 and this tracker never
	// reports hidden there; `.header-group`'s own media query is still what
	// makes that state inert, this is just cheap to leave running unguarded.
	//
	// Toasts dock at the bottom (the toast dock), clear of this bar, so the bar's auto-hide no longer has to wait for them.
	const headerScroll = new ScrollDirectionTracker(24);
	let headerGroupEl: HTMLElement | undefined = $state();

	$effect(() => {
		if (typeof window === 'undefined') return;
		function onScroll() {
			headerScroll.update(window.scrollY);
		}
		window.addEventListener('scroll', onScroll, { passive: true });
		return () => window.removeEventListener('scroll', onScroll);
	});

	// ⭐ PUBLISHES `--header-h`, THE SAME IDIOM `MobileTabBar.svelte` USES FOR
	// `--tabbar-h`. Below `sm` the header group is `position: fixed` (see
	// app.css), so nothing else reserves the room it used to take in normal
	// flow — `body`'s `padding-top` reads this var UNCONDITIONALLY on the
	// hidden/shown state (only gated by breakpoint) so hiding the header
	// never changes how much room the page below it has. Measures the whole
	// group (navbar + the rollout tab strip when one is published), so a
	// route with no tab strip gets a shorter reservation automatically.
	$effect(() => {
		if (typeof document === 'undefined' || !headerGroupEl) return;
		const el = headerGroupEl;
		function measure() {
			document.documentElement.style.setProperty('--header-h', `${el.getBoundingClientRect().height}px`);
		}
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		window.addEventListener('resize', measure);
		return () => {
			ro.disconnect();
			window.removeEventListener('resize', measure);
		};
	});

	// ⭐ WHICH COLUMN THE TAB STRIP RENDERS IN. (2026-09-05, regression fix —
	// from the human, with a screenshot: "the strip spans the FULL width
	// above the sidebar, so the sidebar starts below it with an empty dark
	// band at its top... at sm+ the strip must occupy only the main
	// column... while the sidebar keeps starting directly under the
	// navbar.") Below `sm` there is no sidebar, so the strip belongs in
	// `.header-group` with `Navbar` (see above) — one fixed auto-hiding
	// unit. At `sm`+ the strip must NOT be a child of anything that spans
	// the sidebar's column, or the sidebar's own row starts one strip-height
	// too low. `isDesktop` picks which of the two render sites below is
	// live; only one is ever mounted; `shellChrome.tabStrip` itself doesn't
	// change; only WHERE it's rendered does.
	let isDesktop = $state(
		typeof window !== 'undefined' ? window.matchMedia('(min-width: 640px)').matches : false
	);

	$effect(() => {
		if (typeof window === 'undefined') return;
		const mql = window.matchMedia('(min-width: 640px)');
		function update() {
			isDesktop = mql.matches;
		}
		update();
		mql.addEventListener('change', update);
		return () => mql.removeEventListener('change', update);
	});

	// ⭐ `<main>`'S SCROLL OFFSET ACROSS BACK/FORWARD. (2026-09-05, operator
	// walk — see `scroll-memory.ts`'s own doc comment for the full defect.)
	// `beforeNavigate` is the only moment the OUTGOING page's `<main>` and
	// the OUTGOING url are both still live — by the time `afterNavigate`
	// runs, `nav.from` is all that is left of the page we came from, and its
	// scroll offset is gone.
	//
	// ⭐ FIX PASS ITEM 7 (2026-09-10) — THE DOCUMENT CASE, ADDED. Below `sm`
	// the DOCUMENT scrolls (`overflowY !== 'auto'` on `<main>`) and the
	// comment above used to claim "the browser's native history restoration
	// already does the right thing" there — false on `/changes`: the
	// browser's own restore fires against whatever height the page has AT
	// THAT INSTANT, which on a `popstate` arrival is the short skeleton, not
	// the real list, so it clamps to a shallow offset and never revisits it
	// once the real rows grow the page taller a moment later. This is the
	// SAME defect the `<main>` fix above already closed, on the other side
	// of the one `sm` breakpoint — so it gets the same memory, keyed
	// separately (`DOC_KEY_PREFIX`) so an entry saved for one scroller never
	// misapplies to the other if the SAME url is later visited at the other
	// breakpoint in one tab.
	beforeNavigate((nav) => {
		if (!nav.from?.url) return;
		if (mainEl && getComputedStyle(mainEl).overflowY === 'auto') {
			saveScrollPosition(scrollMemoryKey(nav.from.url), mainEl.scrollTop);
		} else if (typeof window !== 'undefined') {
			saveScrollPosition(DOC_KEY_PREFIX + scrollMemoryKey(nav.from.url), window.scrollY);
		}
	});

	/**
	 * Retries `main.scrollTop = target` across frames for up to ~500ms. A
	 * `popstate` arrival can land here before the new page's own data has
	 * loaded — its skeleton is shorter than the real content, so the browser
	 * clamps `scrollTop` below `target` because there is nothing yet to
	 * scroll that far into. Re-asserting on the next frame gives the page's
	 * `$effect`/query resolution a chance to grow the content first; once
	 * `target` sticks (or the deadline passes) this gives up silently —
	 * never falls back to forcing 0, which would fight a slow-but-eventually
	 * successful restore.
	 */
	function restoreMainScroll(main: HTMLElement, target: number): void {
		const deadline = performance.now() + 500;
		function attempt() {
			main.scrollTop = target;
			if (main.scrollTop >= target - 1) return;
			if (performance.now() >= deadline) return;
			requestAnimationFrame(attempt);
		}
		attempt();
	}

	/**
	 * ⭐ FIX PASS ITEM 7. The document-scroller sibling of `restoreMainScroll`
	 * above — same retry-across-frames shape, `window.scrollTo` in place of
	 * `main.scrollTop`. `/changes` at 390 is exactly the case this closes:
	 * its own data query (and, once a page renders more rows than fit in
	 * one screenful, its own force-render-up-to-the-saved-row logic) grows
	 * the document taller AFTER this first runs, and the retry loop is what
	 * gives that growth a chance to land before giving up.
	 */
	function restoreDocumentScroll(target: number): void {
		const deadline = performance.now() + 500;
		function attempt() {
			window.scrollTo(0, target);
			if (window.scrollY >= target - 1) return;
			if (performance.now() >= deadline) return;
			requestAnimationFrame(attempt);
		}
		attempt();
	}

	afterNavigate((nav) => {
		// A real navigation always lands with the header shown, whichever way
		// the reader was scrolling on the page they left. Seeded from the
		// ACTUAL scroll offset (see `ScrollDirectionTracker.reset`'s own
		// comment) — usually 0, but Chrome restores a prior offset on a
		// plain reload, and a stale 0 baseline there mis-reads the next real
		// scroll's direction.
		// A query-only change of the page on screen (a filter or search written to
		// the URL) is not a new page: keep the scroll offset, header and focus
		// exactly where they are. See `isQueryOnlyNavigation`.
		if (isQueryOnlyNavigation(nav)) return;
		headerScroll.reset(typeof window !== 'undefined' ? window.scrollY : 0);
		// From `sm` up `<main>` is the scroller. A `popstate` arrival (Back or
		// Forward) restores whatever `beforeNavigate` saved for the URL it is
		// landing ON, if anything was ever saved for it; every other arrival —
		// and a `popstate` landing on a URL with no saved entry — goes to the
		// top of the new page, same as always.
		if (mainEl && getComputedStyle(mainEl).overflowY === 'auto') {
			const main = mainEl;
			const saved = nav.type === 'popstate' && nav.to?.url
				? getScrollPosition(scrollMemoryKey(nav.to.url))
				: undefined;
			if (saved !== undefined) {
				tick().then(() => restoreMainScroll(main, saved));
			} else {
				main.scrollTop = 0;
			}
		} else if (typeof window !== 'undefined') {
			// ⭐ FIX PASS ITEM 7 — the document-scroller restore, symmetric
			// with the `<main>` branch above.
			const saved = nav.type === 'popstate' && nav.to?.url
				? getScrollPosition(DOC_KEY_PREFIX + scrollMemoryKey(nav.to.url))
				: undefined;
			if (saved !== undefined) {
				tick().then(() => restoreDocumentScroll(saved));
			}
		}
		if (nav.type === 'enter') return;
		if (!nav.to) return;
		if (nav.from?.route?.id === nav.to.route?.id) return;
		requestAnimationFrame(() => {
			const active = document.activeElement;
			const claimed = active && active !== document.body && active.isConnected;
			if (claimed) return;
			/**
			 * ⭐ `preventScroll: true`. (2026-09-03, scroll model rewrite) The
			 * DOCUMENT is the scroller now (see `app.css`'s "THE DOCUMENT
			 * SCROLLS"), which means `Element.focus()` on a target outside the
			 * viewport is now free to do what a bare `.focus()` call does by
			 * default — scroll it into view. That is exactly wrong here: a
			 * real navigation already lands SvelteKit's own scroll reset at
			 * the top of the new page (or restores a Back offset — see the
			 * same note), and this focus move must not fight that a frame
			 * later.
			 */
			document.getElementById('main-content')?.focus({ preventScroll: true });
		});
	});

	/**
	 * ⛔ `retry` AND `refetchInterval` ARE DECISIONS. THEY USED TO BE DEFAULTS.
	 *
	 * TanStack retries three times by default and then keeps the interval poll
	 * running forever, which on this product meant a URL that cannot resolve
	 * fired **15 identical 500s in 35 seconds** while the page showed skeleton
	 * placeholders and never left `isLoading`. `/commits` did the same with
	 * **16 consecutive 401s**. Neither number can go down by trying again.
	 *
	 * The policy lives in `$lib/api/errors` next to `ApiError` so the rule and
	 * the thing it reasons about cannot drift apart. In one line: **a 404 or a
	 * 401 is never retried; a 5xx is retried twice and then polled slowly** so
	 * a controller restart still heals the page on its own.
	 */
	/**
	 * ⭐ PERF-2026-09-04 §C.6/C.7 — REFETCH ON CHANGE, NOT ON A TIMER. The
	 * backend now pushes one small SSE event per informer add/update/delete
	 * (`GET /api/events/stream`, `$lib/api/events`), coalesced every 250ms —
	 * it knows the instant anything changes, so a query no longer has to poll
	 * blind to find out. `staleTimeWhenHealthy`/`pollWhenHealthy`'s second
	 * argument make BOTH numbers below conditional on `$lib/api/events`'
	 * `isEventStreamHealthy()`, checked fresh on every read:
	 *
	 * - stream connected → `staleTime: 120_000`, `refetchInterval: 300_000` —
	 *   push does the real work; polling is only the safety net.
	 * - stream down (still connecting, dropped, tab hidden >60s) → the exact
	 *   prior numbers (`1000` / `5000`), so a stream outage is invisible to
	 *   the reader: the page just goes back to how it always worked.
	 *
	 * ⭐ PERF-2026-09-04 §C.7 EVENT-OBJECT FOLLOW-UP — the safety net widened
	 * again, 60s/30s → 300s/120s, now that `./events`' `applyChangeEvents`
	 * PATCHES caches straight from the event's own `object` (fleet lists,
	 * rollout detail, health-checks, schedules) instead of only invalidating
	 * them. A patched cache is already exactly what a refetch would produce,
	 * so the 60s poll it used to lean on was pure waste; the 300s number is a
	 * true safety net for the cases patching still falls back to invalidating
	 * (no `object` — oversized or an unknown kind) or for drift this module
	 * hasn't accounted for.
	 *
	 * This is the ONLY thing that changed here — `refetchOnWindowFocus`,
	 * `retry` and `retryDelay` are untouched, and per-page overrides that
	 * call `pollWhenHealthy`/set their own `staleTime` keep polling at
	 * exactly their prior fixed rate (they don't pass a `streamedMs`, so
	 * `pollWhenHealthy` falls through to its old one-argument behavior).
	 */
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: {
				staleTime: staleTimeWhenHealthy(1000, 120000),
				refetchInterval: pollWhenHealthy(5000, 300000),
				refetchOnWindowFocus: false,
				retry: queryRetry,
				retryDelay: queryRetryDelay
			}
		}
	});
	// Starts the one SSE change-stream client for this tab and wires it to
	// invalidate the query keys above — see $lib/api/events' own doc comment
	// for the reconnect/hidden-tab/backpressure story. No-ops under SSR.
	// GitHub answers from the last visit paint at once (localStorage), before any page asks; see $lib/api/github-persist.
	installGithubPersistence(queryClient);
	// The fleet from the last visit (IndexedDB) paints while /api/rollouts refetches; see $lib/api/fleet-persist.
	installFleetPersistence(queryClient);
	startEventStream(queryClient);
	// Resting on a rollout link prefetches that rollout's detail and permissions; see $lib/api/hover-prefetch.
	if (typeof window !== 'undefined') onDestroy(installHoverPrefetch(queryClient));
	// The approve action writes each place's own cached rollout as well as the fleet fixture (components/new/approvals.svelte.ts).
	installApprovalCache(queryClient);
	// Feeds the release-catalogue registry from every rollouts-list response
	// (ReleaseSlices ride in the same payload as the rollouts). See $lib/releases/feed.
	if (typeof window !== 'undefined') {
		const stopReleaseFeed = installReleaseCatalogueFeed(queryClient);
		onDestroy(stopReleaseFeed);
	}

	// ⭐ DEMO BUILD ONLY — the embed contract kuberik.com's showcases drive
	// (`window.kuberikDemo`, the `kuberik-demo-ready` postMessage). See
	// `$lib/demo/embed`. `import.meta.env.VITE_DEMO` is a build-time literal,
	// so a normal build drops this branch and never loads the module.
	if (import.meta.env.VITE_DEMO) {
		onMount(() => {
			import('$lib/demo/embed').then(({ installDemoEmbed, announceDemoReady }) => {
				installDemoEmbed();
				announceDemoReady();
			});
		});
	}
</script>

<QueryClientProvider client={queryClient}>
	<FleetAppNames />
	<!-- The command palette (in the shell) reads the live fleet source for its Needs-you list: failure ages and which failures have
	     recovered. The source is installed here, once, for every page; a page's own FleetGate reads this one (same queries, same cache). -->
	<FleetGate bare keyOrder>
		{#snippet children()}{/snippet}
	</FleetGate>
	<!-- ⭐ TWO SCROLL MODELS, ONE BREAKPOINT. (2026-09-04, from the human: "we
	     broke how desktop looks like when we recently changed scrolling
	     behaviour … navbar / sidebar bounces on chrome scrolling. it should be
	     fixed in place.") Below `sm` the DOCUMENT scrolls — the phone model
	     d7248c4 introduced, with the tab bar fixed and every native scroll
	     behaviour live. From `sm` up the shell is exactly the viewport again
	     (`h-dvh overflow-hidden`), the navbar and the full-height sidebar are
	     static chrome, and `<main>` is the ONE scroller with
	     `overscroll-behavior: contain` — so Chrome's rubber-band never moves
	     the chrome, and the sidebar spans the viewport instead of ending at
	     its last link. `sm` is the breakpoint because it is where the sidebar
	     appears and the tab bar leaves: one width, one model each side. -->
	<!-- ⭐ SHELL REDESIGN (design language, 2026-10-08): the sidebar is a full-height
	     column; the top bar (`Navbar`) and a route's tab strip live INSIDE the content
	     column beside it. Scroll model unchanged: below `sm` the document scrolls
	     and `.header-group` auto-hides; from `sm` up `<main>` is the one scroller. -->
	<div class="flex flex-col bg-ground sm:h-dvh sm:flex-row sm:overflow-hidden">
		<a
			href="#main-content"
			class="t-ui sr-only rounded-sm bg-overlay px-3 py-2 text-fg focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[200]"
		>
			Skip to main content
		</a>
		<Sidebar />
		<div class="flex min-w-0 flex-1 flex-col sm:min-h-0">
			<div
				bind:this={headerGroupEl}
				class="header-group"
				data-hidden={headerScroll.hidden}
			>
				<Navbar />
				{#if shellChrome.tabStrip && !isDesktop}
					<div class="shrink-0">
						{@render shellChrome.tabStrip()}
					</div>
				{/if}
			</div>
				{#if shellChrome.tabStrip && isDesktop}
					<div class="shrink-0">
						{@render shellChrome.tabStrip()}
					</div>
				{/if}
				<main
					id="main-content"
					tabindex="-1"
					bind:this={mainEl}
					class="min-w-0 flex-1 focus:outline-none sm:overflow-y-auto sm:[overscroll-behavior:contain] sm:[scrollbar-gutter:stable]"
				>
					<div class="relative min-w-0 sm:min-h-full">
						{@render children?.()}
					</div>
				</main>
		</div>
		<MobileTabBar />
		<MarksFlag />
		<LiveRegion />
		<ApprovalLayer />
		<FailureToasts />
	</div>
</QueryClientProvider>
