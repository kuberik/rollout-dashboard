<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENV FILTER HEADER: the slim strip above the /rollouts list when the URL names exactly ONE environment (`?env=prod`, which the query bar
	 * shows as `env:prod`). Every env link lands here (/envs/<name> redirects; coordinator ruling 2026-12-04). ROLE: only what neither the bar
	 * token (the env's name) nor the list card (its count, its state groups) says: the env's deploy windows (open / closed, when it turns; from
	 * the same schedules /environments reads) and the clusters it runs on (each a link to that cluster's filter). One 36px line, 12px neutral
	 * ink, a 6px dot only for a window. REFERENCE: the film's environment pill row, one fact per slot.
	 * Renders nothing unless the query holds one `env` value, so /rollouts is unchanged without it.
	 */
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import { href } from '$lib/paths';
	import type { FilterQuery } from '$lib/components/filter/filter-model';
	import { createFleet } from './fleet-source.svelte';
	import { windowsOfEnv } from './fleet-windows';
	import { soleValue, inWords, rolloutsFilterHref } from './filter-head';
	let { f, now = Date.now() }: { f: FilterQuery; now?: number } = $props();
	const tier = $derived(soleValue(f, 'env'));
	const src = createFleet();
	const env = $derived(tier ? (src.fleet?.envs.find((e) => e.tier === tier) ?? null) : null);
	const hosts = $derived((src.fleet?.clusters ?? []).filter((c) => env?.clusters.includes(c.name)));
	const wins = $derived(tier ? windowsOfEnv(liveSource()?.schedules, hosts, tier) : []);
	const SHOW = 4;
</script>

{#if env && tier}
	<div class="fh mb-4" data-env-filter-header={tier}>
		{#each wins.slice(0, 2) as w (w.name + '|' + (w.env ?? ''))}
			{@const t = inWords(w.next, now)}
			<span class="fh-item" data-env-window><WaveMark mark={waveMark([{ state: w.open ? 'done' : 'held' }], w.name)} /><span class="t-card-rollup text-fg-muted">{w.name}</span><span class="t-card-rollup tabular-nums text-fg">{w.open ? 'open' : 'closed'}{t ? ` · ${w.open ? 'closes' : 'opens'} in ${t}` : ''}</span></span>
		{/each}
		<span class="fh-item min-w-0"><span class="fh-n t-card-rollup text-fg-muted">{hosts.length === 1 ? 'Cluster' : 'Clusters'}</span>{#each hosts.slice(0, SHOW) as c (c.name)}<a class="fh-link t-card-rollup" href={href(rolloutsFilterHref('cluster', c.name, new URLSearchParams({ env: tier })))} title="{tier} rollouts on {c.name}">{c.name}</a>{/each}{#if hosts.length > SHOW}<span class="t-card-rollup text-fg-muted">+{hosts.length - SHOW}</span>{/if}</span>
	</div>
{/if}

<style>
	/* wraps at every width: facts never clip or overlap; the count word stays */
	.fh { gap: 0 4px; }
	.fh-item { flex: 0 1 auto; min-width: 0; flex-wrap: wrap; row-gap: 4px; padding-block: 6px; }
</style>
