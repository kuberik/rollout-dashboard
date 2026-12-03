<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGES ?opt=why (exp/changes-list-why, 2026-12-03). ROLE: the /changes page built from its "why visit" note
	 * (.work/review/film-restyle/CHANGES-WHY.md). The question only this page answers: "where is each change on its way to prod, and if it
	 * is not moving, why?" Home shows five of yours; /rollouts is per place; /activity per deploy.
	 *   Your changes (main)  the focal strip (the film's env tags over 20/600 counts, five fixed columns) over the plumb line; each change one row:
	 *                        mark · glyph · title · repo #ref ...... Word · cause   age. A change resting at its stop has no word (the dot says it).
	 *   Landed (side)        today's landings, one row each; the rollup adds the team's count (main's Team cards said "N landed").
	 *   Team (side)          a digest the same size at 10 or 1,000 team changes (§5c): the same strip at 16/600, the stopped ones (the one that
	 *                        needs YOU first) capped at TEAM_STOPPED_CAP with their cause, and the whole list behind one fold.
	 * r2 (AD round 1): one stop drawing on the page (the tag), Landed + Team as the fluid side column (context beside your own process).
	 * Shapes are the product's: Card, StatusMark via FilmMark, AppGlyph, env Chip, the plumb node and hairline. Nothing new (§5b).
	 * Model: changes-why.ts (unit-tested). The default page (ChangesPlumb) is untouched until Luka OKs this.
 */
	import { CodeBranchOutline, CheckOutline, UsersGroupOutline, ChevronDownOutline } from 'flowbite-svelte-icons';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import QueryBar from '$lib/components/filter/QueryBar.svelte';
	import { isFiltered, EMPTY_QUERY, type FilterQuery, queryString } from '$lib/components/filter/filter-model';
	import { parseChangeFilter, changeParams, keepChange, changeEntries, changeDefs, changeText } from './changes-filter';
	import { ago, type HomeState } from './data';
	import { envTheme } from './rollout-view';
	import { plumbOf, serviceWord, servicesByUrgency } from './changes-plumb';
	import { changesWhy, stopName, whyRollup, TEAM_STOPPED_CAP, TEAM_LANDED_CAP, type WhyRow, type WhyStop } from './changes-why';
	import type { Svc } from './change/service-spread';

	let { state: hs }: { state: HomeState } = $props();
	/* the filter lives in the URL (?q=&repo=), exactly as on the default page (ChangesPlumb) */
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
	const entries = $derived(changeEntries(all));
	const W = $derived(changesWhy(hs, keepChange(f)));
	const filtered = $derived(isFiltered(f));

	/* the per-service fold (?open=<key or "repo #ref"> opens one on load), as on the default page */
	let opened = $state<Record<string, boolean>>({});
	$effect.pre(() => {
		const o = page.url.searchParams.get('open');
		if (!o) return;
		for (const s of W.mine.stops) for (const r of s.rows) if ((r.key === o || `${r.repo} ${r.ref}` === o) && opened[r.key] === undefined) opened[r.key] = true;
	});
	const svcWord = (x: Svc) => (x.idle && x.state === 'checking' ? `In ${x.tier}` : serviceWord(x));
	const svcMark = (x: Svc) => (x.done || x.state === 'landed' || (x.idle && x.state === 'checking') ? ('done' as const) : x.state);
	const sage = (t: number | null) => (t ? ago(new Date(t).toISOString()) : '');


</script>

{#snippet line(r: WhyRow, folds: boolean)}
	<li class="cw-row tap-zone" data-state={r.state} data-key={r.key} data-why-row>
		<span class="cw-mark"><FilmMark mark={r.mark} recovered={r.recovered} label={r.word || 'Deployed'} /></span>
		<span class="cw-glyph"><AppGlyph name={r.repo} size={20} /></span>
		<span class="cw-what">
			<a href={r.href} class="tap-link cw-title">{r.title}</a>
			<span class="cw-meta"><span class="cw-repo">{r.repo}</span> <span class="t-code-sm">{r.ref}</span>{#if r.person}<span class="cw-person">{' · '}{r.person}</span>{/if}{#if r.worst}<span data-worst>{' · '}{r.worst}</span>{/if}{#if r.noReleases}<span data-no-releases>{' · '}{r.noReleases.toLowerCase()}</span>{/if}<span class="cw-age-m" aria-hidden="true">{' · '}{r.age}</span>{#if folds && r.services}{' · '}<button type="button" class="cw-svcs-n" data-services-count aria-expanded={!!opened[r.key]} aria-controls="svcs-{r.key}" onclick={() => (opened[r.key] = !opened[r.key])}>{r.services.length} services<ChevronDownOutline class="cw-chev h-3.5 w-3.5" aria-hidden="true" /></button>{/if}</span>
		</span>
		<span class="cw-state" data-why-word={r.word} data-why-cause={r.cause ?? ''}>{#if r.word}<span class="cw-word">{r.word}</span>{/if}{#if r.cause}<span class="cw-cause">{r.cause}</span>{/if}</span>
		<span class="cw-age" title="at this stop">{r.age}</span>
	</li>
	{#if folds && r.services && opened[r.key]}
		<li class="cw-svcs-li"><ul class="cw-svcs" id="svcs-{r.key}" data-services={r.key}>
			{#each servicesByUrgency(r.services) as x (x.app)}
				<li class="cw-svc" data-service={x.app}>
					<FilmMark mark={svcMark(x)} recovered={!!x.recovered} />
					<AppGlyph name={x.app} size={20} />
					<span class="cw-svc-name">{#if x.href}<a href={x.href} class="text-fg hover:underline">{x.app}</a>{:else}{x.app}{/if}</span>
					<span class="cw-svc-word">{svcWord(x)}</span>
					<span class="cw-svc-age">{sage(x.since)}</span>
				</li>
			{/each}
		</ul></li>
	{/if}
{/snippet}

<!-- the ONE drawing of the stops on this page (R1 M1): the film's env tag over its count, five fixed columns whatever the volume (§5c) -->
{#snippet strip(stops: { col: string; n: number }[], focal: boolean)}
	<ol class="cw-strip" class:focal data-strip>
		{#each stops as s (s.col)}
			<li class="cw-strip-stop" data-strip-stop={s.col}>
				{@render tag(s.col)}
				<span class="cw-strip-n" class:zero={!s.n}>{s.n}</span>
			</li>
		{/each}
	</ol>
{/snippet}
{#snippet tag(col: string)}
	{#if col === 'merged'}<Chip role="env" label="released" wide />{:else}<Chip role="env" theme={envTheme(col)} label={col} wide />{/if}
{/snippet}

{#snippet landed(l: { key: string; repo: string; ref: string; title: string; href: string; age: string }, person: string | null)}
	<li class="cw-row cw-l tap-zone" data-landed={l.key}>
		<span class="cw-mark"><FilmMark mark="done" label="Landed" /></span>
		<span class="cw-glyph"><AppGlyph name={l.repo} size={20} /></span>
		<span class="cw-what"><a href={l.href} class="tap-link cw-title">{l.title}</a><span class="cw-meta"><span class="cw-repo">{l.repo}</span> <span class="t-code-sm">{l.ref}</span>{#if person}<span class="cw-person">{' · '}{person}</span>{/if}<span class="cw-age-m" aria-hidden="true">{' · '}{l.age}</span></span></span>
		<span class="cw-state"></span>
		<span class="cw-age">{l.age}</span>
	</li>
{/snippet}

{#snippet route(stops: WhyStop[], folds: boolean)}
	<ol class="cw-route">
		{#each stops.filter((s) => s.rows.length) as s (s.col)}
			<li class="cw-stop" data-stop={s.col}>
				<div class="cw-head"><span class="cw-node" aria-hidden="true"></span>{@render tag(s.col)}<span class="cw-head-n">{s.rows.length}</span></div>
				<ul class="cw-rows">{#each s.rows as r (r.key)}{@render line(r, folds)}{/each}</ul>
			</li>
		{/each}
	</ol>
{/snippet}

<div class="cw-all" data-plumb data-why>
	{#if all.chips.length > 1}
		<div class="cw-filter" data-repo-filter>
			<QueryBar rows={entries} defs={changeDefs} text={changeText} query={f} onchange={setFilter} placeholder="Search or filter changes" placeholderShort="Search or filter" label="Search and filter changes" hints={{ repo: 'a repository' }} />
		</div>
	{/if}
	<div class="cw-wrap"><div class="cw" data-layout="aside-fluid" data-layout-reason="Landed is a different list from In flight: what finished, beside what moves">
		<div class="cw-main">
			<div id="in-flight" data-group="In flight"><Card icon={CodeBranchOutline} title="Your changes" padded={false}>
				{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle" data-why-rollup>{whyRollup(W.mine.counts)}</span>{/snippet}
				<div class="cw-cq">
					{#if filtered && !W.mine.counts.flying}
						<div class="flex items-center justify-between gap-3 border-t border-line px-4 py-3" data-filter-empty>
							<p class="t-ui text-fg-muted">No change of yours matches this filter.</p>
							<button type="button" class="btn btn-secondary" onclick={() => setFilter(EMPTY_QUERY)} data-filter-clear>Clear filters</button>
						</div>
					{:else if !W.mine.counts.flying}
						<p class="cw-calm" data-mine-calm><FilmMark mark="notreached" /><span>Nothing of yours in flight</span></p>
					{/if}
					{@render route(W.mine.stops, true)}
				</div>
			</Card></div>
		</div>
		<div class="cw-side">
			{#if W.team.counts.flying}
				<section id="team" data-section="team" data-group="Team">
					<Card icon={UsersGroupOutline} title="Team" padded={false}>
						{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle" data-team-rollup>{whyRollup(W.team.counts)}</span>{/snippet}
						<div class="cw-cq">
							{@render strip(W.team.perStop, false)}
							{#if W.team.stopped.length}
								<ul class="cw-rows cw-flat" data-team-stopped>
									{#each W.team.stopped.slice(0, TEAM_STOPPED_CAP) as r (r.key)}{@render line(r, false)}{/each}
								</ul>
							{:else}
								<p class="cw-calm" data-team-calm><FilmMark mark="done" /><span>Nothing of the team's is stopped</span></p>
							{/if}
							<details class="cw-fold" data-team-all>
								<summary class="cw-fold-sum"><ChevronDownOutline class="cw-chev h-3.5 w-3.5" aria-hidden="true" />All {W.team.counts.flying}{#if W.team.stopped.length > TEAM_STOPPED_CAP}<span class="text-fg-subtle">{' · '}{W.team.stopped.length - TEAM_STOPPED_CAP} more stopped</span>{/if}</summary>
								{@render route(W.team.stops, false)}
							</details>
						</div>
					</Card>
				</section>
			{/if}
			<section id="landed" data-group="Landed">
				<Card icon={CheckOutline} title="Landed" padded={false}>
					{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle" data-landed-rollup>{W.landedToday} yours{#if W.teamLanded.length}{' · '}{W.teamLanded.length} team{/if} today</span>{/snippet}
					<div class="cw-cq">
						{#if W.landed.length}
							<ul class="cw-rows cw-flat" data-landed-mine>
								{#each W.landed as l (l.key)}{@render landed(l, null)}{/each}
							</ul>
						{:else}
							<p class="cw-calm"><FilmMark mark="notreached" /><span>Nothing of yours landed{filtered ? ' in this selection' : ''} yet</span></p>
						{/if}
						{#if W.teamLanded.length}
							<div class="cw-sub" data-landed-team><span class="cw-sub-t">Team</span><span class="cw-sub-n">{W.teamLanded.length > TEAM_LANDED_CAP ? `newest ${TEAM_LANDED_CAP} of ${W.teamLanded.length}` : W.teamLanded.length}</span></div>
							<ul class="cw-rows cw-flat">
								{#each W.teamLanded.slice(0, TEAM_LANDED_CAP) as l (l.key)}{@render landed(l, l.person)}{/each}
							</ul>
						{/if}
					</div>
				</Card>
			</section>
		</div>
	</div></div>
</div>

<style>
	.cw-all { display: flex; flex-direction: column; gap: 16px; min-width: 0; container: cwall / inline-size; }
	.cw-filter { min-width: 0; }
	@container cwall (min-width: 1080px) { .cw-filter { width: calc((100% - 16px) * 3 / 5); } .cw-filter > :global(.qb) { max-width: none !important; } }
	.cw-wrap { container: cwwrap / inline-size; min-width: 0; }
	.cw { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
	.cw-main, .cw-side { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	@container cwwrap (min-width: 1080px) { .cw { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); } }
	section { scroll-margin-top: 16px; }
	.cw-cq { container-type: inline-size; min-width: 0; }

	/* the strip: five fixed columns, the env tag over its count. Your changes' is the page's focal object (20/600 counts, the film's title-version
	   size); the team's is the same drawing one step quieter (16/600) */
	/* r3: five columns sized to their tags (never clipped), 24 apart, start-aligned at every width: a compact object, not a KPI band */
	.cw-strip { list-style: none; margin: 0; display: grid; grid-template-columns: repeat(5, auto); justify-content: start; column-gap: 24px; padding: 16px; }
	.cw-strip-stop { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; min-width: 0; }
	.cw-strip-n { font-size: 16px; line-height: 20px; font-weight: 600; color: var(--k-fg); font-variant-numeric: tabular-nums; }
	.cw-strip.focal .cw-strip-n { font-size: 20px; line-height: 24px; }
	.cw-strip-n.zero { font-weight: 500; color: var(--k-fg-subtle); }

	/* the plumb line under the strip: one hairline down the stops that hold something, the stop named by its tag */
	.cw-route { list-style: none; margin: 0; padding: 0 0 8px; position: relative; }
	.cw-head-n { margin-left: 8px; font-size: 14px; font-weight: 600; color: var(--k-fg); font-variant-numeric: tabular-nums; }
	.cw-route:empty { display: none; }
	.cw-route::before { content: ''; position: absolute; left: 23.5px; top: 24px; bottom: 24px; width: 1px; background: var(--k-line); }
	.cw-head { position: relative; display: flex; align-items: center; min-height: 40px; padding: 12px 16px 4px 44px; }
	.cw-node { position: absolute; left: 20px; top: 22px; width: 8px; height: 8px; border-radius: 50%; background: var(--k-fg-muted); box-shadow: 0 0 0 4px var(--k-surface); }

	/* a row: TWO tracks under a ~900px card (title over repo #ref | word over cause, age at the end), ONE line from there (FILM-BAR §2).
	   Every row in a card has the same shape at a given width, never a mix */
	.cw-rows { list-style: none; margin: 0; padding: 0; }
	.cw-row { position: relative; display: grid; grid-template-columns: 16px 20px minmax(0, 1fr) auto 40px; column-gap: 12px; align-items: center; min-height: 56px; padding: 8px 16px 8px 44px; }
	.cw-flat .cw-row { padding-left: 16px; border-top: 1px solid var(--k-line-subtle); }
	.cw-flat .cw-row:first-child { border-top: 0; }
	.cw-route + .cw-flat, .cw-strip + .cw-flat { border-top: 1px solid var(--k-line-subtle); }
	.cw-row:hover { background: var(--k-hover); }
	.cw-mark, .cw-glyph { display: inline-flex; }
	.cw-what { display: flex; flex-direction: column; row-gap: 2px; min-width: 0; }
	.cw-title { font-size: 14px; font-weight: 500; line-height: 20px; color: var(--k-fg); min-width: 0; overflow-wrap: anywhere; }
	.cw-meta { font-size: 13px; line-height: 18px; color: var(--k-fg-subtle); overflow-wrap: anywhere; }
	.cw-repo { color: var(--k-fg-muted); }
	.cw-state { display: flex; flex-direction: column; align-items: flex-end; row-gap: 2px; min-width: 0; text-align: right; }
	.cw-word { font-size: 12px; font-weight: 500; line-height: 20px; color: var(--k-fg-muted); white-space: nowrap; }
	.cw-cause { font-size: 12px; line-height: 18px; color: var(--k-fg-subtle); max-width: 220px; }
	.cw-age { justify-self: end; font-size: 12px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; white-space: nowrap; }
	@container (min-width: 900px) {
		.cw-row { min-height: 48px; padding-top: 6px; padding-bottom: 6px; }
		.cw-what { flex-direction: row; flex-wrap: wrap; align-items: baseline; column-gap: 12px; }
		.cw-state { flex-direction: row; align-items: baseline; column-gap: 8px; }
		.cw-cause { max-width: none; white-space: nowrap; }
		.cw-cause::before { content: '·'; margin-right: 8px; }
	}
	.cw-svcs-n { position: relative; z-index: 2; display: inline-flex; align-items: center; gap: 2px; white-space: nowrap; color: var(--k-fg-muted); }
	.cw-svcs-n:hover { color: var(--k-fg); }
	.cw-svcs-n:focus-visible { outline: 2px solid var(--k-active); outline-offset: 1px; border-radius: 4px; }
	.cw-svcs-n :global(.cw-chev), .cw-fold-sum :global(.cw-chev) { transition: transform 120ms ease; }
	.cw-svcs-n[aria-expanded='true'] :global(.cw-chev), .cw-fold[open] > .cw-fold-sum :global(.cw-chev) { transform: rotate(180deg); }
	.cw-svcs-li { list-style: none; }
	.cw-svcs { list-style: none; margin: 0 0 8px; padding: 0; }
	.cw-svc { display: grid; grid-template-columns: 16px 20px minmax(0, 1fr) auto 40px; column-gap: 12px; align-items: center; min-height: 32px; padding: 0 16px 0 104px; }
	.cw-svc-name { min-width: 0; font-size: 13px; color: var(--k-fg); overflow-wrap: anywhere; }
	.cw-svc-word { font-size: 12px; font-weight: 500; color: var(--k-fg-muted); text-align: right; }
	.cw-svc-age { justify-self: end; font-size: 12px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }

	.cw-sub { display: flex; align-items: baseline; gap: 8px; padding: 12px 16px 4px; border-top: 1px solid var(--k-line-subtle); }
	.cw-sub-t { font-size: 13px; font-weight: 600; color: var(--k-fg); }
	.cw-sub-n { font-size: 12px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.cw-sub + .cw-flat .cw-row:first-child { border-top: 0; }
	.cw-age-m { display: none; }
	.cw-calm { display: flex; align-items: center; gap: 12px; min-height: 48px; margin: 0; padding: 0 16px; font-size: 14px; font-weight: 500; color: var(--k-fg-muted); border-top: 1px solid var(--k-line-subtle); }
	.cw-fold { border-top: 1px solid var(--k-line-subtle); }
	.cw-fold-sum { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; font-size: 13px; font-weight: 500; color: var(--k-fg-muted); }
	.cw-fold-sum::-webkit-details-marker { display: none; }
	.cw-fold-sum:hover { color: var(--k-fg); }

	/* a phone: the mark and glyph stay (one row anatomy in every card), the person leaves, the word sits over its cause on the right */
	/* a narrow card (the side column, a phone): title + age on line one, the word and its cause on line two, repo #ref on line three; the
	   title gets the full width and a check name never breaks (r3, AD r2 D1/D5) */
	@container (max-width: 560px) {
		.cw-strip { justify-content: space-between; column-gap: 8px; padding: 12px 16px; }
		.cw-route::before { left: 19.5px; }
		.cw-node { left: 16px; }
		.cw-head { padding-left: 36px; padding-right: 12px; }
		.cw-row { grid-template-columns: 16px 20px minmax(0, 1fr) auto; grid-template-areas: 'mark glyph what age'; padding: 8px 16px 8px 36px; align-items: start; }
		.cw-flat .cw-row { padding-left: 16px; }
		.cw-mark { grid-area: mark; padding-top: 2px; }
		.cw-glyph { grid-area: glyph; }
		.cw-what { grid-area: what; }
		.cw-age { grid-area: age; padding-top: 2px; }
		.cw-state { grid-column: 3 / span 2; grid-row: 2; flex-direction: row; flex-wrap: wrap; align-items: baseline; justify-content: flex-start; column-gap: 8px; text-align: left; }
		.cw-state:empty { display: none; }
		.cw-cause { max-width: none; overflow-wrap: normal; word-break: keep-all; }
		.cw-cause::before { content: '·'; margin-right: 8px; }
		.cw-what { display: contents; }
		.cw-title { grid-column: 3; grid-row: 1; }
		.cw-meta { grid-column: 3 / span 2; grid-row: 3; }
		.cw-svcs-n { min-height: 44px; margin: -14px 0; }
		.cw-svc { padding: 4px 16px 4px 36px; grid-template-columns: 16px 20px minmax(0, 1fr) auto; min-height: 44px; }
		.cw-svc-age { display: none; }
	}
</style>
