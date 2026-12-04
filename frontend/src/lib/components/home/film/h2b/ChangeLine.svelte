<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGE LINE (exp/home-h2, ?opt=h2a|h2b|h2c). Role: one change of yours in flight on Home, in ONE calm line (Luka 2026-12-03: "your
	 * changes section looks a bit buggy cramming those environments in"):
	 *   glyph · title · ENV ●
	 * AD r1: the env in ONE token everywhere (the caps badge), right after the title, with the state mark of the one place it reached
	 * (deploying into, checking in, held before, resting in). No meter (a 54px bar sat 770px from its title at 2560). Hue only on the
	 * mark, the badge and the glyph (FILM-BAR §5a). Since exp/identity it IS the shared identity/ChangeRow (the old home ChangeRow drew every env as a StopTrack stop, the cramming).
	 * Model: home-film.ts `meterOf` (where, reached of total; unit-tested).
	 */
	import ChangeRow from '$lib/components/new/identity/ChangeRow.svelte';
	import { changeRef } from '$lib/components/new/identity/identity';
	import FilmMark from '../FilmMark.svelte';
	import { meterOf, type TrackRow } from '../home-film';
	import { bareAge } from './ask-words';
	let { row }: { row: TrackRow } = $props();
	const M = $derived(meterOf(row.track));
	const said = $derived(`${row.mark === 'done' ? 'In' : row.word + ' ·'} ${M.where}`);
	const ref = $derived(changeRef({ prNumber: row.prNumber, prHref: row.refHref, commitHref: row.refHref, ref: row.ref, repo: row.repo }));
</script>

{#snippet more()}+{row.more}{/snippet}
<!-- identity (exp/identity): ONE ChangeRow, a subgrid of YourChanges' `change-rows` list. "Your changes": no author (the viewer). -->
<ChangeRow app={row.app} appMore={row.more ? more : undefined} title={row.title} href={row.href} {ref} author={null} tier={M.where || null} age={bareAge(row.age)}
	attrs={{ 'data-change-line': '', 'data-truth-change': row.key, 'data-change-where': M.where, 'data-change-word': row.word, 'data-reached': `${M.reached}/${M.total}` }}>
	{#snippet mark()}<FilmMark mark={row.mark} recovered={row.recovered} label={said} />{/snippet}
</ChangeRow>
