<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENV FILTER HEADER: the slim strip above the /rollouts list when the URL names exactly ONE environment (`?env=prod`, which the query bar
	 * shows as `env:prod`). Every env link lands here (/envs/<name> redirects; coordinator ruling 2026-12-04). ROLE: what the environment owns
	 * that the list cannot show: its worst state in one dot + word, its deploy window with when it next turns, and the clusters it runs on
	 * (each a link to that cluster's filter). REFERENCE: the film's environment pill row (one 6px dot + word per fact) inside a 48px card strip.
	 * Renders nothing unless the query holds one `env` value, so /rollouts is unchanged without it.
	 */
	import Chip from '$lib/components/Chip.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { envTheme } from '../rollout-view';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import { href } from '$lib/paths';
	import type { FilterQuery } from '$lib/components/filter/filter-model';
	import { createFleet } from './fleet-source.svelte';
	import { windowsOfEnv } from './fleet-windows';
	import { soleValue, worstWord, inWords } from './filter-head';
	let { f, now = Date.now() }: { f: FilterQuery; now?: number } = $props();
	const tier = $derived(soleValue(f, 'env'));
	const src = createFleet();
	const env = $derived(tier ? (src.fleet?.envs.find((e) => e.tier === tier) ?? null) : null);
	const hosts = $derived((src.fleet?.clusters ?? []).filter((c) => env?.clusters.includes(c.name)));
	const wins = $derived(tier ? windowsOfEnv(liveSource()?.schedules, hosts, tier) : []);
	const st = $derived(env ? worstWord(env.counts) : null);
	const SHOW = 4;
</script>

{#if env && tier && st}
	<div class="fh mb-4" data-env-filter-header={tier}>
		<span class="fh-item"><Chip role="env" theme={envTheme(tier)} label={tier.toUpperCase()} /><WaveMark mark={waveMark([{ state: st.state }], tier)} /><span class="t-card-rollup text-fg">{st.word}</span></span>
		{#each wins.slice(0, 2) as w (w.name + '|' + (w.env ?? ''))}
			{@const t = inWords(w.next, now)}
			<span class="fh-item" data-env-window><WaveMark mark={waveMark([{ state: w.open ? 'done' : 'held' }], w.name)} /><span class="t-card-rollup text-fg">{w.name}</span><span class="t-card-rollup tabular-nums text-fg-muted">{w.open ? 'open' : 'closed'}{t ? ` · ${w.open ? 'closes' : 'opens'} in ${t}` : ''}</span></span>
		{/each}
		<span class="fh-item min-w-0"><span class="t-card-rollup text-fg-muted">{hosts.length} cluster{hosts.length === 1 ? '' : 's'}</span>{#each hosts.slice(0, SHOW) as c (c.name)}<a class="fh-link t-card-rollup" href={href(c.href)}>{c.name}</a>{/each}{#if hosts.length > SHOW}<span class="t-card-rollup text-fg-muted">+{hosts.length - SHOW}</span>{/if}</span>
	</div>
{/if}
