<svelte:options runes={true} />

<script lang="ts">
	/**
	 * QUEUE ROW (exp/home-h2; AD r1: "only the lead acts"). One further ask under the Spotlight as ONE link line:
	 *   mark · glyph · app · ENV ……… the change (or the failure phrase) · age
	 * No button: the Spotlight holds the page's one action; a queue row opens its rollout. Ages in one style (bare "12m"). Every word
	 * neutral; hue on the mark, badge and glyph (§5a). Why not NeedRow: it carries a per-row button and h2 keeps it unchanged.
	 * TRACKS (Luka 2026-12-04): a subgrid of the queue's one grid, so app, tag, fact and age sit at the same x on every row; the fact is one
	 * line that truncates (its full text in the title). Phone keeps its own two-line grid.
	 */
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import FilmMark from '../FilmMark.svelte';
	import { bareAge } from './ask-words';
	import type { NeedRow } from '../home-film';
	let { row }: { row: NeedRow } = $props();
	const fact = $derived(row.failed ? (row.failPhrase ?? row.title) : row.title);
</script>

<li class="qr tap-zone" data-queue-row data-truth-app={row.app} data-need-kind={row.failed ? 'failed' : 'approval'}>
	<FilmMark mark={row.mark} recovered={row.recovered} label={row.word} />
	<AppGlyph name={row.app} size={20} />
	<a href={row.href} class="tap-link qr-app">{row.app}</a>
	<span class="qr-env"><Chip role="env" theme={envTheme(row.tier)} label={row.tier} wide /></span>
	<span class="qr-fact" title={fact ?? undefined}>{fact ?? ''}</span>
	<span class="qr-age tabular-nums">{bareAge(row.age)}</span>
</li>

<style>
	.qr { position: relative; display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; column-gap: 8px; min-height: 44px; padding: 6px 0; border-top: 1px solid var(--k-line-subtle); }
	.qr:first-child { border-top: 0; }
	@media (min-width: 640px) { .qr > :global(:first-child) { grid-column: 2; } }
	.qr:hover { background: var(--k-hover); }
	.qr-app { font-size: 14px; font-weight: 500; color: var(--k-fg); white-space: nowrap; }
	.qr-fact { min-width: 0; padding-left: 8px; font-size: 13px; color: var(--k-fg-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.qr-env { display: inline-flex; justify-self: start; }
	.qr-age { font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; }
	@media (max-width: 639.98px) {
		.qr { grid-template-columns: 16px 20px auto auto minmax(0, 1fr) auto; row-gap: 2px; padding: 8px 16px; }
		.qr-age { grid-column: 6; grid-row: 1; }
		.qr-fact { grid-column: 3 / 7; grid-row: 2; padding-left: 0; white-space: normal; overflow-wrap: anywhere; }
	}
</style>
