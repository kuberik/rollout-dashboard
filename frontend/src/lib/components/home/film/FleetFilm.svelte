<svelte:options runes={true} />

<script lang="ts">
	/**
	 * FLEET, FILM ROWS (exp/home-film). Role: Home's fluid side column, "is anything wrong elsewhere, and what just shipped" (main's Fleet
	 * card, which Luka kept). Same model as FleetCard (home-page.ts `fleet`, unit-tested), drawn in the film's row grammar: 44 tall, one line,
	 * mark at +16, app 14/500 (no glyph: the column is the quiet one; glyphs belong to your work), tier tag, then the neutral state word hard right (FILM-BAR §2/§5a: hue only on the mark, tag, glyph).
	 * Why not FleetCard: its words take danger ink and its rows are 40 with a wave prefix in muted ink; this take spends the film's row and
	 * keeps every word neutral. `showDeploys={false}` folds Recent deploys to one link row (h2/h3: the column then ends with the main one). `limit` folds the tail into "N more ›" so the column ends near the main column (no empty block).
	 */
	import { GridOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import FilmMark from './FilmMark.svelte';
	import type { FleetTrouble, FleetDeploy } from '$lib/components/new/home-page';
	import type { Mark } from './home-film';
	import { STATE_WORD } from '$lib/view-models/app-state-word';

	let { trouble, deploys, limit = 12, deployLimit = 3, showDeploys = true, title = 'Fleet', builds = {} }: { /** row key -> build, for a row whose app is also an ask on another build (home-film.ts fleetBuilds) */ builds?: Record<string, string>; trouble: FleetTrouble[]; deploys: FleetDeploy[]; limit?: number; deployLimit?: number; showDeploys?: boolean; title?: string } = $props();
	const label = (tier: string, place: string) => (!place ? tier : /^(\d+ of )?\d+ regions?$/.test(place) ? place.replace(/ (regions?)$/, ` ${tier} $1`) : `${tier}-${place}`);
	const markOf = (t: FleetTrouble): Mark => (t.mark === 'approval' ? 'approval' : t.mark);
	const shown = $derived(trouble.slice(0, limit));
	const rest = $derived(trouble.length - shown.length);
	const failing = $derived(trouble.filter((t) => t.mark === 'failed' && !t.recovered).length);
	/* held and paused counted apart, each the rows it labels (AD r1: "5 held" over 4 Held rows and 1 Paused) */
	const held = $derived(trouble.filter((t) => (t.mark === 'held' && t.word !== 'Paused') || t.mark === 'approval').length);
	const paused = $derived(trouble.filter((t) => t.word === 'Paused').length);
	const moving = $derived(trouble.filter((t) => t.mark === 'deploying' || t.mark === 'checking').length);
	const rollupText = $derived([failing ? `${failing} failing` : '', held ? `${held} held` : '', paused ? `${paused} ${STATE_WORD.paused.toLowerCase()}` : '', moving ? `${moving} moving` : ''].filter(Boolean).join(' · '));
</script>

<Card icon={GridOutline} {title} padded={false} class="fleet-film">
	{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle" data-fleet-rollup>{rollupText || 'All healthy'}</span>{/snippet}
	<div data-fleet>
		{#if !trouble.length}
			<p class="ff-row ff-calm m-0" data-fleet-calm><FilmMark mark="done" /><span class="ff-app">All healthy elsewhere</span></p>
		{:else}
			<ul class="m-0 list-none p-0" data-fleet-trouble>
				{#each shown as t (t.key)}
					<li class="ff-row tap-zone" data-fleet-row="trouble" data-truth-app={t.app}>
						<FilmMark mark={markOf(t)} recovered={t.mark === 'failed' && t.recovered} />
						<a href={t.href} class="tap-link ff-app">{t.app}</a>
						<span class="ff-tags">{#each t.places as p, pi (p.tier + p.place + '#' + pi)}<Chip role="env" theme={envTheme(p.tier)} label={t.wave ? p.tier : label(p.tier, p.place)} wide />{/each}</span>
						{#if builds[t.key]}<span class="ff-build" data-fleet-build>{builds[t.key]}</span>{/if}
						<span class="ff-word" data-fleet-word>{t.wave ? `Wave ${t.wave.n} of ${t.wave.m} · ` : ''}{t.word}</span>
					</li>
				{/each}
			</ul>
			{#if rest > 0}<a href="/rollouts" class="ff-more t-meta" data-fleet-more>{rest} more on Rollouts ›</a>{/if}
		{/if}
		{#if !showDeploys && deploys.length}<a href="/activity" class="ff-more ff-deploys-link t-meta" data-fleet-deploys-link>Recent deploys ›</a>{/if}
		{#if showDeploys && deploys.length}
			<div class="ff-sub t-meta">Recent deploys</div>
			<ul class="m-0 list-none p-0" data-fleet-deploys>
				{#each deploys.slice(0, deployLimit) as d (d.key)}
					<li class="ff-row tap-zone" data-fleet-row="deploy" data-truth-app={d.app}>
						<FilmMark mark={d.failing ? 'failed' : 'done'} recovered={d.recovered} />
						<a href={d.href} class="tap-link ff-app">{d.app}</a>
						<span class="ff-tags"><Chip role="env" theme={envTheme(d.tier)} label={label(d.tier, d.place)} wide /></span>
						<span class="ff-word ff-age">{d.age}</span>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</Card>

<style>
	.ff-row { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; min-height: 44px; padding: 6px 16px; border-top: 1px solid var(--k-line-subtle); }
	ul > .ff-row:first-child { border-top: 0; }
	.ff-row:hover { background: var(--k-hover); }
	.ff-calm:hover { background: none; }
	.ff-app { font-size: 14px; font-weight: 500; color: var(--k-fg); white-space: nowrap; }
	.ff-build { font-family: var(--font-mono, ui-monospace, monospace); font-size: 12px; color: var(--k-fg-muted); white-space: nowrap; }
	.ff-tags { display: inline-flex; gap: 4px; flex: none; }
	.ff-word { margin-left: auto; padding-left: 8px; white-space: nowrap; font-size: 12px; font-weight: 500; color: var(--k-fg-muted); text-align: right; }
	.ff-age { color: var(--k-fg-subtle); font-weight: 400; font-variant-numeric: tabular-nums; }
	.ff-sub { padding: 16px 16px 8px; border-top: 1px solid var(--k-line); color: var(--k-fg-subtle); }
	.ff-sub + ul > .ff-row:first-child { border-top: 0; }
	.ff-more { display: flex; align-items: center; min-height: 40px; padding: 0 16px 0 40px; border-top: 1px solid var(--k-line-subtle); color: var(--k-fg-subtle); }
	.ff-more:hover { color: var(--k-fg); }
</style>
