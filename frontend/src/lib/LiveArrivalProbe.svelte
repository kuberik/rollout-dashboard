<svelte:options runes={true} />
<script lang="ts">
	/** test probe: the same wiring the rollout Overview's build rows use (liveArrivals + `arrive-live` + the clipped band) */
	import { liveArrivals } from '$lib/live-arrival.svelte';
	let { builds }: { builds: { revision: string }[] } = $props();
	const arrivals = liveArrivals(() => builds.map((b) => b.revision));
</script>

<ul>
	{#each builds as b (b.revision)}
		<li data-rev={b.revision} class:arrive-live={arrivals.has(b.revision)}>
			{#if arrivals.has(b.revision)}<span class="arrive-clip" aria-hidden="true"><span class="arrive-band"></span></span>{/if}
			{b.revision}
		</li>
	{/each}
</ul>
