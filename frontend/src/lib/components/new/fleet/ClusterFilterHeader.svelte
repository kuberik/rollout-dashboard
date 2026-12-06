<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CLUSTER FILTER HEADER: one quiet line above the /rollouts list when the URL names exactly ONE cluster (`?cluster=prod`, shown in the
	 * query bar as `cluster:prod`). ROLE: the facts the bar token and the list card do not say, then the way to the cluster's card:
	 *   name . the envs it runs (each a link to that env's filter) . state dot + word . app count . "Open in Fleet".
	 * No role word, no versions or shas (those live on the Fleet card). The line WRAPS at every width; nothing is clipped or overlaps.
	 */
	import Chip from '$lib/components/Chip.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { envTheme } from '../rollout-view';
	import { href } from '$lib/paths';
	import type { FilterQuery } from '$lib/components/filter/filter-model';
	import { createFleet } from './fleet-source.svelte';
	import { soleValue, worstWord, rolloutsFilterHref } from './filter-head';
	let { f }: { f: FilterQuery; now?: number } = $props();
	const name = $derived(soleValue(f, 'cluster'));
	const src = createFleet();
	const c = $derived(name ? (src.fleet?.clusters.find((x) => x.name === name) ?? null) : null);
	const state = $derived(!c ? null : c.reach === 'unreachable' ? { state: 'failed' as const, word: 'Unreachable' } : c.reach === 'slow' ? { state: 'held' as const, word: 'Slow' } : worstWord(c.counts));
</script>

{#if c && state}
	<div class="fh mb-4" data-cluster-filter-header={c.name}>
		<span class="fh-item"><span class="t-card-rollup text-fg">{c.name}</span>{#each c.envs as e (e.tier)}<a class="fh-env" href={href(rolloutsFilterHref('env', e.tier))} aria-label="{e.tier}: {e.places} places"><Chip role="env" theme={envTheme(e.tier)} label={e.tier.toUpperCase()} /></a>{/each}</span>
		<span class="fh-item"><WaveMark mark={waveMark([{ state: state.state }], 'state')} /><span class="t-card-rollup text-fg">{state.word}</span></span>
		<span class="fh-item"><span class="t-card-rollup tabular-nums text-fg-muted">{c.apps} app{c.apps === 1 ? '' : 's'}</span></span>
		<a class="fh-item fh-link t-card-rollup" href={href('/fleet')} data-open-in-fleet>Open in Fleet ›</a>
	</div>
{/if}
<style>
	/* wraps: each fact keeps its own line height and a gap, never a fixed one-line box */
	.fh { gap: 0 4px; }
	.fh-item { flex: 0 1 auto; min-width: 0; flex-wrap: wrap; row-gap: 4px; padding-block: 6px; }
</style>
