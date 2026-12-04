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
	 * connector column between consecutive ones, so a tier starts at one x on every row.
	 * Colour lives only on the marks, the env tags and the app glyph (FILM-BAR §5a): every word here is neutral ink.
	 * r5 (binding coordinator decisions R4A-1, R4A-3, R4-W, R4A-8, R4B-2): ONE state mark per row. There is no lead mark column: the app glyph
	 * leads and the stopping pill carries the row's mark. The row has a FIXED MEASURE: the state word sits in a column of at most 200px right
	 * after the last tier, never pinned to the card's right edge, so it stays beside its pill at 2560. A row's word that the banner's headline
	 * already says ("Failing in 3 apps") is not repeated, as its age already was not. The fold row leads with the card's own 16px outline icon
	 * (the folded set's rollup mark). On a phone each row is a `.tap-zone` whose one `.tap-link` is the name; pills and dots keep their drawing
	 * and carry a 44px slop above it.
	 */
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import { ServerOutline } from 'flowbite-svelte-icons';
	import { tierRank } from '$lib/view-models/sites-waves';
	import ServiceTrack from './ServiceTrack.svelte';
	import type { Where } from './where-model';

	let { where, bannerAge = '', bannerTitle = '', bare = false, waves = null, class: className = '' }: { where: Where; /** ?opt=better: the strip's waves per app per tier (stages-model); a tier not reached draws one hollow ring per wave, as the default strip does */ waves?: Record<string, Record<string, number>> | null; /** ?opt=better: the same rows and grammar as the strip under the page title, with no card, no hairlines and a 40px row pitch (a strip is not a card); the app glyph and name only when the change ships as more than one app */ bare?: boolean; /** the age the banner above already prints (failed / rollback headline): a row's age equal to it is not repeated */ bannerAge?: string; /** the banner's headline: a row's state word it starts with is not repeated */ bannerTitle?: string; class?: string } = $props();
	/** the banner's headline already says this word ("Failing in 3 apps · 4h" says Failing; "Held by …" says Held; "Rolled back automatically" says Rolled back) */
	const saidByBanner = (w: string): boolean => !!w && !!bannerTitle && (bannerTitle === w || bannerTitle.startsWith(w + ' ') || bannerTitle.startsWith(w + ' '));
	let showAll = $state(false);
	const list = $derived(showAll ? where.all : where.apps);
	const aggregates = $derived(showAll ? [] : where.aggregates);
	/* the build column exists only when some row prints a build (otherwise the page prints it once, in the header) */
	const hasBuild = $derived(list.some((a) => !!a.build));
	/* the shared tier columns: the union of the shown rows' tiers in tier order; each tier = one `auto` column, a fixed 40px join between consecutive ones */
	const tiers = $derived([...new Set(list.flatMap((a) => a.pills.map((p) => p.tier)))].sort((x, y) => tierRank(x, 0) - tierRank(y, 0)));
	const col0 = $derived(4 + (hasBuild ? 1 : 0));
	const tierCols = $derived(tiers.map((_, k) => (k ? '40px auto' : 'auto')).join(' '));
	const stateCol = $derived(col0 + Math.max(0, 2 * tiers.length - 1));
	/* 16 edge | 20 glyph + 12 | name | [build] | tiers with fixed 40px joins | the state word (<= 200, right after the last tier) | 1fr | 16 edge */
	const named = $derived(!bare || where.total > 1);
	const cols = $derived(`${bare ? '0px' : '16px'} ${named ? '32px fit-content(26ch)' : '0px 0px'}${hasBuild ? ' auto' : ''}${tierCols ? ' ' + tierCols : ''} fit-content(200px) minmax(0, 1fr) ${bare ? '0px' : '16px'}`);
</script>

{#snippet rows()}
	<div class="wh {bare ? 'min-w-0 ' + className : ''}" data-where data-where-bare={bare ? '' : undefined}>
		<ul class="wl" class:wl--build={hasBuild} class:wl--bare={bare} class:wl--solo={!named} style:--cols={cols} style:--sc={stateCol}>
			{#each list as a (a.app)}
				{@const said = saidByBanner(a.word)}
				<li class="wi" data-where-app={a.app} data-where-state={a.state} data-where-mark={a.mark}>
					<div class="wm tap-zone {bare ? '' : 'hover:bg-hover'}">
						{#if named}<span class="wm-glyph"><AppGlyph name={a.app} size={20} /></span>
						<a href="/apps/{a.app}" class="tap-link t-ui wm-name min-w-0 truncate text-fg {bare ? 'hover:underline' : ''}" data-where-name>{a.app}</a>{:else}<a href="/apps/{a.app}" class="tap-link sr-only" data-where-name>{a.app}</a>{/if}
						{#if hasBuild}<span class="t-code-sm wm-build whitespace-nowrap text-fg-muted" data-where-build>{a.build ?? ''}</span>{/if}
						<span class="wm-track"><ServiceTrack pills={a.pills} app={a.app} {tiers} {col0} waves={waves?.[a.app] ?? null} /></span>
						<span class="wm-state" data-where-state-word={said ? '' : a.word}>{#if !said}<span class="t-ui-sm text-fg-muted">{a.word}</span>{/if}{#if a.age && a.age !== bannerAge}<span class="t-meta tabular-nums text-fg-subtle" data-where-age>{said ? '' : ' '}{a.age}</span>{/if}</span>
					</div>
				</li>
			{/each}
			{#each aggregates as g (g.key)}
				<li class="wi" data-where-aggregate={g.key} data-where-count={g.count}>
					<button type="button" class="wm wm--fold t-ui text-fg hover:bg-hover" onclick={() => (showAll = true)} aria-expanded={showAll} data-where-more>
						<span class="wm-glyph wm-fold-icon" aria-hidden="true"><ServerOutline class="h-4 w-4" /></span>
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
{/snippet}
{#if bare}{@render rows()}{:else}
<Card icon={ServerOutline} title="Where it runs" verdict={where.rollup} padded={false} class="min-w-0 {className}">{@render rows()}</Card>
{/if}

<style>
	.wh { container-type: inline-size; }
	.wl { display: grid; grid-template-columns: minmax(0, 1fr); }
	/* r5 (M1): the row pitch is 48 (the film's list row): the hairline is an inset shadow, not a border, so it adds no pixel */
	.wi { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; box-shadow: inset 0 1px 0 var(--k-line-subtle); }
	.wi:first-child { box-shadow: none; }
	/* phone: line 1 = glyph, name, the state word (right); line 2 = the strip (and, when the app's build differs, its build above it) */
	.wm { position: relative; display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; column-gap: 12px; row-gap: 8px; align-items: center; grid-column: 1 / -1; padding: 12px 16px; min-height: 48px; width: 100%; text-align: left; }
	.wm-glyph { grid-column: 1; grid-row: 1; display: inline-flex; }
	.wm-fold-icon { width: 20px; justify-content: center; color: var(--k-fg-muted); }
	.wm-name { grid-column: 2; grid-row: 1; }
	.wm-state { grid-column: 3; grid-row: 1; justify-self: end; white-space: nowrap; }
	.wm-build { grid-column: 1 / -1; grid-row: 2; }
	.wm-track { grid-column: 1 / -1; grid-row: 2; min-width: 0; display: flex; }
	/* a pill or dot is a link of its own, above the row's whole-row link (the name's .tap-link overlay) */
	.wm-track :global(a) { z-index: 1; }
	.wl--build .wm-track { grid-row: 3; }
	.wm--fold { min-height: 48px; }
	/* ?opt=better: the strip unboxed: no hairline, no edge padding; a solo app has no name line, so its strip leads and the state word follows */
	.wl--bare .wi { box-shadow: none; }
	.wl--bare .wm { padding: 4px 0; }
	.wl--solo .wm-track { grid-row: 1; }
	.wl--solo .wm-state { grid-column: 1 / -1; grid-row: 2; justify-self: start; }
	.wm--fold .wm-agg { grid-column: 2 / -1; grid-row: 1; }
	@container (min-width: 640px) {
		.wl { grid-template-columns: var(--cols); column-gap: 0; }
		.wm { grid-template-columns: subgrid; padding: 0; row-gap: 0; column-gap: 0; }
		.wm-glyph { grid-column: 2; }
		.wm-name { grid-column: 3; margin-right: 12px; }
		.wm-build { grid-column: 4; grid-row: 1; padding-right: 12px; }
		.wm-track { display: contents; }
		.wl--build .wm-track { grid-row: auto; }
		.wm-state { grid-column: var(--sc); justify-self: start; padding-left: 16px; }
		.wm--fold .wm-agg { grid-column: 3 / -2; }
		/* row pitch 40 (the pill is 28) */
		.wl--bare .wm { min-height: 40px; padding: 0; }
		.wl--bare .wm--fold { min-height: 40px; }
		.wl--solo .wm-state { grid-column: var(--sc); grid-row: 1; justify-self: start; }
	}
</style>
