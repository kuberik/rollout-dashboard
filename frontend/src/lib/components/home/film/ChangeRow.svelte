<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGE ROW (exp/home-film). Role: one change of yours in flight on Home, as the film's one-line row with the film environment strip
	 * at its right: "where is my PR, and what is it doing" (owner 2026-10-24: a developer sees which PR is where, not counts).
	 *   glyph · #ref · title | the change's stops (StopTrack, the state word inside the stop it is at) · merged how long ago
	 * The state is drawn ONCE, as the mark on the stop the change is at (or on the gate it waits at), named once by the word in that stop.
	 * A change resting healthy where it is (moving on later) prints no word: the strip already says "in staging" and "Deployed" adds nothing.
	 * Why not RepoCard: it draws a repo's changes as beads in shared cells (PR numbers inside pills, 97px rows); the film never draws a
	 * second line. Borrows the History tab's 48px row and EnvRow--film's strip. Model: home-film.ts `TrackRow`.
	 */
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import StopTrack from './StopTrack.svelte';
	import type { TrackRow } from './home-film';
	let { row, size = 'row' }: { row: TrackRow; size?: 'row' | 'hero' } = $props();
</script>

<li class="cr tap-zone" data-change-row data-truth-change={row.key}>
	<AppGlyph name={row.app} size={20} />
	<span class="cr-name"><span class="cr-ref">{row.ref}</span><a href={row.href} class="tap-link cr-title">{row.title}</a></span>
	<span class="cr-track" data-change-word={row.word}><StopTrack track={row.track} {size} word={row.mark === 'done' ? null : row.word} recovered={row.recovered} /></span>
	<span class="cr-age">{row.age}</span>
</li>

<style>
	.cr { position: relative; display: grid; grid-template-columns: 20px minmax(0, 1fr) auto 2.5rem; align-items: center; column-gap: 12px; min-height: 48px; padding: 8px 16px; border-top: 1px solid var(--k-line-subtle); }
	.cr:first-child { border-top: 0; }
	.cr:hover { background: var(--k-hover); }
	.cr-name { display: inline-flex; align-items: baseline; gap: 8px; min-width: 0; }
	.cr-ref { flex: none; font-family: var(--font-mono, ui-monospace, monospace); font-size: 12px; color: var(--k-fg-subtle); }
	.cr-title { min-width: 0; font-size: 14px; font-weight: 500; color: var(--k-fg); }
	.cr-track { display: inline-flex; justify-content: flex-end; }
	.cr-age { font-size: 12px; color: var(--k-fg-subtle); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
	@media (max-width: 639.98px) {
		.cr { grid-template-columns: 20px minmax(0, 1fr) auto; row-gap: 6px; padding: 10px 16px; }
		.cr-track { grid-column: 2 / 4; grid-row: 2; justify-content: flex-start; }
	}
</style>
