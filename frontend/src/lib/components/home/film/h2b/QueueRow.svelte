<svelte:options runes={true} />

<script lang="ts">
	/**
	 * QUEUE ROW (exp/home-h2; AD r1: "only the lead acts"). One further ask under the Spotlight as ONE link line:
	 *   glyph · the change (or the failure phrase) over app · #PR · author · ENV · mark · age  (exp/identity: the shared ChangeRow)
	 * No button: the Spotlight holds the page's one action; a queue row opens its rollout. Ages in one style (bare "12m"). Every word
	 * neutral; hue on the mark, badge and glyph (§5a). Why not NeedRow: it carries a per-row button and h2 keeps it unchanged.
	 */
	import ChangeRow from '$lib/components/new/identity/ChangeRow.svelte';
	import { changeRef } from '$lib/components/new/identity/identity';
	import FilmMark from '../FilmMark.svelte';
	import { bareAge } from './ask-words';
	import type { NeedRow } from '../home-film';
	let { row }: { row: NeedRow } = $props();
	const fact = $derived(row.failed ? (row.failPhrase ?? row.title) : row.title);
	const ref = $derived(changeRef({ prHref: row.refHref, commitHref: row.refHref, ref: row.ref, repo: row.repo }));
</script>

<!-- identity (exp/identity): the shared ChangeRow, a subgrid of the queue's `change-rows` list: glyph | the change (or the failure) over
     app · #PR · author | ENV | mark | age. The app moved from its own column into the meta line (one spelling with Your changes). -->
<ChangeRow app={row.app} title={fact ?? row.app} href={row.href} {ref} author={row.author} tier={row.tier} age={bareAge(row.age)}
	attrs={{ 'data-queue-row': '', 'data-truth-app': row.app, 'data-need-kind': row.failed ? 'failed' : 'approval' }}>
	{#snippet mark()}<FilmMark mark={row.mark} recovered={row.recovered} label={row.word} />{/snippet}
</ChangeRow>
