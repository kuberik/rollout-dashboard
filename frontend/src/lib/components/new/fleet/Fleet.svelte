<script lang="ts">
	/** The Fleet page body. `?opt=f-list|f-bands|f-regions|upkeep|canvas|v1|v2|v3` picks the exploration (Luka 14:35 new variants; default f-list; canvas parked). Owned by B0; each variant is owned by its builder. */
	import { page } from '$app/state';
	import { createFleet } from './fleet-source.svelte';
	import FleetMap from './FleetMap.svelte';
	import FleetClusters from './FleetClusters.svelte';
	import FleetHealth from './FleetHealth.svelte';
	import FleetCanvas from './FleetCanvas.svelte';
	import FleetList from './FleetList.svelte';
	import FleetBands from './FleetBands.svelte';
	import FleetRegions from './FleetRegions.svelte';
	import FleetUpkeep from './FleetUpkeep.svelte';
	const src = createFleet();
	const opt = $derived(page.url.searchParams.get('opt') ?? 'f-list');
</script>

<div class="w-full px-4 py-6 sm:px-6" data-fleet-page>
	<h1 class="sr-only">Fleet</h1>
	{#if src.fleet}
		{#if opt === 'f-list'}<FleetList fleet={src.fleet} />
		{:else if opt === 'f-bands'}<FleetBands fleet={src.fleet} />
		{:else if opt === 'f-regions'}<FleetRegions fleet={src.fleet} />
		{:else if opt === 'upkeep'}<FleetUpkeep fleet={src.fleet} />
		{:else if opt === 'v2'}<FleetClusters fleet={src.fleet} />
		{:else if opt === 'v3'}<FleetHealth fleet={src.fleet} />
		{:else if opt === 'v1'}<FleetMap fleet={src.fleet} />
		{:else}<FleetCanvas fleet={src.fleet} />{/if}
	{/if}
</div>
