<svelte:options runes={true} />

<script lang="ts">
	/**
	 * UP NEXT (exp/home-h3). Role: "what is about to happen without me touching anything?" At most `cap` rows of 48, one line each, then "+N more".
	 * Reference: the Your changes card (Card, 47 header, ChangeLine's 48 row, glyph 20, env Chip, FilmMark), with a right-aligned countdown.
	 * New by design: only the countdown cell (Countdown.svelte); no existing component counts time. Model: up-next.ts (tested).
	 * Same size at 10 or 1,000 deploys: cap rows, a rollup, nothing per deploy. Empty is a designed row, never a blank card.
	 */
	import { ClockOutline } from 'flowbite-svelte-icons';
	import { gateMark } from '$lib/components/GateRecord.svelte';
	import { NOW } from '$lib/components/home/sketch/home-data';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import type { HomeState } from '$lib/components/new/data';
	import FilmMark from '../FilmMark.svelte';
	import type { HomeFilm } from '../home-film';
	import SkeletonBar from '$lib/components/skeleton/SkeletonBar.svelte';
	import { schedulesLoading } from '../loading';
	import Countdown from './Countdown.svelte';
	import { collectUpNext, upcoming } from './up-next';
	let { hs, F, cap = 4, drawn = null, only = null }: { hs: HomeState; F: HomeFilm; cap?: number; /** h3a r4: the app Now moving draws; its next wave is on the canvas tiles, so that row is not repeated here */ drawn?: string | null;
		/** ?next=windows: deploy windows only ("Deploy windows"), each row the window, its env, what waits behind it and when it opens */ only?: 'window' | null } = $props();
	/* ONE 1 s tick: a countdown that reaches 0 drops its row, the rollup follows (never "in 0s" or "Now" lingering) */
	let tick = $state(NOW.getTime());
	$effect(() => { tick = NOW.getTime(); const id = setInterval(() => { tick = NOW.getTime(); }, 1000); return () => clearInterval(id); });
	const all = $derived(collectUpNext(hs, F, 1000, only).rows.filter((r) => !(drawn && r.kind === 'wave' && r.app === drawn)));
	const live = $derived(upcoming(all, tick));
	const U = $derived({ rows: live.slice(0, cap), more: Math.max(0, live.length - cap) });
	/** a deploy window's icon: the one the Gates tab draws for a schedule gate (GateRecord gateMark: calendar), neutral ink */
	const WindowMark = gateMark({ kind: 'schedule', clears: 'clock', pending: false } as never);
	/* the schedules (windows) arrive after the fleet: until then no count, no "Nothing scheduled" */
	const loading = $derived(schedulesLoading());
	/* r4 density: the rollup counts only when rows are capped ("6 coming" over four rows); two rows need no "2 coming" */
	const total = $derived(U.rows.length + U.more);
</script>

<Card icon={ClockOutline} title={only === 'window' ? 'Deploy windows' : 'Up next'} padded={false} id="up-next">
	{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle">{#if loading}<SkeletonBar width="w-20" height="h-3" inline />{:else}{U.more ? (only === 'window' ? `${total} windows` : `${total} coming`) : ''}{/if}</span>{/snippet}
	{#if U.rows.length}
		<div class="un-box"><ul class="un-list m-0 list-none p-0" data-up-next>
			{#each U.rows as r (r.key)}
				<li class="un tap-zone" data-up-next-row={r.kind} title={r.name ?? undefined}>
					<FilmMark mark={r.mark} />
					<span class="un-glyph">{#if r.kind !== 'window'}<AppGlyph name={r.app} size={20} />{:else}<WindowMark class="h-5 w-5 text-fg-muted" aria-hidden="true" data-window-icon />{/if}</span>
					<a href={r.href} class="tap-link un-app" title={r.app}>{r.app}</a>
					<span class="un-env">{#if r.tier}<Chip role="env" theme={envTheme(r.tier)} label={r.tier} wide />{/if}</span>
					<span class="un-word" title={only === 'window' && r.held ? `${r.held} ${r.held === 1 ? 'build' : 'builds'} held behind this window` : undefined}>{#if only === 'window'}{#if r.held}{r.held} waiting<span class="un-opens"> · opens</span>{:else}Opens{/if}{:else}{r.word}{/if}</span>
					<span class="un-clock"><Countdown at={r.at} dir={r.dir} /></span>
				</li>
			{/each}
			<!-- r5: no extra placeholder row under rows that are already drawn: it only ever shrank the card after first paint -->
		</ul></div>
		{#if U.more}{#if only === 'window'}<a href="/fleet" class="un-more t-meta" data-up-next-more>All deploy windows on Fleet ›</a>{:else}<a href="/rollouts" class="un-more t-meta" data-up-next-more>+{U.more} more ›</a>{/if}{/if}
	{:else if loading}
		<ul class="m-0 list-none p-0" aria-hidden="true" data-up-next-loading><li class="un-sk"><SkeletonBar width="w-4" height="h-4" /><SkeletonBar width="w-48" height="h-3.5" /></li></ul>
	{:else}
		<p class="un-end t-meta" data-up-next-end>{only === 'window' ? 'No window holds anything' : 'Nothing scheduled'}</p>
	{/if}
</Card>

<style>
	/* ONE grid on the list: every row is a subgrid of it, so name / tag / event / clock line up across rows (4px pad tracks + 12px gap = the 16px card gutter) */
	.un-box { container-type: inline-size; }
	.un-list { display: grid; grid-template-columns: 4px 16px 20px max-content auto minmax(0, 1fr) auto 4px; column-gap: 12px; }
	.un { position: relative; display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; height: 48px; border-top: 1px solid var(--k-line-subtle); }
	.un > :global(.fm) { grid-column: 2; }
	.un-sk { display: flex; align-items: center; gap: 12px; height: 48px; padding: 0 16px; }
	.un:first-child { border-top: 0; }
	.un:hover { background: var(--k-hover); }
	.un-app { font-size: 14px; font-weight: 500; color: var(--k-fg); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.un-env { position: relative; z-index: 1; display: inline-flex; }
	.un-glyph { display: inline-flex; }
	.un-word { font-size: 13px; color: var(--k-fg-muted); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.un-clock { display: flex; justify-content: flex-end; align-items: center; line-height: 16px; }
	.un-ph { pointer-events: none; }
	.un-ph > :nth-child(1) { grid-column: 2; }
	.un-ph > :nth-child(3) { grid-column: 4 / 7; }
	.un-more { display: flex; align-items: center; min-height: 44px; padding: 0 16px; border-top: 1px solid var(--k-line-subtle); color: var(--k-fg-subtle); }
	.un-more:hover { color: var(--k-fg); }
	.un-end { margin: 0; display: flex; align-items: center; min-height: 40px; padding: 0 16px 0 48px; border-top: 1px solid var(--k-line-subtle); color: var(--k-fg-subtle); }
	/* the side column at 1280/1440 (~430-450): gaps close to 8 and the name truncates first, so the env tag keeps its column at every
	   desktop width (AD h3c r4: the row lost WHERE at the widths people use). */
	@container (max-width: 519.98px) {
		/* edge tracks 8 + the 8 gap keep the 16 card gutter */
		.un-list { grid-template-columns: 8px 16px 20px minmax(0, 1fr) max-content auto auto 8px; column-gap: 8px; }
		.un-word { font-size: 12px; }
	}
	/* a phone card: one 48px line, the env chip drops (the mark and the word say it); the glyph stays (identity: glyph + name everywhere) */
	@container (max-width: 379.98px) {
		.un-list { grid-template-columns: 8px 16px 20px minmax(0, 1fr) auto auto 8px; }
		.un-env { display: none; }
		/* a phone card: "3 waiting" + the countdown say it; the window keeps its name */
		.un-opens { display: none; }
		.un-ph > :nth-child(3) { grid-column: 4 / 7; }
	}
</style>
