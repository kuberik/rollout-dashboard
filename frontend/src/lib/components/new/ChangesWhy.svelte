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
	import { changesWhy, whyRollup, type WhyRow, type WhyStop } from './changes-why';
	import type { Snippet } from 'svelte';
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
	const MOVING = new Set<string>(['deploying', 'checking']);
	/* the title's tooltip: what the row no longer prints (repo #ref, the author, how long at this stop) */
	const tipOf = (r: WhyRow) => [`${r.repo} ${r.ref}`, r.person, r.age ? `${r.age} at this stop` : null].filter(Boolean).join(' · ');
	/* the facts after the word, each its own part: the cause (an ask's two holds are two parts), the worst service, "no release source" */
	/* r5: a moving row carries its mark alone (Home); the service it waits on is named in its services fold, not as a bare name after the mark */
	const saysOf = (r: WhyRow): string[] => [...(r.cause ? r.cause.split(' · ') : []), ...(r.worst && !MOVING.has(r.mark) ? [r.worst] : []), ...(r.noReleases ? [r.noReleases.toLowerCase()] : [])];
	/* the resting fold opens itself when ?open= names a change in it */
	let restOpen = $state(false);
	/* R6-P2: a Team line with titles behind it is a button that lists them */
	let gopen = $state<Record<string, boolean>>({});
	$effect.pre(() => {
		const o = page.url.searchParams.get('open');
		if (o && W.mine.rest.some((r) => r.key === o || `${r.repo} ${r.ref}` === o)) restOpen = true;
	});


</script>

<!-- r5 (AD r4 D2): ONE row drawing, Home's Your changes row (48px, one line where the width allows): glyph · title · TAG · mark, then the
     why when the change is stopped (Word · cause). The where-and-why runs on after the title and wraps under it as one unit when the card is
     narrow; a cause part carries its own leading dot, so a line never ends on " · " (AD r4 P2). Moving rows carry the mark alone, as on Home.
     No age on an in-flight row (the film's rows carry none); it rides in the title tooltip with repo #ref and the author. -->
{#snippet why(r: { col: string; mark: WhyRow['mark']; recovered: boolean; word: string; noReleases?: string | null }, parts: string[], tail?: Snippet, bare?: boolean)}
	<span class="cw-why" data-why-word={r.word} data-why-cause={parts.join(' · ')}>
		<span class="cw-head">{#if !bare}{@render tag(r.col)}{/if}<FilmMark mark={r.mark} recovered={r.recovered} label={r.word || (r.noReleases ?? 'Deployed')} />{#if r.word && !MOVING.has(r.mark)}<span class="cw-word">{r.word}</span>{/if}</span>{#if parts.length}{' '}<span class="cw-causes">{#each parts as c, i (i)}{i ? ' ' : ''}<span class="cw-part">{#if (r.word && !MOVING.has(r.mark)) || i}<span class="cw-dot" aria-hidden="true">·</span>{/if}{c}</span>{/each}</span>{/if}{#if tail}{' '}{@render tail()}{/if}
	</span>
{/snippet}
{#snippet line(r: WhyRow, folds: boolean, bare?: boolean)}
	<li class="cw-row tap-zone" data-state={r.state} data-key={r.key} data-why-row>
		<span class="cw-glyph"><AppGlyph name={r.app} size={20} /></span>
		<span class="cw-flow">
			<span class="cw-lead"><a href={r.href} class="tap-link cw-title" title={tipOf(r)}>{r.title}</a>{#if r.person && r.ask}<span class="cw-person" data-ask-person>{r.person}</span>{/if}</span>
			{#snippet svcs()}{#if folds && r.services}<button type="button" class="cw-svcs-n" data-services-count aria-expanded={!!opened[r.key]} aria-controls="svcs-{r.key}" onclick={() => (opened[r.key] = !opened[r.key])}>{r.services.length} services<ChevronDownOutline class="cw-chev h-3.5 w-3.5" aria-hidden="true" /></button>{/if}{/snippet}
			{@render why(r, bare ? [] : saysOf(r), svcs, bare)}
		</span>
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

{#snippet tag(col: string)}
	{#if col === 'merged'}<Chip role="env" label="released" wide />{:else}<Chip role="env" theme={envTheme(col)} label={col} wide />{/if}
{/snippet}

<!-- r6 (AD r5 D2): the stop line counts what the rollup counts (in flight and the ask); the resting changes are said once, in their fold.
     r4 FOCAL: the line to prod, drawn as the film's environment strip (tags joined by the hairline), each stop with its worst mark and a
     20/600 count (Home's Fleet figure). It is the ONLY place the per-stop counts are said; the rows below list only what is not resting. -->
{#snippet strip(stops: WhyStop[])}
	<ol class="cw-strip" data-strip data-layout="canvas">
		{#each stops as s, i (s.col)}
			{@const live = s.rows.filter((r) => !r.rest)}
			<li class="cw-strip-stop" data-strip-stop={s.col}>
				<span class="cw-strip-top">{@render tag(s.col)}{#if i < stops.length - 1}<span class="cw-join" aria-hidden="true"></span>{/if}</span>
				<span class="cw-strip-fig" class:zero={!live.length}>{#if live.length}<FilmMark mark={live[0].mark} recovered={live[0].recovered} />{/if}<span class="cw-strip-n">{live.length}</span></span>
			</li>
		{/each}
	</ol>
{/snippet}

{#snippet landed(l: { key: string; repo: string; ref: string; title: string; href: string; age: string })}
	<!-- the card says Landed, so the row carries no mark; the age stays: when it landed is this card's question -->
	<li class="cw-row cw-row--landed tap-zone" data-landed={l.key}>
		<span class="cw-glyph"><AppGlyph name={l.repo} size={20} /></span>
		<span class="cw-flow"><span class="cw-lead"><a href={l.href} class="tap-link cw-title" title="{l.repo} {l.ref}">{l.title}</a></span></span>
		<span class="cw-age">{l.age}</span>
	</li>
{/snippet}

<div class="cw-all" data-plumb data-why>
	{#if all.chips.length > 1}
		<div class="cw-filter" data-repo-filter>
			<QueryBar rows={entries} defs={changeDefs} text={changeText} query={f} onchange={setFilter} placeholder="Search or filter changes" placeholderShort="Search or filter" label="Search and filter changes" hints={{ repo: 'a repository' }} />
		</div>
	{/if}
	<div class="cw-wrap"><div class="cw" data-layout="aside-fluid" data-layout-reason="Your changes (your process) beside the team's and what landed (context)">
		<div class="cw-main">
			<div id="in-flight" data-group="In flight"><Card icon={CodeBranchOutline} title="Your changes" padded={false}>
				{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle" data-why-rollup>{whyRollup(W.mine.counts)}</span>{/snippet}
				<div class="cw-cq">
					{#if filtered && !W.mine.counts.flying && !W.mine.counts.rest && !W.mine.counts.toApprove}
						<div class="flex items-center justify-between gap-3 border-t border-line px-4 py-3" data-filter-empty>
							<p class="t-ui text-fg-muted">No change of yours matches this filter.</p>
							<button type="button" class="btn btn-secondary" onclick={() => setFilter(EMPTY_QUERY)} data-filter-clear>Clear filters</button>
						</div>
					{:else if !W.mine.counts.flying && !W.mine.counts.rest && !W.mine.counts.toApprove}
						<p class="cw-calm" data-mine-calm><FilmMark mark="notreached" /><span>Nothing of yours in flight</span></p>
					{:else}
						{@render strip(W.mine.stops)}
						{#if W.mine.live.length}
							<ul class="cw-rows" data-mine-live>{#each W.mine.live as r (r.key)}{@render line(r, true)}{/each}</ul>
						{/if}
						{#if W.mine.rest.length}
							<details class="cw-fold" data-mine-rest bind:open={restOpen}>
								<summary class="cw-fold-sum"><ChevronDownOutline class="cw-chev h-3.5 w-3.5" aria-hidden="true" />{W.mine.rest.length} at rest</summary>
								<ul class="cw-rows">{#each W.mine.rest as r (r.key)}{@render line(r, true)}{/each}</ul>
							</details>
						{/if}
					{/if}
				</div>
			</Card></div>
		</div>
		<div class="cw-side">
			{#if W.team.all.length}
				<section id="team" data-section="team" data-group="Team">
					<Card icon={UsersGroupOutline} title="Team" padded={false}>
						{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle" data-team-rollup>{whyRollup(W.team.counts, false)}</span>{/snippet}
						<div class="cw-cq">
							{#if W.team.groups.length}
								<!-- r6 (AD r5 D1/D4/P1): every stopped team change sits under its where-and-why line, said once; each change is one 48px
								     title row (the page's one row drawing); past the cap a line counts what it no longer lists -->
								<ul class="cw-rows" data-team-stopped>
									{#each W.team.groups as g (g.key)}
										{#if g.hidden}
											<li class="cw-ghead cw-ghead--btn" data-team-group={g.key}><button type="button" class="cw-ghead-btn" data-group-hidden aria-expanded={!!gopen[g.key]} aria-label={g.hidden === 1 && !g.rows.length ? 'Show 1 change' : null} onclick={() => (gopen[g.key] = !gopen[g.key])}>{@render why(g, g.cause ? g.cause.split(' · ') : [])}<span class="cw-gn">{g.rows.length ? `${g.hidden} more` : g.hidden === 1 ? '' : `${g.hidden} changes`}<ChevronDownOutline class="cw-chev h-3.5 w-3.5" aria-hidden="true" /></span></button></li>
										{:else}
											<li class="cw-ghead" data-team-group={g.key}>{@render why(g, g.cause ? g.cause.split(' · ') : [])}</li>
										{/if}
										{#each gopen[g.key] ? [...g.rows, ...g.extra] : g.rows as r (r.key)}
											<li class="cw-row tap-zone" data-state={r.state} data-key={r.key} data-why-row>
												<span class="cw-glyph"><AppGlyph name={r.app} size={20} /></span>
												<span class="cw-flow"><span class="cw-lead"><a href={r.href} class="tap-link cw-title" title={tipOf(r)}>{r.title}</a></span></span>
											</li>
										{/each}
									{/each}
								</ul>
							{:else}
								<p class="cw-calm" data-team-calm><FilmMark mark="done" /><span>Nothing of the team's is stopped</span></p>
							{/if}
							<!-- r6 (AD r5 P1): the folds say what they hold, as in Your changes: the other in-flight changes, then the resting ones -->
							{#if W.team.more.length}
								<details class="cw-fold" data-team-more>
									<summary class="cw-fold-sum"><ChevronDownOutline class="cw-chev h-3.5 w-3.5" aria-hidden="true" />{W.team.more.length} more in flight</summary>
									<ul class="cw-rows">{#each W.team.more as r (r.key)}{@render line(r, false, true)}{/each}</ul>
								</details>
							{/if}
							{#if W.team.rest.length}
								<details class="cw-fold" data-team-rest>
									<summary class="cw-fold-sum"><ChevronDownOutline class="cw-chev h-3.5 w-3.5" aria-hidden="true" />{W.team.rest.length} at rest</summary>
									<ul class="cw-rows">{#each W.team.rest as r (r.key)}{@render line(r, false, true)}{/each}</ul>
								</details>
							{/if}
						</div>
					</Card>
				</section>
			{/if}
			<section id="landed" data-group="Landed">
				<Card icon={CheckOutline} title="Landed" padded={false}>
					{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle" data-landed-rollup>{W.landedToday} yours{#if W.teamLanded.length}{' · '}{W.teamLanded.length} team{/if} in 24h</span>{/snippet}
					<div class="cw-cq">
						{#if W.landed.length}
							<ul class="cw-rows" data-landed-mine>
								{#each W.landed as l (l.key)}{@render landed(l)}{/each}
							</ul>
						{:else}
							<p class="cw-calm"><FilmMark mark="notreached" /><span>Nothing of yours landed{filtered ? ' in this selection' : ''} yet</span></p>
						{/if}
					</div>
				</Card>
			</section>
		</div>
	</div></div>
</div>

<style>
	.cw-all { display: flex; flex-direction: column; gap: 16px; min-width: 0; container: cwall / inline-size; }
	/* r5 (AD r4 D5): the search spans both columns, so no empty band sits above the side column */
	.cw-filter { min-width: 0; }
	.cw-filter > :global(.qb) { max-width: none !important; }
	.cw-wrap { container: cwwrap / inline-size; min-width: 0; }
	.cw { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
	.cw-main, .cw-side { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
	@container cwwrap (min-width: 1080px) { .cw { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); } }
	section { scroll-margin-top: 16px; }
	.cw-cq { container-type: inline-size; min-width: 0; }

	/* the stop line: five equal stops, each the env tag joined to the next by the film's hairline, its worst mark and a 20/600 count under it */
	.cw-strip { list-style: none; margin: 0; padding: 16px; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); }
	.cw-strip-stop { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
	.cw-strip-top { display: flex; align-items: center; gap: 8px; min-width: 0; }
	.cw-join { flex: 1 1 auto; min-width: 8px; height: 1px; margin-right: 8px; background: var(--k-line-strong); }
	.cw-strip-fig { display: inline-flex; align-items: center; gap: 8px; height: 24px; }
	.cw-strip-n { font-size: 20px; line-height: 24px; font-weight: 600; color: var(--k-fg); font-variant-numeric: tabular-nums; }
	.cw-strip-fig.zero .cw-strip-n { color: var(--k-fg-subtle); }

	/* r5: a row is Home's Your changes row: glyph · [title · TAG mark Word · cause], 48px and one line while it fits; the where-and-why wraps
	   under the title as one unit when it does not (same elements, same order, at every width) */
	.cw-rows { list-style: none; margin: 0; padding: 0; }
	.cw-row { position: relative; display: grid; grid-template-columns: 20px minmax(0, 1fr); column-gap: 12px; align-items: center; min-height: 48px; padding: 8px 16px; border-top: 1px solid var(--k-line-subtle); }
	.cw-row--landed { grid-template-columns: 20px minmax(0, 1fr) auto; }
	.cw-row:hover { background: var(--k-hover); }
	.cw-glyph { display: inline-flex; }
	.cw-flow { display: flex; flex-wrap: wrap; align-items: center; column-gap: 12px; row-gap: 4px; min-width: 0; }
	/* the title and (on an ask) its author flow as text: the author follows the title's last line instead of taking a line of its own */
	.cw-lead { display: block; min-width: 0; max-width: 100%; font-size: 14px; line-height: 20px; }
	.cw-title { font-size: 14px; font-weight: 500; line-height: 20px; color: var(--k-fg); min-width: 0; overflow-wrap: anywhere; }
	/* the author of a change that is not yours but asks for you (AD r4 P5), as Home's Needs you prints it beside the title */
	.cw-person { margin-left: 8px; font-size: 12px; line-height: 20px; color: var(--k-fg-subtle); white-space: nowrap; }
	.cw-why { display: block; min-width: 0; max-width: 100%; font-size: 12px; font-weight: 500; line-height: 20px; color: var(--k-fg-subtle); }
	.cw-causes { display: inline; }
	.cw-head { display: inline-flex; align-items: center; gap: 8px; vertical-align: top; white-space: nowrap; }
	.cw-word { font-weight: 500; color: var(--k-fg-muted); }
	/* a cause part is one name with its own leading dot: it never breaks inside, and a line never ends on the separator (AD r4 P2) */
	.cw-part { display: inline-block; max-width: 100%; white-space: nowrap; vertical-align: top; }
	.cw-dot { margin-right: 4px; }
	.cw-cq > .cw-rows:first-child > :first-child, .cw-cq > .cw-calm:first-child { border-top: 0; }
	.cw-age { justify-self: end; font-size: 12px; line-height: 20px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; white-space: nowrap; }
	/* the Team digest: one where-and-why line, then the changes it stops, each the page's one 48px row */
	.cw-ghead { display: flex; align-items: center; gap: 12px; min-height: 40px; padding: 8px 16px; border-top: 1px solid var(--k-line-subtle); }
	.cw-ghead--btn { padding: 0; }
	.cw-ghead-btn { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 44px; padding: 8px 16px; text-align: left; cursor: pointer; }
	.cw-ghead-btn:hover { background: var(--k-hover); }
	.cw-ghead-btn:hover .cw-gn { color: var(--k-fg); }
	.cw-gn { display: inline-flex; align-items: center; gap: 2px; }
	.cw-ghead-btn[aria-expanded='true'] :global(.cw-chev) { transform: rotate(180deg); }
	.cw-gn { margin-left: auto; white-space: nowrap; font-size: 12px; font-weight: 500; line-height: 20px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.cw-svcs-n { position: relative; z-index: 2; display: inline-flex; align-items: center; gap: 2px; white-space: nowrap; font-size: 12px; line-height: 20px; vertical-align: top; color: var(--k-fg-muted); }
	.cw-svcs-n:hover { color: var(--k-fg); }
	.cw-svcs-n:focus-visible { outline: 2px solid var(--k-active); outline-offset: 1px; border-radius: 4px; }
	.cw-svcs-n :global(.cw-chev), .cw-fold-sum :global(.cw-chev) { transition: transform 120ms ease; }
	.cw-svcs-n[aria-expanded='true'] :global(.cw-chev), .cw-fold[open] > .cw-fold-sum :global(.cw-chev) { transform: rotate(180deg); }
	.cw-svcs-li { list-style: none; }
	.cw-svcs { list-style: none; margin: 0 0 8px; padding: 0; }
	.cw-svc { display: grid; grid-template-columns: 16px 20px minmax(0, 1fr) auto 40px; column-gap: 12px; align-items: center; min-height: 32px; padding: 0 16px 0 48px; }
	.cw-svc-name { min-width: 0; font-size: 14px; font-weight: 500; color: var(--k-fg); overflow-wrap: anywhere; }
	.cw-svc-word { font-size: 12px; font-weight: 500; color: var(--k-fg-muted); text-align: right; }
	.cw-svc-age { justify-self: end; font-size: 12px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }

	.cw-calm { display: flex; align-items: center; gap: 12px; min-height: 48px; margin: 0; padding: 0 16px; font-size: 14px; font-weight: 500; color: var(--k-fg-muted); border-top: 1px solid var(--k-line-subtle); }
	.cw-fold { border-top: 1px solid var(--k-line-subtle); }
	.cw-fold-sum { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; font-size: 12px; font-weight: 500; color: var(--k-fg-muted); }
	.cw-fold-sum::-webkit-details-marker { display: none; }
	.cw-fold-sum:hover { color: var(--k-fg); }

	/* a phone-wide card: the five stops share the width by their tags (never clipped), the joins leave; the row keeps its one drawing */
	@container (max-width: 560px) {
		.cw-strip { display: flex; justify-content: space-between; gap: 8px; }
		.cw-strip-stop { align-items: center; }
		.cw-join { display: none; }
		.cw-row { align-items: start; }
		.cw-glyph { padding-top: 0; }
		.cw-svcs-n { min-height: 44px; margin: -12px 0; vertical-align: middle; }
		.cw-svc { padding: 4px 16px 4px 16px; grid-template-columns: 16px 20px minmax(0, 1fr) auto; min-height: 44px; }
		.cw-svc-age { display: none; }
	}
	/* r6 (AD r5 P3/P4): a phone card draws every row the same way: the title, then TAG mark Word on line 2, then the cause on its own line
	   (no leading dot), never a separator at either end of a line */
	@container (max-width: 440px) {
		.cw-why { flex-basis: 100%; }
		.cw-causes { display: block; }
		.cw-causes > .cw-part:first-child > .cw-dot { display: none; }
	}
</style>
