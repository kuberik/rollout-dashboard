<svelte:options runes={true} />

<script lang="ts">
	import DirRow from './DirRow.svelte';
	/**
	 * R5 ENV CARD (rollouts r5 "Views", Environments view). Role: ONE environment and every filtered rollout in it, as one Card.
	 * Why not R2's stage card: R2 lists changes at a stage; this lists ROLLOUTS (app x place) and is one of three views of the same filtered set.
	 * Reference: Card (47 header, icon, rollup) with the film env tag (Chip role="env") in the title slot, rows like the film's build row
	 * (16 mark slot, 14/500 name, 13 muted region, 12/500 neutral state word, tabular age). No glyph (the film has one blue; AppGlyph is multi-hue),
	 * no version or spark (the Cards view carries those). Rollup "12 rollouts · 1 failing" is the rows listed. Env is the card, so no tag per row.
	 *   mark . name  region ........ state word + detail . age         one line >= 560 (card), name wraps, never truncates
	 *   phone:        mark . name ........ age   /   region . state
	 */
	import { GridOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { envTheme } from '../rollout-view';
	import { ENV_CAP, cap, rollup as rollupText, type EnvGroup } from './r5-model';

	let { group }: { group: EnvGroup } = $props();
	let all = $state(false);
	const C = $derived(cap(group.items, ENV_CAP, all));
</script>

<section class="min-w-0" id="env-{group.tier}" data-section="env" data-env={group.tier}>
	<Card icon={GridOutline} title={group.tier} padded={false}>
		{#snippet titleSlot()}<Chip role="env" theme={envTheme(group.tier)} label={group.tier} wide />{/snippet}
		{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle" data-env-rollup>{rollupText(group.items.length, group.failing)}</span>{/snippet}
		<!-- the List view's row (DirRow) on the same subgrid tracks, the tag dropped (the card title names the env): one row grammar in every view -->
		<div class="dir-rg" data-row-grid data-rollout-list><section class="dir-gp"><ul class="dir-rows">{#each C.shown as i (i.key)}<DirRow item={i} showTier={false} />{/each}</ul></section></div>
		{#if C.more || all}{#if group.items.length > ENV_CAP}<div class="more"><button type="button" class="btn btn-secondary btn-sm" aria-expanded={all} onclick={() => (all = !all)}>{all ? 'Show fewer' : `Show ${C.more} more`}</button></div>{/if}{/if}
	</Card>
</section>

<style>
	.more { padding: 12px 16px; border-top: 1px solid var(--k-line-subtle); }
</style>
