<script lang="ts">
	/**
	 * ?opt=cards "RICH CLUSTER CARDS" (Luka 18:15 "neither fleet is good. too boring"; owner standing preference: card-led, each card a compact
	 * informative visual, no tables, no empty cubes). ROLE: every cluster as a Card (47px header: name, its one state dot + word) whose body
	 * DRAWS its facts: the envs it hosts as a mini pipeline (env tags joined by the film's 1.5px connector, place counts), the apps that run there
	 * as an AppGlyph stack with "+N" and the failing / held / moving counts beside it, the last 24h of deploys as a 1.5px sparkline (a red dot
	 * on an hour with a failure), and a footer line: connection + last sync, versions only when behind, Flux only when suspended.
	 * Problem cards (deploys stop) sort first with the film's soft halo; the rest stay quiet. Past 12 cards the healthy ones fold into one
	 * "+N healthy" tile (opens in place). The header and the card open /rollouts cluster:<name> (Card titleHref + tap-zone).
	 * REFERENCE: Railway's service cards (one card = one service, its deploy activity drawn small), the film's env pills and connector.
	 */
	import FleetClusterCard from './FleetClusterCard.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { clusterRows, byTrouble } from './fleet-variants';
	import type { Fleet } from './fleet-model';

	let { fleet, now = Date.now() }: { fleet: Fleet; now?: number } = $props();
	const FOLD = 12;
	let open = $state(false);
	const all = $derived(clusterRows(fleet).sort(byTrouble));
	const shown = $derived(open || all.length <= FOLD ? all : all.filter((r, i) => i < FOLD - 1 || r.rank < 3).slice(0, Math.max(FOLD - 1, all.filter((r) => r.rank < 3).length)));
	const folded = $derived(all.filter((r) => !shown.includes(r)));
	const peak = $derived(Math.max(1, ...all.flatMap((r) => r.c.hours24.map((h) => h.n))));
</script>

<div class="fc-grid" data-layout="grid" data-fleet-variant="cards">
	{#each shown as r (r.name)}<FleetClusterCard {r} {peak} spokes={fleet.clusters.length - 1} {now} />{/each}
	{#if folded.length}
		<button type="button" class="fcard-fold t-card-rollup text-fg-muted" onclick={() => (open = true)} title={folded.map((r) => r.name).join(', ')}><WaveMark mark={waveMark([{ state: 'done' }], 'healthy')} />+{folded.length} healthy</button>
	{/if}
</div>

<style>
	.fc-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 16px; align-items: start; }
	.fcard-fold { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 64px; border: 1px dashed var(--k-line-strong); border-radius: 8px; background: transparent; cursor: pointer; }
	.fcard-fold:hover { color: var(--k-fg); }
</style>
