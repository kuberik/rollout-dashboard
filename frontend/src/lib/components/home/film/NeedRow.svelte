<svelte:options runes={true} />

<script lang="ts">
	/**
	 * NEED ROW (exp/home-film). Role: one ask on Home ("this needs YOU": a failure of your change, an approval you can give) as the
	 * film's one-line row (FILM-BAR §2: 48 tall, mark at +16, one line, hairline between rows). Track left to right:
	 *   mark · glyph · app · tier tag | the change (#ref + title) or the failing check | age · the one action
	 * The state is the mark and the action's verb (Approve / Roll back): no third spelling of it on a 48px line.
	 * Every word is neutral ink; hue is the mark, the tier tag and the glyph (§5a). The row is a `.tap-zone` to the rollout; the action
	 * button sits above the overlay. Why not AttentionCard: it is a 180px card with a lead and a fact line (two to four lines); the film
	 * has no second line. Borrows the History tab's 48px row and FleetCard's tap-zone. Model: home-film.ts `NeedRow`.
	 */
	import { UndoOutline } from 'flowbite-svelte-icons';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import ApproveButton from '$lib/components/new/ApproveButton.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import FilmMark from './FilmMark.svelte';
	import StopTrack from './StopTrack.svelte';
	import type { NeedRow } from './home-film';
	let { row, primary = false, track = false }: { row: NeedRow; /** the page's one filled button */ primary?: boolean; /** draw the change's stops instead of its title (H3) */ track?: boolean } = $props();
	const tag = $derived(row.place && !/regions?$/.test(row.place) ? `${row.tier}-${row.place}` : row.tier);
</script>

<li class="nr tap-zone" data-need-word={row.word} data-need-row data-truth-app={row.app} data-need-kind={row.failed ? 'failed' : 'approval'}>
	<FilmMark mark={row.mark} recovered={row.recovered} />
	<span class="nr-id">
		<AppGlyph name={row.app} size={20} />
		<a href={row.href} class="tap-link nr-app">{row.app}</a>
		<Chip role="env" theme={envTheme(row.tier)} label={tag} wide />
		{#if row.build}<span class="nr-build" data-need-build>{row.build}</span>{/if}
	</span>
	<span class="nr-fact">
		{#if track}<StopTrack track={row.track} />
		{:else if row.cause}<span class="nr-check">{row.cause}</span>
		{:else if row.title}{#if row.ref}<span class="nr-ref">{row.ref}</span>{/if}<span class="nr-title">{row.title}</span>{/if}
	</span>
	{#if row.age}<span class="nr-age">{row.age}</span>{/if}
	<span class="nr-act">
		{#if row.approve}<ApproveButton target={row.approve} fallbackHref={row.href} class="btn {primary ? 'btn-primary' : 'btn-secondary'} btn-sm max-sm:min-h-11" />
		{:else if row.rollbackHref}<a href={row.rollbackHref} class="btn btn-secondary btn-sm relative z-[1] max-sm:min-h-11" data-action="rollback"><UndoOutline class="h-4 w-4" aria-hidden="true" />Roll back</a>
		{:else}<a href={row.href} class="nav-link relative z-[1]">Open ›</a>{/if}
	</span>
</li>

<style>
	.nr { position: relative; display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 8px 16px; border-top: 1px solid var(--k-line-subtle); }
	.nr:first-child { border-top: 0; }
	.nr:hover { background: var(--k-hover); }
	.nr-id { display: inline-flex; align-items: center; gap: 8px; flex: none; }
	.nr-app { font-size: 14px; font-weight: 500; color: var(--k-fg); white-space: nowrap; }
	.nr-build { font-family: var(--font-mono, ui-monospace, monospace); font-size: 12px; color: var(--k-fg-muted); white-space: nowrap; }
	.nr-fact { flex: 1 1 auto; min-width: 0; display: inline-flex; align-items: baseline; gap: 8px; font-size: 13px; color: var(--k-fg-muted); }
	.nr-ref, .nr-check { font-family: var(--font-mono, ui-monospace, monospace); font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; }
	.nr-check { color: var(--k-fg-muted); }
	.nr-title { min-width: 0; }
	.nr-age { flex: none; font-size: 12px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.nr-act { flex: none; display: inline-flex; }
	@media (max-width: 639.98px) {
		.nr { flex-wrap: wrap; row-gap: 4px; column-gap: 8px; padding: 10px 16px; }
		.nr-id { flex: 1 1 auto; min-width: 0; }
		.nr-act { order: 2; }
		.nr-build { font-family: var(--font-mono, ui-monospace, monospace); font-size: 12px; color: var(--k-fg-muted); white-space: nowrap; }
	.nr-fact { order: 4; flex-basis: 100%; margin-left: 24px; }
		.nr-age { order: 3; }
	}
</style>
