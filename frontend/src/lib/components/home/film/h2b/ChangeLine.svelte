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
	 */
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import FilmMark from '../FilmMark.svelte';
	import { meterOf, type TrackRow } from '../home-film';
	let { row }: { row: TrackRow } = $props();
	const M = $derived(meterOf(row.track));
	const said = $derived(`${row.mark === 'done' ? 'In' : row.word + ' ·'} ${M.where}`);
</script>

<li class="cl tap-zone" data-change-line data-truth-change={row.key}>
	<AppGlyph name={row.app} size={20} />
	<span class="cl-line">
		<a href={row.href} class="tap-link cl-title" title="{row.ref} {row.title}">{row.title}</a>
		<span class="cl-where" title={said} data-change-where={M.where} data-change-word={row.word} data-reached="{M.reached}/{M.total}"><Chip role="env" theme={envTheme(M.where)} label={M.where} wide /><FilmMark mark={row.mark} recovered={row.recovered} label={said} /></span>
	</span>
</li>

<style>
	.cl { position: relative; display: grid; grid-template-columns: 20px minmax(0, 1fr); align-items: center; column-gap: 12px; min-height: 48px; padding: 8px 16px; border-top: 1px solid var(--k-line-subtle); }
	.cl-line { display: flex; flex-wrap: nowrap; align-items: center; gap: 4px 12px; min-width: 0; }
	.cl:first-child { border-top: 0; }
	.cl:hover { background: var(--k-hover); }
	.cl-title { min-width: 0; flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 500; color: var(--k-fg); }
	.cl-where { flex: none; position: relative; z-index: 1; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
</style>
