<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENV FILTER HEADER: the slim line above the /rollouts list when the URL names exactly ONE environment (`?env=prod`).
	 * Role: proof A for "a dedicated env page, or /rollouts with a filter?": the filter plus what an environment owns that a list can't show
	 * (where it runs, how many regions, its deploy windows). Reference: the Home/Overview chip rows (Chip role="env", ClusterMark links).
	 * Data: fleet-model's FleetEnv via createFleet, schedules from the live source. Approvals are not knowable from either, so they are omitted.
	 * MERGE NOTE: /rollouts is owned by the rollouts lane; Rollouts.svelte carries ONE `<EnvFilterHeader {f} />` line, and this component
	 * renders nothing unless the query holds one `env` value, so the page is unchanged without `?env=`.
	 */
	import Chip from '$lib/components/Chip.svelte';
	import ClusterMark from '$lib/components/ClusterMark.svelte';
	import { envTheme } from '../rollout-view';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import { href } from '$lib/paths';
	import type { FilterQuery } from '$lib/components/filter/filter-model';
	import { createFleet } from './fleet-source.svelte';
	import { windowsOfEnv } from './fleet-windows';
	let { f }: { f: FilterQuery } = $props();
	const tier = $derived.by(() => { const c = f.clauses.find((x) => x.key === 'env' && x.op === 'is'); return c && c.values.length === 1 ? c.values[0]! : null; });
	const src = createFleet();
	const env = $derived(tier ? (src.fleet?.envs.find((e) => e.tier === tier) ?? null) : null);
	const hosts = $derived((src.fleet?.clusters ?? []).filter((c) => env?.clusters.includes(c.name)));
	const wins = $derived(tier ? windowsOfEnv(liveSource()?.schedules, hosts, tier) : []);
</script>

{#if env && tier}
	<div class="fd-envhead mb-4" data-env-filter-header>
		<Chip role="env" theme={envTheme(tier)} label={tier} wide />
		<span class="t-ui-sm text-fg-subtle">runs on</span>
		{#each hosts as c (c.name)}<a href={href(c.href)} class="fd-cl" aria-label="Open cluster {c.name}"><ClusterMark name={c.name} /></a>{/each}
		{#if env.regions.length}<span class="t-ui-sm text-fg-muted">{env.regions.length} region{env.regions.length === 1 ? '' : 's'}</span>{/if}
		{#each wins as w (w.name)}<span class="t-ui-sm text-fg-muted">{w.name} · {w.open ? 'open' : 'closed'}</span>{/each}
	</div>
{/if}
