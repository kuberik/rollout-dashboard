<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CLUSTER FILTER HEADER: the slim strip above the /rollouts list when the URL names exactly ONE cluster (`?cluster=edge-use1`, shown in the
	 * query bar as `cluster:edge-use1`). Every cluster link lands here (/fleet/clusters/<name> redirects; coordinator ruling 2026-12-04).
	 * ROLE: only what neither the bar token (the cluster's name) nor the list card (its count) says, in the SAME slots for every cluster:
	 *   role (Hub / Spoke) . connection (dot + word + last sync) . kuberik (from -> to when behind) . Flux . k8s . Flux suspended (its OWN fact, only
	 *   when true) . the envs it runs (each a link to that env's filter). One 36px line, 12px neutral ink, dots only.
	 * REFERENCE: the film's pill row grammar (6px dot + neutral word), the same strip EnvFilterHeader draws.
	 */
	import Chip from '$lib/components/Chip.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { envTheme } from '../rollout-view';
	import { href } from '$lib/paths';
	import type { FilterQuery } from '$lib/components/filter/filter-model';
	import { createFleet } from './fleet-source.svelte';
	import { soleValue, agoWords, rolloutsFilterHref } from './filter-head';
	let { f, now = Date.now() }: { f: FilterQuery; now?: number } = $props();
	const name = $derived(soleValue(f, 'cluster'));
	const src = createFleet();
	const c = $derived(name ? (src.fleet?.clusters.find((x) => x.name === name) ?? null) : null);
	const reach = $derived(!c ? null : c.reach === 'unreachable' ? { state: 'failed' as const, word: 'Unreachable' } : c.reach === 'slow' ? { state: 'held' as const, word: 'Slow' } : { state: 'done' as const, word: 'Connected' });
	const fx = $derived(c?.facts ?? null);
</script>

{#if c && reach}
	<div class="fh mb-4" data-cluster-filter-header={c.name}>
		<span class="fh-item"><span class="t-card-rollup text-fg" data-fh-role>{c.role === 'hub' ? 'Hub' : 'Spoke'}</span></span>
		<span class="fh-item"><WaveMark mark={waveMark([{ state: reach.state }], 'connection')} /><span class="t-card-rollup text-fg">{reach.word}</span>{#if c.lastSeen}<span class="t-card-rollup tabular-nums text-fg-muted">synced {agoWords(c.lastSeen, now)}</span>{/if}</span>
		{#if fx}
			<span class="fh-item" data-cluster-versions><span class="t-card-rollup text-fg-muted">kuberik</span><span class="t-code-sm {fx.kuberik === fx.kuberikLatest ? 'text-fg' : 'text-fg-muted'}">{fx.kuberik}</span>{#if fx.kuberik !== fx.kuberikLatest}<span class="text-fg-subtle" aria-hidden="true">→</span><span class="t-code-sm text-fg">{fx.kuberikLatest}</span>{/if}</span>
			<span class="fh-item"><span class="t-card-rollup text-fg-muted">Flux</span><span class="t-code-sm text-fg">{fx.flux}</span></span>
			<span class="fh-item"><span class="t-card-rollup text-fg-muted">k8s</span><span class="t-code-sm text-fg">{fx.k8s}</span></span>
			{#if fx.fluxSuspended}<span class="fh-item" data-flux-suspended><WaveMark mark={waveMark([{ state: 'held' }], 'flux')} /><span class="t-card-rollup text-fg">Flux suspended</span></span>{/if}
		{/if}
		{#if c.envs.length}<span class="fh-item"><span class="t-card-rollup text-fg-muted">{c.envs.length} env{c.envs.length === 1 ? '' : 's'}</span>{#each c.envs as e (e.tier)}<a class="fh-env" href={href(rolloutsFilterHref('env', e.tier))} aria-label="{e.tier}: {e.places} places"><Chip role="env" theme={envTheme(e.tier)} label={e.tier.toUpperCase()} /></a>{/each}</span>{/if}
	</div>
{/if}
<style>
	.fh, .fh-item { min-height: 36px; }
	.fh { flex-wrap: nowrap; overflow: hidden; }
	.fh-item { min-width: 0; white-space: nowrap; }
</style>
