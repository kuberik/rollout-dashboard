<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGE LINE (exp/home-h2, ?opt=h2a|h2b|h2c). Role: one change of yours in flight on Home, in ONE calm line (Luka 2026-12-03: "your
	 * changes section looks a bit buggy cramming those environments in"):
	 *   glyph · title ……… meter · mark Where
	 * The meter is one segment per environment of the app (passed, at, ahead) in neutral ink, never labelled per row (hover a segment for
	 * its env); the state is the one mark, the place is one word. Hue only on the mark and the glyph (FILM-BAR §5a). Why not ChangeRow: its
	 * StopTrack draws every env as a stop with a pill (the cramming). Borrows Linear's project progress bar (segments, no labels) and the
	 * film's 48 one-line row. Model: home-film.ts `meterOf` (unit-tested).
	 */
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import FilmMark from '../FilmMark.svelte';
	import { meterOf, type TrackRow } from '../home-film';
	let { row }: { row: TrackRow } = $props();
	const M = $derived(meterOf(row.track));
	const where = $derived(M.where ? M.where[0].toUpperCase() + M.where.slice(1) : '');
	const said = $derived(`${row.mark === 'done' ? 'In' : row.word + ' ·'} ${M.where}`);
</script>

<li class="cl tap-zone" data-change-line data-truth-change={row.key}>
	<AppGlyph name={row.app} size={20} />
	<a href={row.href} class="tap-link cl-title" title="{row.ref} {row.title}">{row.title}</a>
	<span class="cl-meter" role="img" aria-label="{M.reached} of {M.total} environments" data-meter={M.segs.map((s) => s.kind).join(' ')}>
		{#each M.segs as s (s.tier)}<span class="seg seg--{s.kind}" title={s.tier}></span>{/each}
	</span>
	<span class="cl-where" title={said} data-change-where={M.where} data-change-word={row.word}><FilmMark mark={row.mark} recovered={row.recovered} label={said} /><span>{where}</span></span>
</li>

<style>
	.cl { position: relative; display: grid; grid-template-columns: 20px minmax(0, 1fr) 73px 96px; align-items: center; column-gap: 12px; min-height: 48px; padding: 8px 16px; border-top: 1px solid var(--k-line-subtle); }
	.cl:first-child { border-top: 0; }
	.cl:hover { background: var(--k-hover); }
	.cl-title { min-width: 0; font-size: 14px; font-weight: 500; color: var(--k-fg); overflow-wrap: anywhere; }
	.cl-meter { position: relative; z-index: 1; display: inline-flex; gap: 3px; justify-self: start; }
	.seg { width: 16px; height: 6px; border-radius: 2px; }
	.seg--passed { background: var(--k-fg-disabled); }
	.seg--at { background: var(--k-fg-muted); }
	.seg--ahead { box-shadow: inset 0 0 0 1px var(--k-line-strong); }
	.cl-where { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 500; color: var(--k-fg-muted); white-space: nowrap; }
	@media (max-width: 639.98px) {
		.cl { grid-template-columns: 20px minmax(0, 1fr) auto; row-gap: 6px; padding: 10px 16px; }
		.cl-meter { grid-column: 2; grid-row: 2; }
		.cl-where { grid-column: 3; grid-row: 2; justify-self: end; }
	}
</style>
