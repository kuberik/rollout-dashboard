<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R5 TILE (rollouts r5 "Views", Cards view). Role: ONE rollout as a card in a fluid grid, for finding by look.
	 * Why not AppCard/PipelineCard: those draw one app's whole pipeline; this is one rollout (app x env x place) at a glance.
	 * Proportions: Vercel's project card in film chrome (radius 8, 1px line, no shadow, no tint; a failing tile is told by its mark alone).
	 *   header  name 14/600 . env tag (film Chip) . region 13 muted      (no glyph: the film has one blue, AppGlyph is multi-hue)
	 *   body    mark + state word 12/500 . version mono 13 muted
	 *   footer  "N deploys . 7 days" (words, no chart) . age
	 */
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import { envTheme } from '../rollout-view';
	import { truthAttrs } from '../data';
	import { wordText, type DirItem } from './dir-model';

	let { item }: { item: DirItem } = $props();
	const word = $derived(wordText(item.word));
	/* the 7-day deploy count as words (FILM-BAR: no default charts; a spark per tile was a chart x N) */
	const deploys = $derived(item.spark.slice(-7).reduce((n, c) => n + c, 0));
	const attrs = $derived(item.src.kind === 'active' ? truthAttrs(item.src.row.row) : { 'data-truth-state': 'healthy', 'data-truth-group': 'rest' });
</script>

<li class="t tap-zone" data-r5-tile data-key={item.key} data-state={item.state} data-truth-kind="rollout" data-truth-app={item.name} data-truth-href={item.href} {...attrs}>
	<div class="h">
		<a href={item.href} class="tap-link nm" aria-label="{item.name}, {item.tier}{item.place ? ` ${item.place}` : ''}, {word}">{item.name}</a>
		<span class="ev"><Chip role="env" theme={envTheme(item.tier)} label={item.tier} wide />{#if item.place}<span class="pl">{item.place}</span>{/if}</span>
	</div>
	<div class="b">
		<span class="mk">{#if item.mark === 'done'}<FilmMark mark="done" />{:else if item.mark === 'rolledback'}<FilmMark mark="back" />{:else}<StatusMark state={item.mark} recovered={item.recovered} />{/if}</span>
		<span class="wd" data-state-word title={word}>{word}</span>
		{#if item.version}<span class="vr">{item.version}</span>{/if}
	</div>
	<div class="f"><span class="dp" data-deploys-7d>{deploys} deploy{deploys === 1 ? '' : 's'} · 7 days</span><span class="ag">{item.age}</span></div>
</li>

<style>
	.t { position: relative; display: flex; flex-direction: column; gap: 12px; padding: 16px; min-width: 0; border: 1px solid var(--k-line); border-radius: 8px; background: var(--k-surface); }
	.t:hover { background: var(--k-hover); }
	.h { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
	.nm { font-size: 14px; line-height: 20px; font-weight: 600; letter-spacing: -0.004em; color: var(--k-fg); overflow-wrap: anywhere; border-radius: 4px; justify-self: start; }
	.nm:hover { text-decoration: underline; text-underline-offset: 2px; }
	.nm:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
	.ev { display: flex; align-items: center; gap: 8px; min-width: 0; flex-wrap: wrap; }
	.pl { font-size: 13px; line-height: 20px; color: var(--k-fg-muted); overflow-wrap: anywhere; }
	.b { display: flex; align-items: center; gap: 8px; min-width: 0; }
	.mk { display: inline-grid; flex: none; }
	.wd { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg); }
	.dp { font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.vr { margin-left: auto; font-family: var(--font-mono, ui-monospace, monospace); font-size: 13px; line-height: 20px; color: var(--k-fg-muted); white-space: nowrap; }
	.f { display: flex; align-items: center; justify-content: space-between; gap: 8px; border-top: 1px solid var(--k-line-subtle); padding-top: 12px; margin-top: auto; }
	.ag { font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; white-space: nowrap; }
</style>
