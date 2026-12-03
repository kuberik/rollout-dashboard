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
	 * Colour lives only on the marks, the env tags and the app glyph (FILM-BAR §5a): every word here is neutral ink.
	 */
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import { ServerOutline } from 'flowbite-svelte-icons';
	import { STATE_WORD } from '$lib/view-models/app-state-word';
	import ServiceTrack from './ServiceTrack.svelte';
	import type { Where, WhereApp } from './where-model';

	let { where, class: className = '' }: { where: Where; class?: string } = $props();
	let showAll = $state(false);
	const list = $derived(showAll ? where.all : where.apps);
	const aggregates = $derived(showAll ? [] : where.aggregates);
	/* the build column exists only when some row prints a build (otherwise the page prints it once, in the header) */
	const hasBuild = $derived(list.some((a) => !!a.build));
	const wordOf = (a: WhereApp): string => (a.state === 'rest' ? 'Deployed' : a.state === 'none' ? 'Not reached' : a.state === 'failed' ? (a.recovered ? 'Failed' : 'Failing') : STATE_WORD[a.state]);
</script>

<Card icon={ServerOutline} title="Where it runs" verdict={where.rollup} padded={false} class="min-w-0 {className}">
	<div class="wh" data-where>
		<ul class="wl" class:wl--build={hasBuild}>
			{#each list as a (a.app)}
				<li class="wi" data-where-app={a.app} data-where-state={a.state}>
					<div class="wm tap-zone hover:bg-hover">
						<span class="wm-mark" data-where-mark={a.mark}><FilmMark mark={a.mark} recovered={a.recovered} label={wordOf(a)} /></span>
						<span class="wm-glyph"><AppGlyph name={a.app} size={20} /></span>
						<a href="/apps/{a.app}" class="tap-link t-ui wm-name min-w-0 truncate text-fg" data-where-name>{a.app}</a>
						{#if hasBuild}<span class="t-code-sm wm-build whitespace-nowrap text-fg-muted" data-where-build>{a.build ?? ''}</span>{/if}
						<span class="wm-track"><ServiceTrack pills={a.pills} app={a.app} /></span>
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
	/* phone: one app = the name line (mark, glyph, name, build) and the strip under it, from the row's left edge (the strip needs the width) */
	.wm { position: relative; display: grid; grid-template-columns: 16px 20px minmax(0, 1fr) auto; column-gap: 12px; row-gap: 8px; align-items: center; grid-column: 1 / -1; padding: 12px 16px; min-height: 56px; width: 100%; text-align: left; }
	.wm-track { grid-column: 1 / -1; grid-row: 2; min-width: 0; display: flex; }
	.wm--fold { min-height: 56px; }
	.wm--fold .wm-agg { grid-column: 2 / -1; }
	.wm-mark { display: inline-flex; }
	@container (min-width: 640px) {
		/* the film's strip: every row's columns come from the list (subgrid), so all tracks start at one x and the strip fills the rest; the 4px edge tracks + the 12px gap are the card's 16px inset */
		.wl { grid-template-columns: 4px 16px 20px fit-content(26ch) minmax(0, 1fr) 4px; column-gap: 12px; }
		.wl--build { grid-template-columns: 4px 16px 20px fit-content(26ch) auto minmax(0, 1fr) 4px; }
		.wm { grid-template-columns: subgrid; padding: 0; row-gap: 0; }
		.wm > :first-child { grid-column: 2; }
		.wm-track { grid-column: auto; grid-row: auto; }
		.wm--fold .wm-agg { grid-column: 3 / -2; }
	}
</style>
