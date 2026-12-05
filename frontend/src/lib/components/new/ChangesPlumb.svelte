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
	import { RocketOutline, CheckOutline, ChevronDownOutline } from 'flowbite-svelte-icons';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import ChangeRow from './identity/ChangeRow.svelte';
	import { changeRef, repoName } from './identity/identity';
	import QueryBar from '$lib/components/filter/QueryBar.svelte';
	import { isFiltered, EMPTY_QUERY, type FilterQuery, queryString } from '$lib/components/filter/filter-model';
	import { parseChangeFilter, changeParams, keepChange, changeEntries, changeDefs, changeText } from './changes-filter';
	import { stateWord } from './state-words';
	import { STATE_WORD } from '$lib/view-models/app-state-word';
	import { ago, type HomeState } from './data';
	import { earlierLanded, earlierBound } from './changes-landed';
	import { plumbOf, serviceWord, servicesByUrgency, countsWords, type PlumbRow } from './changes-plumb';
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
	/* r2d: "At rest" is a fold, closed by default. ?rest=1 opens it (like ?open= for service folds: replaceState, no scroll, focus kept). */
	let restOpen = $state(page.url.searchParams.get('rest') === '1');
	function toggleRest() {
		restOpen = !restOpen;
		const u = new URL(page.url);
		if (restOpen) u.searchParams.set('rest', '1'); else u.searchParams.delete('rest');
		written = u.search;
		void goto(`${u.pathname}${u.search}${u.hash}`, { replaceState: true, noScroll: true, keepFocus: true });
	}
	$effect(() => { restOpen = page.url.searchParams.get('rest') === '1'; });
	const all = $derived(plumbOf(hs));
	const rows = $derived(changeEntries(all));
	const P = $derived(plumbOf(hs, keepChange(f)));
	const filtered = $derived(isFiltered(f));
	/* r2 D2: at-rest rows (model: P.rest) leave their stops (P.liveStops) and close the card under an "At rest" divider */
	/* N6: "N today" when every landed row is from the last 24 hours (Home's window); older at-rest repos follow, their age says when */
	const landedRollup = $derived(`${P.landedToday} today`);
	/* r2b: Landed = today's rows, then an "Earlier" divider and the viewer's older landed changes, as many as fit In flight's height (row counts, 56px rows),
	   at most 12. Stacked (under 1080px of body) there is no neighbour to match: at most 3. */
	let bodyW = $state(0);
	const side = $derived(bodyW >= 1080);
	const today = $derived(P.landed.slice(0, P.landedToday));
	const earlierAll = $derived(earlierLanded(hs, keepChange(f)));
	const earlier = $derived(earlierAll.slice(0, earlierBound({ todayRows: today.length, stopRows: P.liveStops.map((s) => s.rows.length), restRows: P.rest.length, restOpen, available: earlierAll.length, fixed: side ? undefined : 3 })));

	/* changes-r6 (Luka 2026-12-03 "missing stuff"): the per-service list is back as a fold under its row (closed by default, the row stays two
	   lines); "N services" is the toggle. ?open=<key or "repo #ref"> opens one on load (main's deep link). */
	let opened = $state<Record<string, boolean>>({});
	$effect.pre(() => {
		const o = page.url.searchParams.get('open');
		if (!o) return;
		for (const r of [...P.stops.flatMap((s) => s.rows), ...P.rest]) if ((r.key === o || `${r.repo} ${r.ref}` === o) && opened[r.key] === undefined) opened[r.key] = true;
	});
	/* an idle service (nothing moving at its stop, not done) only falls back to 'checking': it reads "In <tier>", never "Checking" (spreadOf agrees) */
	const svcWord = (x: Svc) => (x.idle && x.state === 'checking' ? `In ${x.tier}` : serviceWord(x));
	/* N7 neutral ink: a service's word is fg when it needs a person, muted otherwise; hue lives on the mark only */
	const svcInk = (x: Svc) => (x.idle && x.state === 'checking') || x.done || x.state === 'landed' || (x.state === 'failed' && x.recovered) ? 'text-fg-muted' : ['failed', 'approval', 'approval-yours', 'held'].includes(x.state) ? 'text-fg' : 'text-fg-muted';
	const svcMark = (x: Svc) => (x.done || x.state === 'landed' || (x.idle && x.state === 'checking') ? { state: 'newest' as const } : markOf(x.state, x.tier, !!x.recovered));
	const sage = (t: number | null) => (t ? ago(new Date(t).toISOString()) : '');

	/* N7 neutral ink: words never take a state hue (the mark beside them does). A word that needs a person is fg, a moving one muted, a resting one subtle. */
	const word = (r: PlumbRow): [string, string] => {
		if (r.col === 'merged' && r.state !== 'failed') return ['Not deployed yet', 'text-fg-muted'];
		if (r.state === 'failed' && r.recovered) return [stateWord('failed', { recovered: true }) ?? 'Failed', 'text-fg-muted'];
		/* N5: the place is still moving (/rollouts says so): that word, never "Deployed" */
		if (r.place) return [STATE_WORD[r.place], r.place === 'paused' ? 'text-fg' : 'text-fg-muted'];
		const w = stateWord(r.state === 'approval-yours' ? 'approval' : r.state, { yours: r.state === 'approval-yours' });
		if (!w && r.state === 'healthy') return ['Deployed', 'text-fg-subtle'];
		return [w ?? 'In ' + r.col, ['failed', 'approval', 'approval-yours', 'held'].includes(r.state) ? 'text-fg' : 'text-fg-muted'];
	};
	/* the mark of a row: a place-truth word carries its own mark (paused = the held mark) */
	const rowMark = (r: PlumbRow) => (r.place === 'paused' ? { state: 'held' as const } : r.place ? { state: r.place } : markOf(r.state, r.col, !!r.recovered));
	/* ship-feeds: healthy is the done dot, never the checking clock it used to fall through to */
	const markOf = (state: string, col?: string, recovered = false): { state: 'failed' | 'held' | 'deploying' | 'checking' | 'approval' | 'none' | 'newest'; tone?: 'held' | 'neutral'; recovered?: boolean } =>
		col === 'merged' && state !== 'failed' ? { state: 'none' } : state === 'healthy' ? { state: 'newest' } : state === 'failed' ? { state: 'failed', recovered } : state === 'approval-yours' ? { state: 'approval', tone: 'held' } : state === 'approval' ? { state: 'approval', tone: 'neutral' } : { state: (['failed', 'held', 'deploying', 'checking'].includes(state) ? state : 'checking') as 'failed' };
</script>

{#snippet prow(it: PlumbRow, rest: boolean)}
	{@const w = word(it)}
	{@const sv = it.services}
	{#snippet svcMore()}{#if sv}<button type="button" class="plb-svcs-n" data-services-count aria-label="{sv.length} services" aria-expanded={!!opened[it.key]} aria-controls="svcs-{it.key}" onclick={() => (opened[it.key] = !opened[it.key])}>+{sv.length - 1}<ChevronDownOutline class="plb-chev h-3.5 w-3.5" aria-hidden="true" /></button>{/if}{/snippet}
	<!-- identity r1: "No release source" is the row's state word (bead.ts), not a meta item; the services are "worst +N" in the meta line -->
	<ChangeRow app={it.app ?? repoName(it.repo)} appMore={sv ? svcMore : undefined} title={it.title} href={it.href} ref={changeRef({ prNumber: it.prNumber, prHref: it.refHref, commitHref: it.refHref, ref: it.ref, repo: it.repo })} author={null}
		word={it.noReleases ?? (rest && w[0] === 'Deployed' ? `Deployed to ${it.col}` : w[0])} wordClass={rest ? 'text-fg-subtle' : w[1]} age={it.age} ageTitle="at this stop" class="plb-row" attrs={{ 'data-state': it.state, 'data-key': it.key }}>
		{#snippet mark()}<StatusMark {...rowMark(it)} />{/snippet}
	</ChangeRow>
	{#if sv && opened[it.key]}
		<li class="plb-svcs-li">
		<ul class="plb-svcs" class:rest id="svcs-{it.key}" data-services={it.key}>
			{#each servicesByUrgency(sv) as x (x.app)}
				<!-- identity r1: a service sub-row sits on the parent change-rows grid: glyph + name under the title, its mark, word and age in the row's own columns -->
				<li class="plb-svc" data-service={x.app}>
					<span class="plb-svc-id"><AppGlyph name={x.app} size={20} /><span class="plb-svc-name t-ui-sm">{#if x.href}<a href={x.href} class="tap-link text-fg">{x.app}</a>{:else}<span class="text-fg">{x.app}</span>{/if}</span></span>
					<span class="plb-mark"><StatusMark {...svcMark(x)} /></span>
					<span class="plb-svc-word {svcInk(x)}">{svcWord(x)}</span>
					<span class="plb-svc-age">{sage(x.since) ?? ''}</span>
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
	<div class="plb-wrap" bind:clientWidth={bodyW}><div class="plb" data-layout="aside-fluid" data-layout-reason="Landed is a different list from In flight: what finished, beside what moves">
		<div class="plb-main" id="in-flight" data-group="In flight">
			<Card icon={RocketOutline} title="In flight" padded={false}>
				{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle">{filtered ? `${P.total} of ${all.total} · ` : ''}{countsWords(P.counts) || '0 in flight'}</span>{/snippet}
				{#if filtered && !P.total}
					<div class="flex items-center justify-between gap-3 border-b border-line px-4 py-3" data-filter-empty>
						<p class="t-ui text-fg-muted">No change in flight matches this filter.</p>
						<button type="button" class="btn btn-secondary" onclick={() => setFilter(EMPTY_QUERY)} data-filter-clear>Clear filters</button>
					</div>
				{/if}
				<div class="plb-cq">
					<!-- identity (exp/identity): ONE grid for the whole line. The stops and their row lists are `display: contents`, so every
					     ChangeRow is a subgrid of this `change-rows` list and the mark, the word and the age sit at one x across all stops.
					     The stop head names the env, so the rows carry no tag (each fact once). -->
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
								<ul class="plb-rows">{#each s.rows as it (it.key)}{@render prow(it, false)}{/each}</ul>
							</li>
						{/each}
						{#if P.rest.length}
							<!-- identity r3: the changes resting at the stop they reached (healthy there, short of their last env) are Your changes
							     too, but not in flight (Home's rule): one fold, on the same grid -->
							<li class="plb-stop plb-rest" data-stop="rest">
								<div class="plb-head">
									<button type="button" class="plb-rest-t" aria-expanded={restOpen} aria-controls="plb-rest-rows" onclick={() => (restOpen = !restOpen)} data-rest-toggle>
										<span class="t-ui-sm tabular-nums text-fg-muted">{P.rest.length} at rest</span><ChevronDownOutline class="plb-chev h-3.5 w-3.5 text-fg-subtle" aria-hidden="true" />
									</button>
								</div>
								{#if restOpen}
									<ul class="plb-rows" id="plb-rest-rows">
										{#each P.rest as it (it.key)}
											<ChangeRow app={it.app ?? repoName(it.repo)} title={it.title} href={it.href} ref={changeRef({ prNumber: it.prNumber, prHref: it.refHref, commitHref: it.refHref, ref: it.ref, repo: it.repo })} author={null}
												word={it.noReleases ?? `In ${it.col}`} wordClass="text-fg-muted" age={it.age} ageTitle="at this stop" class="plb-row" attrs={{ 'data-state': it.state, 'data-key': it.key }}>
												{#snippet mark()}<StatusMark {...markOf(it.state, it.col, !!it.recovered)} />{/snippet}
											</ChangeRow>
										{/each}
									</ul>
								{/if}
							</li>
						{/if}
					</ol>
					{#if P.rest.length}
						<button type="button" class="plb-restdiv plb-restfold" data-at-rest-divider aria-expanded={restOpen} aria-controls="plb-rest" onclick={toggleRest}>
							<span class="t-label text-fg-subtle">At rest</span><span class="t-meta tabular-nums text-fg-subtle">{P.rest.length}</span>
							<span class="plb-restact t-meta text-fg-muted">{restOpen ? 'Show less' : ''}<ChevronDownOutline class="plb-chev h-3.5 w-3.5" aria-hidden="true" /></span>
						</button>
						{#if restOpen}
							<ul class="plb-rest change-rows" id="plb-rest" data-at-rest>
								{#each P.rest as it (it.key)}{@render prow(it, true)}{/each}
							</ul>
						{/if}
					{/if}
				</div>
			</Card>
		</div>
		<section class="plb-side" id="landed" data-group="Landed">
			<Card icon={CheckOutline} title="Landed" padded={false} class="plb-landed-card">
				{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle">{landedRollup}</span>{/snippet}
				{#if today.length || earlier.length}
					<ul class="plb-landed change-rows">
						{#each today as l (l.key)}{@render lrow(l)}{/each}
					</ul>
					{#if earlier.length}
						<div class="plb-restdiv plb-earlier" data-earlier-divider class:first={!today.length}><span class="t-label text-fg-subtle">Earlier</span><span class="t-meta tabular-nums text-fg-subtle">{earlier.length}</span></div>
						<ul class="plb-landed plb-earlier-list" data-earlier>
							{#each earlier as l (l.key)}{@render lrow(l)}{/each}
						</ul>
					{/if}
				{:else}
					<p class="t-meta px-4 py-4 text-fg-subtle">Nothing has landed{filtered ? ' in this selection' : ''} yet.</p>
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
	/* r2 D-2: the pair ends level (Landed's card stretches to In flight's height: no empty column beside it) */
	@container plbwrap (min-width: 1080px) { .plb { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); align-items: stretch; } .plb-side { display: flex; flex-direction: column; } .plb-side > :global(.plb-landed-card) { flex: 1 1 auto; } }
	.plb-cq { container-type: inline-size; min-width: 0; }
	.plb-route { list-style: none; margin: 0; padding: 4px 0 8px; position: relative; }
	.plb-route::before { content: ''; position: absolute; left: 23.5px; top: 26px; bottom: 30px; width: 1px; background: var(--k-line); }
	/* identity (exp/identity): the stops and their lists are transparent to the route's ONE grid (change-rows, with a 36px first track
	   for the line and its nodes: 36 + the 8 gap = the old 44 inset); a stop head and an opened fold span the whole row */
	.plb-route.change-rows { grid-template-columns: 36px 20px minmax(0, 1fr) max-content 16px max-content max-content 8px; }
	.plb-stop, .plb-rows { display: contents; }
	.plb-head { grid-column: 1 / -1; position: relative; display: flex; align-items: baseline; gap: 8px; min-height: 40px; padding: 12px 16px 4px 44px; }
	.plb-node { position: absolute; left: 20px; top: 18px; width: 8px; height: 8px; border-radius: 50%; background: var(--k-fg-muted); box-shadow: 0 0 0 4px var(--k-surface); }
	.plb-stop.empty .plb-head { min-height: 24px; padding-top: 4px; padding-bottom: 0; }
	.plb-stop.empty .plb-node { top: 10px; background: var(--k-surface); box-shadow: inset 0 0 0 1.5px var(--k-fg-disabled), 0 0 0 4px var(--k-surface); }
	.plb-stop + .plb-stop .plb-head { margin-top: 4px; }
	.plb-svcs-li { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; list-style: none; }
	.plb-svcs { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; list-style: none; margin: 0 0 8px; padding: 0; }
	.plb-svc { position: relative; grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center; min-height: 36px; }
	.plb-svc-id { grid-column: 3; display: flex; align-items: center; gap: 8px; min-width: 0; padding-left: 4px; }
	.plb-svc .plb-mark { grid-column: 5; display: inline-flex; }
	.plb-svc-word { grid-column: 6; font-size: 12px; font-weight: 500; white-space: nowrap; }
	.plb-svc-age { grid-column: 7; justify-self: end; padding-left: 4px; font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; font-variant-numeric: tabular-nums; }
	.plb-route :global(.plb-row) { border-top: 0; }
	.plb-mark { display: inline-flex; }
	.plb-svcs-n { white-space: nowrap; display: inline-flex; align-items: center; gap: 2px; position: relative; z-index: 2; color: var(--k-fg-muted); }
	.plb-svcs-n:hover { color: var(--k-fg); }
	.plb-svcs-n { margin-inline: 2px; }
	.plb-svcs-n:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; border-radius: 4px; }
	.plb-svcs-n :global(.plb-chev) { transition: transform 120ms ease; }
	.plb-svcs-n[aria-expanded='true'] :global(.plb-chev) { transform: rotate(180deg); }
	/* the fold: one line per service, its mark under the title's x (44 + 16 + 12 + 20 + 12), the word on the row's right edge (one x with the rows above) */
	/* r2 D2: the At rest divider (t-label) and its list: same rows, fg-muted ink, no route line (they left their stop) */
	.plb-restdiv { display: flex; align-items: baseline; gap: 8px; margin-top: 8px; padding: 12px 16px 4px; border-top: 1px solid var(--k-line); }
	.plb-restfold { width: 100%; padding-bottom: 12px; text-align: left; background: none; border-left: 0; border-right: 0; border-bottom: 0; cursor: pointer; position: relative; align-items: center; }
	.plb-restfold:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; border-radius: 4px; }
	.plb-restact { margin-left: auto; display: inline-flex; align-items: center; gap: 2px; }
	.plb-restfold :global(.plb-chev) { transition: transform 120ms ease; }
	.plb-restfold[aria-expanded='true'] :global(.plb-chev) { transform: rotate(180deg); }
	.plb-rest { --plb-pl: 16px; padding-bottom: 4px; }
	.plb-svc-name { min-width: 0; overflow-wrap: anywhere; }
	/* the spread is a button (hover is not required: it is a visible control at rest on every width) */
	.plb-landed { padding: 4px 0; }
	.plb-restdiv.plb-earlier { padding-left: 16px; padding-right: 16px; }
	.plb-earlier.first { margin-top: 0; border-top: 0; }
	.plb-earlier-list { padding-top: 0; }
	@container (max-width: 560px) {
		.plb-route::before { left: 19.5px; }
		.plb-node { left: 16px; }
		.plb-head { padding-left: 36px; padding-right: 12px; }
		/* phone: the word goes (the mark carries the state; the change page says it in full), the title gets the room */
		.plb-route.change-rows { grid-template-columns: 28px 20px minmax(0, 1fr) 0 16px 0 max-content 8px; }
		.plb-route :global(.crow-word) { display: none; }
		.plb-restdiv { padding-left: 12px; padding-right: 12px; }
		.plb-svcs-n { min-height: 44px; margin: -14px 0; }
		.plb-svc { min-height: 44px; }
		.plb-svc-word { display: none; }
	}
</style>
