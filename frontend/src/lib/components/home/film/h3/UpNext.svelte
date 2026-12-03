<svelte:options runes={true} />

<script lang="ts">
	/**
	 * UP NEXT (exp/home-h3). Role: "what is about to happen without me touching anything?" At most `cap` rows of 48, one line each, then "+N more".
	 * Reference: the Your changes card (Card, 47 header, ChangeLine's 48 row, glyph 20, env Chip, FilmMark), with a right-aligned countdown.
	 * New by design: only the countdown cell (Countdown.svelte); no existing component counts time. Model: up-next.ts (tested).
	 * Same size at 10 or 1,000 deploys: cap rows, a rollup, nothing per deploy. Empty is a designed row, never a blank card.
	 */
	import { ClockOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import type { HomeState } from '$lib/components/new/data';
	import FilmMark from '../FilmMark.svelte';
	import type { HomeFilm } from '../home-film';
	import Countdown from './Countdown.svelte';
	import { collectUpNext } from './up-next';
	let { hs, F, cap = 4 }: { hs: HomeState; F: HomeFilm; cap?: number } = $props();
	const U = $derived(collectUpNext(hs, F, cap));
	const total = $derived(U.rows.length + U.more);
</script>

<Card icon={ClockOutline} title="Up next" padded={false} id="up-next">
	{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle">{total ? `${total} coming` : 'Nothing scheduled'}</span>{/snippet}
	{#if U.rows.length}
		<ul class="m-0 list-none p-0" data-up-next>
			{#each U.rows as r (r.key)}
				<li class="un tap-zone" data-up-next-row={r.kind} title={r.name ?? undefined}>
					<FilmMark mark={r.mark} />
					<span class="un-glyph"><AppGlyph name={r.app} size={20} /></span>
					<a href={r.href} class="tap-link un-app">{r.app}</a>
					<span class="un-env"><Chip role="env" theme={envTheme(r.tier)} label={r.tier} wide /></span>
					<span class="un-word">{r.word}{#if r.held}{' · '}{r.held} held{/if}</span>
					<span class="un-clock"><Countdown at={r.at} dir={r.dir} /></span>
				</li>
			{/each}
		</ul>
		{#if U.more}<a href="/rollouts" class="un-more t-meta" data-up-next-more>+{U.more} more ›</a>{/if}
	{:else}
		<p class="un-calm"><FilmMark mark="notreached" /><span>Nothing coming up</span></p>
	{/if}
</Card>

<style>
	.un { position: relative; display: grid; grid-template-columns: 16px 20px minmax(0, auto) auto minmax(0, 1fr) auto; align-items: center; column-gap: 12px; height: 48px; padding: 0 16px; border-top: 1px solid var(--k-line-subtle); }
	.un:first-child { border-top: 0; }
	.un:hover { background: var(--k-hover); }
	.un-app { font-size: 14px; font-weight: 500; color: var(--k-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.un-env { position: relative; z-index: 1; display: inline-flex; }
	.un-glyph { display: inline-flex; }
	.un-word { font-size: 13px; color: var(--k-fg-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
	.un-clock { text-align: right; }
	.un-more { display: flex; align-items: center; min-height: 40px; padding: 0 16px 0 48px; border-top: 1px solid var(--k-line-subtle); color: var(--k-fg-subtle); }
	.un-more:hover { color: var(--k-fg); }
	.un-calm { display: flex; align-items: center; gap: 12px; min-height: 48px; margin: 0; padding: 0 16px; font-size: 14px; font-weight: 500; color: var(--k-fg-muted); }
	/* a phone: no glyph (the name carries identity); the name gives way first, the env tag, word and countdown keep their place on the one line */
	@media (max-width: 639.98px) {
		.un { column-gap: 8px; padding: 0 12px; grid-template-columns: 16px minmax(max-content, 1fr) auto minmax(0, auto) auto; }
		.un-glyph { display: none; }
		.un-word { max-width: 120px; }
	}
</style>
