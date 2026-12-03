<script lang="ts">
	/**
	 * change-page-why (`?opt=why`, 2026-12-03, round 2) — "WHERE IT RUNS", the change page's focal card, at the page's full body width.
	 * ROLE: the answer to "where is my change now, and what holds it?" and, for the engineer on call, "where else does it run?": every app the
	 * change ships as, each drawn as ONE row, in one card (CHANGE-PAGE-WHY.md).
	 * WHY NOT AppBuilds: that ledger is keyed by BUILD for one app; a change is keyed by APP (the build that carries it in each app).
	 * REFERENCES: the card is Card + 47px header + ONE rollup (Home's lists); the row borrows RolloutGrid's (glyph, name, mono build) and
	 * its track is the film's environment strip (ServiceTrack: StopTrack's pill and FilmMark, several places per tier). Rows share column
	 * tracks through CSS subgrid, so every track starts at one x and nothing is pushed to the far right. Under an app, only the places that
	 * need a person get the film's place row (mark, env Chip, word · age), and only when the change ships as at most 3 apps.
	 * NEW BY DESIGN: the aggregate row ("2 more checking", "30 apps · Deployed everywhere"), because no list here has to stay the same size
	 * for 4 services and for 40 (FILM-BAR §5c); it borrows the app row's 56px and its mark column.
	 * Colour lives only on the marks, the env tags and the app glyph (FILM-BAR §5a): every word here is neutral ink.
	 */
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import { ServerOutline } from 'flowbite-svelte-icons';
	import { envTheme } from '../rollout-view';
	import { STATE_WORD } from '$lib/view-models/app-state-word';
	import ServiceTrack from './ServiceTrack.svelte';
	import type { Where, WhereApp } from './where-model';

	let { where, class: className = '' }: { where: Where; class?: string } = $props();
	let showAll = $state(false);
	const list = $derived(showAll ? where.all : where.apps);
	const aggregates = $derived(showAll ? [] : where.aggregates);
	const folded = $derived(where.aggregates.length > 0);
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
					{#if a.rows.length}
						<ul class="wp-list">
							{#each a.rows as r (r.key)}
								<li class="wp {r.href ? 'tap-zone hover:bg-hover' : ''}" data-where-row={r.chip} data-where-word={r.word}>
									<span data-where-mark={r.mark}><FilmMark mark={r.mark} recovered={r.recovered} /></span>
									{#if r.href}<a href={r.href} class="tap-link flex min-w-0 items-center" aria-label="{a.app} in {r.chip}"><Chip role="env" theme={envTheme(r.tier)} label={r.chip} wide /></a>
									{:else}<Chip role="env" theme={envTheme(r.tier)} label={r.chip} />{/if}
									<span class="dot-list min-w-0"><span class="dot-list-row flex items-center">
										<span class="t-ui-sm text-fg">{r.word}</span>
										{#if r.age}<span class="t-meta tabular-nums text-fg-subtle">{r.age}</span>{/if}
									</span></span>
								</li>
							{/each}
						</ul>
					{/if}
				</li>
			{/each}
			{#each aggregates as g (g.key)}
				{#if g.kind === 'more'}
				<li class="wi wi-more">
					<button type="button" class="wa-more wa-more--n tap-zone t-ui text-fg hover:bg-hover" onclick={() => (showAll = true)} aria-expanded={showAll} data-where-more data-where-count={g.count}>
						<span class="wm-mark"><FilmMark mark={g.mark} recovered={g.recovered} /></span><span>{g.text}</span>
					</button>
				</li>
				{:else}
				<li class="wi" data-where-aggregate={g.key} data-where-count={g.count}>
					<div class="wm wm--agg">
						<span class="wm-mark"><FilmMark mark={g.mark} recovered={g.recovered} /></span>
						<span class="t-ui wm-agg text-fg">{g.text}</span>
					</div>
				</li>
				{/if}
			{/each}
			{#if folded && (showAll || !where.aggregates.some((g) => g.kind === 'more'))}
				<li class="wi wi-more">
					<button type="button" class="wa-more t-ui-sm text-fg-muted hover:bg-hover" onclick={() => (showAll = !showAll)} aria-expanded={showAll} data-where-more>
						{showAll ? 'Show fewer' : 'Show every app'}
					</button>
				</li>
			{/if}
		</ul>
	</div>
</Card>

<style>
	.wh { container-type: inline-size; }
	.wl { display: grid; grid-template-columns: minmax(0, 1fr); }
	.wi { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; border-top: 1px solid var(--k-line-subtle); }
	.wi:first-child { border-top: 0; }
	/* phone: one app = the name line (mark, glyph, name, build) and the strip under it, from the row's left edge (the strip needs the width) */
	.wm { position: relative; display: grid; grid-template-columns: 16px 20px minmax(0, 1fr) auto; column-gap: 12px; row-gap: 8px; align-items: center; grid-column: 1 / -1; padding: 12px 16px; min-height: 56px; }
	.wm-track { grid-column: 1 / -1; grid-row: 2; min-width: 0; }
	.wm--agg .wm-agg { grid-column: 2 / -1; }
	.wm-mark { display: inline-flex; }
	.wp-list { grid-column: 1 / -1; padding: 0 0 8px; }
	.wp { position: relative; display: grid; grid-template-columns: 16px auto minmax(0, 1fr); column-gap: 12px; align-items: center; min-height: 44px; padding: 0 16px 0 44px; }
	.wa-more { display: flex; align-items: center; width: 100%; min-height: 44px; padding: 0 16px 0 44px; text-align: left; grid-column: 1 / -1; }
	.wi-more { grid-template-columns: minmax(0, 1fr); }
	.wa-more--n { gap: 12px; padding-left: 16px; }
	@container (min-width: 640px) {
		/* the film's strip: every row's columns come from the list (subgrid), so all tracks start at one x; the 4px edge tracks + the 12px gap are the card's 16px inset */
		.wl { grid-template-columns: 4px 16px 20px fit-content(26ch) minmax(0, 1fr) 4px; column-gap: 12px; }
		.wl--build { grid-template-columns: 4px 16px 20px fit-content(26ch) auto minmax(0, 1fr) 4px; }
		.wm { grid-template-columns: subgrid; padding: 0; min-height: 56px; row-gap: 0; }
		.wm > :first-child { grid-column: 2; }
		.wm-track { grid-column: auto; grid-row: auto; }
		.wm--agg .wm-agg { grid-column: 3 / -2; }
		.wp { min-height: 32px; padding-left: 44px; }
	}
</style>
