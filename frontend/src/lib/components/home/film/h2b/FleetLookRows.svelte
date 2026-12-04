<svelte:options runes={true} />

<script lang="ts">
	/**
	 * FLEET, THE FEW THAT NEED A LOOK (exp/home-h2, under h2a / h2b's summary). At most three one-line rows (fleet-summary.ts `lookRows`):
	 * mark · app · env tag ……… the one word. Then "View all" to the full list. Every word neutral; hue on the mark and the tag (§5a).
	 * Builds as h2's Fleet rows print them (home-film.ts fleetBuilds: an app that is also an ask names its build on both rows).
	 */
	import Chip from '$lib/components/Chip.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import FilmMark from '../FilmMark.svelte';
	import type { FleetTrouble } from '$lib/components/new/home-page';
	let { rows, builds = {}, all, allHref = '/rollouts', words = true, more = 0, moreHref = '/rollouts' }: { rows: FleetTrouble[]; /** the rows of the state the card's count names that this list does not draw: a tappable "+N more" row */ more?: number; moreHref?: string; builds?: Record<string, string>; all: string; allHref?: string; /** false where a count above already says the state (h2b, AD r1: each fact once): name, badge and mark only */ words?: boolean } = $props();
	const label = (tier: string, place: string) => (!place ? tier : /^(\d+ of )?\d+ regions?$/.test(place) ? tier : `${tier}-${place}`);
</script>

{#if rows.length}
	<ul class="m-0 list-none p-0 fl" data-fleet-look>
		{#each rows as t (t.key)}
			<li class="fl-row tap-zone" data-fleet-row="look" data-truth-app={t.app}>
				<FilmMark mark={t.mark} recovered={t.mark === 'failed' && t.recovered} />
				<a href={t.href} class="tap-link fl-app">{t.app}</a>
				{#if t.places[0]}<Chip role="env" theme={envTheme(t.places[0].tier)} label={label(t.places[0].tier, t.places[0].place)} wide />{/if}
				{#if builds[t.key]}<span class="fl-build" data-fleet-build>{builds[t.key]}</span>{/if}
				{#if words}<span class="fl-word" data-fleet-word>{t.word}</span>{/if}
			</li>
		{/each}
		{#if more > 0}<li class="fl-more"><a href={moreHref} class="t-meta" data-fleet-more>+{more} more ›</a></li>{/if}
	</ul>
{/if}
<a href={allHref} class="fl-all t-meta" data-fleet-all>{all}</a>

<style>
	.fl { border-top: 1px solid var(--k-line); }
	.fl-row { position: relative; display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 6px 16px; border-top: 1px solid var(--k-line-subtle); }
	.fl-row:first-child { border-top: 0; }
	.fl-row:hover { background: var(--k-hover); }
	.fl-app { font-size: 14px; font-weight: 500; color: var(--k-fg); white-space: nowrap; }
	.fl-build { font-family: var(--font-mono, ui-monospace, monospace); font-size: 12px; color: var(--k-fg-muted); white-space: nowrap; }
	.fl-word { margin-left: auto; padding-left: 8px; font-size: 12px; font-weight: 500; color: var(--k-fg-muted); text-align: right; }
	.fl-more { border-top: 1px solid var(--k-line-subtle); }
	.fl-more a { display: flex; align-items: center; min-height: 44px; padding: 0 16px; color: var(--k-fg-subtle); }
	.fl-more a:hover { color: var(--k-fg); }
	.fl-all { margin-top: auto; display: flex; align-items: center; min-height: 44px; padding: 0 16px; border-top: 1px solid var(--k-line-subtle); color: var(--k-fg-subtle); }
	.fl-all:hover { color: var(--k-fg); }
</style>
