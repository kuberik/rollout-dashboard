<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGES ?opt=why (exp/changes-list-why, 2026-12-03). ROLE: the /changes page built from its "why visit" note
	 * (.work/review/film-restyle/CHANGES-WHY.md). The question only this page answers: "where is each change on its way to prod, and if it
	 * is not moving, why?" Home shows five of yours; /rollouts is per place; /activity per deploy.
	 *   Your changes  the plumb line (released -> dev -> test -> staging -> prod) kept from the default page, each change ONE line:
	 *                 mark · glyph · title · repo #ref ........ Word · cause   age     (FILM-BAR §2 "every row is one line", §5a neutral words)
	 *   Team          a digest that is the same size at 10 or 1,000 team changes (§5c): per-stop counts as the film's env tags, the stopped
	 *                 ones (failing / waiting / held) capped at TEAM_STOPPED_CAP with their cause, and the whole list behind one fold.
	 *   Landed        the fluid side column Luka liked (3fr / 2fr, data-layout="aside-fluid"), one line per change.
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
	import { changesWhy, stopName, whyRollup, TEAM_STOPPED_CAP, type WhyRow, type WhyStop } from './changes-why';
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
	/* every stop, zeros included: the strip has one shape whatever the volume (§5c) */
	const teamStops = $derived(W.team.perStop);
</script>

{#snippet line(r: WhyRow, folds: boolean)}
	<li class="cw-row tap-zone" data-state={r.state} data-key={r.key} data-why-row>
		<span class="cw-mark"><FilmMark mark={r.mark} recovered={r.recovered} /></span>
		<span class="cw-glyph"><AppGlyph name={r.repo} size={20} /></span>
		<span class="cw-what">
			<a href={r.href} class="tap-link cw-title">{r.title}</a>
			<span class="cw-meta"><span class="cw-repo">{r.repo}</span> <span class="t-code-sm">{r.ref}</span>{#if r.person}{' · '}{r.person}{/if}{#if r.worst}<span data-worst>{' · '}{r.worst}</span>{/if}{#if r.noReleases}<span data-no-releases>{' · '}{r.noReleases.toLowerCase()}</span>{/if}{#if r.cause}<span class="cw-cause-m" aria-hidden="true">{' · '}{r.cause}</span>{/if}{#if folds && r.services}{' · '}<button type="button" class="cw-svcs-n" data-services-count aria-expanded={!!opened[r.key]} aria-controls="svcs-{r.key}" onclick={() => (opened[r.key] = !opened[r.key])}>{r.services.length} services<ChevronDownOutline class="cw-chev h-3.5 w-3.5" aria-hidden="true" /></button>{/if}</span>
		</span>
		<span class="cw-state" data-why-word={r.word} data-why-cause={r.cause ?? ''}>{r.word}{#if r.cause}<span class="cw-cause">{' · '}{r.cause}</span>{/if}</span>
		<span class="cw-age" title="at this stop">{r.age}</span>
	</li>
	{#if folds && r.services && opened[r.key]}
		<li class="cw-svcs-li"><ul class="cw-svcs" id="svcs-{r.key}" data-services={r.key}>
			{#each servicesByUrgency(r.services) as x (x.app)}
				<li class="cw-svc" data-service={x.app}>
					<FilmMark mark={svcMark(x)} recovered={!!x.recovered} />
					<AppGlyph name={x.app} size={20} />
					<span class="cw-svc-name">{#if x.href}<a href={x.href} class="text-fg hover:underline">{x.app}</a>{:else}{x.app}{/if}</span>
					<span class="cw-state">{svcWord(x)}</span>
					<span class="cw-age">{sage(x.since)}</span>
				</li>
			{/each}
		</ul></li>
	{/if}
{/snippet}

{#snippet route(stops: WhyStop[], folds: boolean)}
	<ol class="cw-route">
		{#each stops as s (s.col)}
			<li class="cw-stop" class:empty={!s.rows.length} data-stop={s.col}>
				<div class="cw-head">
					<span class="cw-node" aria-hidden="true"></span>
					<span class={s.rows.length ? 'cw-stop-name' : 'cw-stop-none'}>{stopName(s.col)}</span>
					{#if s.rows.length}<span class="cw-stop-n">{s.rows.length}</span>{/if}
				</div>
				{#if s.rows.length}<ul class="cw-rows">{#each s.rows as r (r.key)}{@render line(r, folds)}{/each}</ul>{/if}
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
			<div id="in-flight" data-group="In flight">
				<Card icon={CodeBranchOutline} title="Your changes" padded={false}>
					{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle" data-why-rollup>{whyRollup(W.mine.counts)}</span>{/snippet}
					{#if filtered && !W.mine.counts.flying}
						<div class="flex items-center justify-between gap-3 border-b border-line px-4 py-3" data-filter-empty>
							<p class="t-ui text-fg-muted">No change of yours matches this filter.</p>
							<button type="button" class="btn btn-secondary" onclick={() => setFilter(EMPTY_QUERY)} data-filter-clear>Clear filters</button>
						</div>
					{/if}
					<div class="cw-cq">{@render route(W.mine.stops, true)}</div>
				</Card>
			</div>

			{#if W.team.counts.flying}
				<section id="team" data-section="team" data-group="Team">
					<Card icon={UsersGroupOutline} title="Team" padded={false}>
						{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle" data-team-rollup>{whyRollup(W.team.counts)}{W.team.people ? ` · ${W.team.people} ${W.team.people === 1 ? 'person' : 'people'}` : ''}</span>{/snippet}
						<div class="cw-cq">
							<div class="cw-strip" data-team-strip>
								{#each teamStops as s, i (s.col)}
									{#if i}<span class="cw-link" aria-hidden="true"></span>{/if}
									<span class="cw-strip-stop" data-strip-stop={s.col}>
										{#if s.col === 'merged'}<span class="cw-strip-word">Released</span>{:else}<Chip role="env" theme={envTheme(s.col)} label={s.col} wide />{/if}
										<span class="cw-strip-n" class:zero={!s.n}>{s.n}</span>
									</span>
								{/each}
							</div>
							{#if W.team.stopped.length}
								<ul class="cw-rows cw-flat" data-team-stopped>
									{#each W.team.stopped.slice(0, TEAM_STOPPED_CAP) as r (r.key)}{@render line(r, false)}{/each}
								</ul>
							{:else}
								<p class="cw-calm" data-team-calm><FilmMark mark="done" /><span>Nothing of the team's is stopped</span></p>
							{/if}
							<details class="cw-fold" data-team-all>
								<summary class="cw-fold-sum"><ChevronDownOutline class="cw-chev h-3.5 w-3.5" aria-hidden="true" />All {W.team.counts.flying} team {W.team.counts.flying === 1 ? 'change' : 'changes'}{#if W.team.stopped.length > TEAM_STOPPED_CAP}<span class="text-fg-subtle">{' · '}{W.team.stopped.length - TEAM_STOPPED_CAP} more stopped</span>{/if}</summary>
								{@render route(W.team.stops, false)}
							</details>
						</div>
					</Card>
				</section>
			{/if}
		</div>
		<section class="cw-side" id="landed" data-group="Landed">
			<Card icon={CheckOutline} title="Landed" padded={false}>
				{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle">{W.landedToday ? `${W.landedToday} today` : `${W.landed.length} ${W.landed.length === 1 ? 'change' : 'changes'}`}</span>{/snippet}
				{#if W.landed.length}
					<ul class="cw-landed">
						{#each W.landed as l (l.key)}
							<li class="cw-l tap-zone">
								<AppGlyph name={l.repo} size={20} />
								<span class="cw-what"><a href={l.href} class="tap-link cw-title">{l.title}</a><span class="cw-meta"><span class="cw-repo">{l.repo}</span> <span class="t-code-sm">{l.ref}</span></span></span>
								<span class="cw-age">{l.age}</span>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="cw-calm"><FilmMark mark="notreached" /><span>Nothing landed{filtered ? ' in this selection' : ''} yet</span></p>
				{/if}
			</Card>
		</section>
	</div></div>
</div>

<style>
	.cw-all { display: flex; flex-direction: column; gap: 16px; min-width: 0; container: cwall / inline-size; }
	.cw-filter { min-width: 0; }
	@container cwall (min-width: 1080px) { .cw-filter { width: calc((100% - 16px) * 3 / 5); } .cw-filter > :global(.qb) { max-width: none !important; } }
	.cw-wrap { container: cwwrap / inline-size; min-width: 0; }
	.cw { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
	.cw-main { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	@container cwwrap (min-width: 1080px) { .cw { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); } .cw-side { position: sticky; top: 16px; } }
	section { scroll-margin-top: 16px; }
	.cw-cq { container-type: inline-size; min-width: 0; }

	/* the plumb line: one hairline down the stops, a node per stop (the default page's drawing, unchanged) */
	.cw-route { list-style: none; margin: 0; padding: 4px 0 8px; position: relative; }
	.cw-route::before { content: ''; position: absolute; left: 23.5px; top: 24px; bottom: 24px; width: 1px; background: var(--k-line); }
	.cw-head { position: relative; display: flex; align-items: baseline; gap: 8px; min-height: 40px; padding: 12px 16px 4px 44px; }
	.cw-node { position: absolute; left: 20px; top: 18px; width: 8px; height: 8px; border-radius: 50%; background: var(--k-fg-muted); box-shadow: 0 0 0 4px var(--k-surface); }
	.cw-stop.empty .cw-head { min-height: 28px; padding-top: 6px; padding-bottom: 2px; }
	.cw-stop.empty .cw-node { top: 12px; background: var(--k-surface); box-shadow: inset 0 0 0 1.5px var(--k-fg-disabled), 0 0 0 4px var(--k-surface); }
	.cw-stop-name { font-size: 14px; font-weight: 600; color: var(--k-fg); }
	.cw-stop-none { font-size: 13px; color: var(--k-fg-subtle); }
	.cw-stop-n { font-size: 12px; font-weight: 500; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }

	/* ONE line per change, 48 tall (FILM-BAR §2): what on the left, the one word (+ cause) and its age on one right-hand x */
	.cw-rows { list-style: none; margin: 0; padding: 0; }
	/* a row is TWO tracks below a ~900px card (title over repo #ref | the word over its age) and ONE line from there (FILM-BAR §2): every
	   row in a list has the same shape at a given width, never a mix of one- and two-line rows */
	.cw-row { position: relative; display: grid; grid-template-columns: 16px 20px minmax(0, 1fr) auto; grid-template-rows: auto auto; column-gap: 12px; row-gap: 2px; align-items: center; min-height: 56px; padding: 8px 16px 8px 44px; }
	.cw-flat .cw-row { padding-left: 16px; border-top: 1px solid var(--k-line-subtle); }
	.cw-row:hover, .cw-l:hover { background: var(--k-hover); }
	.cw-mark, .cw-glyph { display: inline-flex; grid-row: 1 / span 2; }
	.cw-what { grid-column: 3; grid-row: 1 / span 2; display: flex; flex-direction: column; row-gap: 2px; min-width: 0; }
	.cw-title { font-size: 14px; font-weight: 500; line-height: 20px; color: var(--k-fg); min-width: 0; overflow-wrap: anywhere; }
	.cw-meta { font-size: 13px; line-height: 18px; color: var(--k-fg-subtle); overflow-wrap: anywhere; }
	.cw-repo { color: var(--k-fg-muted); }
	.cw-state { grid-column: 4; grid-row: 1; justify-self: end; font-size: 12px; font-weight: 500; line-height: 20px; color: var(--k-fg-muted); white-space: nowrap; }
	.cw-cause { font-weight: 400; color: var(--k-fg-subtle); }
	/* on a phone the cause joins the meta line (the right track keeps one word); the duplicate is hidden from assistive tech */
	.cw-cause-m { display: none; }
	.cw-age { grid-column: 4; grid-row: 2; justify-self: end; font-size: 12px; line-height: 18px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; white-space: nowrap; }
	@container (min-width: 900px) {
		.cw-row { grid-template-columns: 16px 20px minmax(0, 1fr) auto 40px; grid-template-rows: auto; min-height: 48px; padding-top: 6px; padding-bottom: 6px; }
		.cw-mark, .cw-glyph { grid-row: 1; }
		.cw-what { grid-row: 1; flex-direction: row; flex-wrap: wrap; align-items: baseline; column-gap: 12px; }
		.cw-age { grid-column: 5; grid-row: 1; }
	}
	.cw-svcs-n { position: relative; z-index: 2; display: inline-flex; align-items: center; gap: 2px; white-space: nowrap; color: var(--k-fg-muted); }
	.cw-svcs-n:hover { color: var(--k-fg); }
	.cw-svcs-n:focus-visible { outline: 2px solid var(--k-active); outline-offset: 1px; border-radius: 4px; }
	.cw-svcs-n :global(.cw-chev), .cw-fold-sum :global(.cw-chev) { transition: transform 120ms ease; }
	.cw-svcs-n[aria-expanded='true'] :global(.cw-chev), .cw-fold[open] > .cw-fold-sum :global(.cw-chev) { transform: rotate(180deg); }
	.cw-svcs-li { list-style: none; }
	.cw-svcs { list-style: none; margin: 0 0 8px; padding: 0; }
	.cw-svc { display: grid; grid-template-columns: 16px 20px minmax(0, 1fr) auto 40px; column-gap: 12px; align-items: center; min-height: 32px; padding: 0 16px 0 104px; }
	.cw-svc .cw-state, .cw-svc .cw-age { grid-row: 1; }
	.cw-svc .cw-age { grid-column: 5; }
	.cw-svc-name { min-width: 0; font-size: 13px; color: var(--k-fg); overflow-wrap: anywhere; }

	/* Team: the stop counts as the film's env tags on one line (the same size at any volume), then the stopped few */
	.cw-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 0; padding: 12px 16px; }
	.cw-strip-stop { display: inline-flex; align-items: center; gap: 8px; }
	.cw-strip-word { font-size: 12px; font-weight: 500; color: var(--k-fg-muted); }
	.cw-strip-n { font-size: 14px; font-weight: 600; color: var(--k-fg); font-variant-numeric: tabular-nums; }
	.cw-strip-n.zero { font-weight: 500; color: var(--k-fg-subtle); }
	.cw-link { display: inline-block; width: 24px; height: 1.5px; margin: 0 12px; background: var(--k-line); }
	.cw-calm { display: flex; align-items: center; gap: 12px; min-height: 48px; margin: 0; padding: 0 16px; font-size: 14px; font-weight: 500; color: var(--k-fg-muted); border-top: 1px solid var(--k-line-subtle); }
	.cw-fold { border-top: 1px solid var(--k-line-subtle); }
	.cw-fold-sum { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; font-size: 13px; font-weight: 500; color: var(--k-fg-muted); }
	.cw-fold-sum::-webkit-details-marker { display: none; }
	.cw-fold-sum:hover { color: var(--k-fg); }

	/* Landed: one line each */
	.cw-landed { list-style: none; margin: 0; padding: 0; }
	.cw-l { position: relative; display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; column-gap: 12px; align-items: center; min-height: 56px; padding: 8px 16px; }
	.cw-l .cw-what { grid-column: 2; grid-row: 1; }
	.cw-l .cw-age { grid-column: 3; grid-row: 1; }
	.cw-l + .cw-l { border-top: 1px solid var(--k-line-subtle); }

	@container (max-width: 560px) {
		.cw-route::before { left: 19.5px; }
		.cw-node { left: 16px; }
		.cw-head { padding-left: 36px; padding-right: 12px; }
		.cw-row { grid-template-columns: 16px minmax(0, 1fr) auto; padding: 10px 12px 10px 36px; align-items: start; }
		.cw-flat .cw-row { padding-left: 12px; }
		.cw-glyph { display: none !important; }
		.cw-mark { padding-top: 2px; }
		.cw-what { grid-column: 2; }
		.cw-cause { display: none; }
		.cw-cause-m { display: inline; }
		.cw-age { grid-column: 3; }
		.cw-svcs-n { min-height: 44px; margin: -14px 0; }
		.cw-svc { padding: 4px 12px 4px 36px; grid-template-columns: 16px 20px minmax(0, 1fr) auto; min-height: 44px; }
		.cw-svc .cw-age { display: none; }
		.cw-strip { padding: 12px; }
		.cw-link { width: 12px; margin: 0 8px; }
	}
</style>
