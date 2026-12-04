<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGE LINE (exp/home-h2, ?opt=h2a|h2b|h2c). Role: one change of yours in flight on Home, in ONE calm line (Luka 2026-12-03: "your
	 * changes section looks a bit buggy cramming those environments in"):
	 *   glyph · title · ENV ●
	 * AD r1: the env in ONE token everywhere (the caps badge), right after the title, with the state mark of the one place it reached
	 * (deploying into, checking in, held before, resting in). No meter (a 54px bar sat 770px from its title at 2560). Hue only on the
	 * mark, the badge and the glyph (FILM-BAR §5a). Why not ChangeRow: its StopTrack draws every env as a stop with a pill (the cramming).
	 * Model: home-film.ts `meterOf` (where, reached of total; unit-tested).
	 * TRACKS (Luka 2026-12-04, "you're not organizing row in any shape"): every row is a subgrid of the list's one grid
	 *   glyph 20 · title (1fr, truncates) · ENV tag (its own column, left-aligned) · mark 16 · time (right)
	 * so tags, marks and times line up across rows whatever the title's length (the film's row grammar; UpNext's grid).
	 */
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import FilmMark from '../FilmMark.svelte';
	import { meterOf, type TrackRow } from '../home-film';
	import { bareAge } from './ask-words';
	let { row }: { row: TrackRow } = $props();
	const M = $derived(meterOf(row.track));
	const said = $derived(`${row.mark === 'done' ? 'In' : row.word + ' ·'} ${M.where}`);
</script>

<li class="cl tap-zone" data-change-line data-truth-change={row.key}>
	<AppGlyph name={row.app} size={20} />
	<a href={row.href} class="tap-link cl-title" title="{row.ref} {row.title}">{row.title}</a>
	<span class="cl-env" data-change-where={M.where} data-change-word={row.word} data-reached="{M.reached}/{M.total}"><Chip role="env" theme={envTheme(M.where)} label={M.where} wide /></span>
	<span class="cl-mark" title={said}><FilmMark mark={row.mark} recovered={row.recovered} label={said} /></span>
	<span class="cl-age tabular-nums" data-change-age>{bareAge(row.age)}</span>
</li>

<style>
	/* a subgrid of YourChanges' list grid (4px 20px 1fr max-content 16px max-content 4px): the columns are shared by every row */
	.cl { position: relative; display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; min-height: 48px; padding: 8px 0; border-top: 1px solid var(--k-line-subtle); }
	.cl:first-child { border-top: 0; }
	.cl > :global(:first-child) { grid-column: 2; }
	.cl:hover { background: var(--k-hover); }
	.cl-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 500; color: var(--k-fg); }
	.cl-env { position: relative; z-index: 1; display: inline-flex; justify-self: start; }
	.cl-mark { position: relative; z-index: 1; display: inline-flex; }
	.cl-age { justify-self: end; font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; }
</style>
