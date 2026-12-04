<script lang="ts">
	/** The Fleet page body. `?opt=v1|v2|v3` picks the exploration (default v1). Owned by B0; each variant is owned by its builder. */
	import { page } from '$app/state';
	import { createFleet } from './fleet-source.svelte';
	import FleetMap from './FleetMap.svelte';
	import FleetClusters from './FleetClusters.svelte';
	import FleetHealth from './FleetHealth.svelte';
	const src = createFleet();
	const opt = $derived(page.url.searchParams.get('opt') ?? 'v1');
</script>

<div class="w-full px-4 py-6 sm:px-6" data-fleet-page>
	<h1 class="sr-only">Fleet</h1>
	{#if src.fleet}
		{#if opt === 'v2'}<FleetClusters fleet={src.fleet} />
		{:else if opt === 'v3'}<FleetHealth fleet={src.fleet} />
		{:else}<FleetMap fleet={src.fleet} />{/if}
	{/if}
</div>
