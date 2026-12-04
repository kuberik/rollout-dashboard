<script lang="ts">
	/**
	 * change-page-why (`?opt=why`, 2026-12-03, round 2) — "WHERE IT RUNS", the change page's focal card, at the page's full body width.
	 * ROLE: the answer to "where is my change now, and what holds it?" and, for the engineer on call, "where else does it run?": every app the
	 * change ships as, each drawn as ONE row, in one card (CHANGE-PAGE-WHY.md).
	 * WHY NOT AppBuilds: that ledger is keyed by BUILD for one app; a change is keyed by APP (the build that carries it in each app).
	 * REFERENCES: the card is Card + 47px header + ONE rollup (Home's lists); the row borrows RolloutGrid's (glyph, name, mono build) and
	 * its track is the film's environment strip (ServiceTrack: StopTrack's pill and FilmMark, several places per tier). Rows share column
	 * tracks through CSS subgrid, so every track starts at one x and the strip stretches to the row's end (the app overview's stretched lane). Each place's
	 * state is drawn ONCE, in its pill ("staging ● Held 1h"); there are no place rows under an app.
	  * NEW BY DESIGN: the fold row ("N more apps", the worst mark among them, a 44px button that expands), because no list here has to stay the same size
	 * for 4 services and for 40 (FILM-BAR §5c); it borrows the app row's 56px and its mark column.
	 * r4: the strip's tier columns are SHARED: the list's grid has one column per tier of the shown rows (dev, staging, prod) with a fixed 40px
	 * connector column between consecutive ones, so a tier starts at one x on every row; the row's ONE state word (and its age, unless the banner
	 * prints the same one) sits in a right-aligned state column at the card's right edge. On a phone line 1 is mark, glyph, name, word; line 2 the strip.
	 * Colour lives only on the marks, the env tags and the app glyph (FILM-BAR §5a): every word here is neutral ink.
	 */
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import { ServerOutline } from 'flowbite-svelte-icons';
	import { tierRank } from '$lib/view-models/sites-waves';
	import ServiceTrack from './ServiceTrack.svelte';
	import type { Where, WhereApp } from './where-model';

	let { where, bannerAge = '', class: className = '' }: { where: Where; /** the age the banner above already prints (failed / rollback headline): a row's age equal to it is not repeated */ bannerAge?: string; class?: string } = $props();
	let showAll = $state(false);
	const list = $derived(showAll ? where.all : where.apps);
	const aggregates = $derived(showAll ? [] : where.aggregates);
	/* the build column exists only when some row prints a build (otherwise the page prints it once, in the header) */
	const hasBuild = $derived(list.some((a) => !!a.build));
	/* the shared tier columns: the union of the shown rows' tiers in tier order; each tier = one `auto` column, a fixed 40px join between consecutive ones */
	const tiers = $derived([...new Set(list.flatMap((a) => a.pills.map((p) => p.tier)))].sort((x, y) => tierRank(x, 0) - tierRank(y, 0)));
	const col0 = $derived(5 + (hasBuild ? 1 : 0));
	const tierCols = $derived(tiers.map((_, k) => (k ? '40px auto' : 'auto')).join(' '));
	const stateCol = $derived(col0 + Math.max(0, 2 * tiers.length - 1) + 1);
	const cols = $derived(`16px 28px 32px fit-content(26ch)${hasBuild ? ' auto' : ''}${tierCols ? ' ' + tierCols : ''} minmax(0, 1fr) auto 16px`);
</script>

<Card icon={ServerOutline} title="Where it runs" verdict={where.rollup} padded={false} class="min-w-0 {className}">
	<div class="wh" data-where>
		<ul class="wl" class:wl--build={hasBuild} style:--cols={cols} style:--sc={stateCol}>
			{#each list as a (a.app)}
				<li class="wi" data-where-app={a.app} data-where-state={a.state}>
					<div class="wm tap-zone hover:bg-hover">
						<span class="wm-mark" data-where-mark={a.mark}><FilmMark mark={a.mark} recovered={a.recovered} label={a.word} /></span>
						<span class="wm-glyph"><AppGlyph name={a.app} size={20} /></span>
						<a href="/apps/{a.app}" class="tap-link t-ui wm-name min-w-0 truncate text-fg" data-where-name>{a.app}</a>
						{#if hasBuild}<span class="t-code-sm wm-build whitespace-nowrap text-fg-muted" data-where-build>{a.build ?? ''}</span>{/if}
						<span class="wm-track"><ServiceTrack pills={a.pills} app={a.app} {tiers} {col0} /></span>
						<span class="wm-state" data-where-state-word><span class="t-ui-sm text-fg-muted">{a.word}</span>{#if a.age && a.age !== bannerAge}<span class="t-meta tabular-nums text-fg-subtle" data-where-age>{' '}{a.age}</span>{/if}</span>
					</div>
				</li>
			{/each}
			{#each aggregates as g (g.key)}
				<li class="wi" data-where-aggregate={g.key} data-where-count={g.count}>
					<button type="button" class="wm wm--fold t-ui text-fg hover:bg-hover" onclick={() => (showAll = true)} aria-expanded={showAll} data-where-more>
						<span class="wm-mark"><FilmMark mark={g.mark} recovered={g.recovered} /></span>
						<span class="wm-agg">{g.text}</span>
					</button>
				</li>
			{/each}
			{#if showAll && where.aggregates.length}
				<li class="wi">
					<button type="button" class="wm wm--fold t-ui-sm text-fg-muted hover:bg-hover" onclick={() => (showAll = false)} aria-expanded={showAll} data-where-more>
						<span class="wm-agg">Show fewer</span>
					</button>
				</li>
			{/if}
		</ul>
	</div>
</Card>

<style>
	.wh { container-type: inline-size; }
	.wl { display: grid; grid-template-columns: minmax(0, 1fr); }
	/* the row pitch is 56: the hairline is an inset shadow, not a border, so it adds no pixel */
	.wi { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; box-shadow: inset 0 1px 0 var(--k-line-subtle); }
	.wi:first-child { box-shadow: none; }
	/* phone: line 1 = mark, glyph, name, the state word (right); line 2 = the strip (and, when the app's build differs, its build above it) */
	.wm { position: relative; display: grid; grid-template-columns: 16px 20px minmax(0, 1fr) auto; column-gap: 12px; row-gap: 8px; align-items: center; grid-column: 1 / -1; padding: 12px 16px; min-height: 56px; width: 100%; text-align: left; }
	.wm-mark { grid-column: 1; grid-row: 1; display: inline-flex; }
	.wm-glyph { grid-column: 2; grid-row: 1; }
	.wm-name { grid-column: 3; grid-row: 1; }
	.wm-state { grid-column: 4; grid-row: 1; justify-self: end; white-space: nowrap; }
	.wm-build { grid-column: 1 / -1; grid-row: 2; }
	.wm-track { grid-column: 1 / -1; grid-row: 2; min-width: 0; display: flex; }
	.wl--build .wm-track { grid-row: 3; }
	.wm--fold { min-height: 56px; }
	.wm--fold .wm-agg { grid-column: 2 / -1; grid-row: 1; }
	@container (min-width: 640px) {
		/* the film's strip: every row's columns come from the list (subgrid): 16 edge | 16 mark + 12 | 20 glyph + 12 | name | [build] | tiers with fixed 40px joins | 1fr | state | 16 edge */
		.wl { grid-template-columns: var(--cols); column-gap: 0; }
		.wm { grid-template-columns: subgrid; padding: 0; row-gap: 0; column-gap: 0; }
		.wm-mark { grid-column: 2; }
		.wm-glyph { grid-column: 3; }
		.wm-name { grid-column: 4; margin-right: 12px; }
		.wm-build { grid-column: 5; grid-row: 1; padding-right: 12px; }
		.wm-track { display: contents; }
		.wl--build .wm-track { grid-row: auto; }
		.wm-state { grid-column: var(--sc); padding-left: 12px; }
		.wm--fold .wm-agg { grid-column: 3 / -2; }
	}
</style>
