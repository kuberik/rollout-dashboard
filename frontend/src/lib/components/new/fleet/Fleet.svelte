<script lang="ts">
	/** The Fleet page body. `?opt=fleet|cards-env|cards-env-head|cards-env-search|cards-env-list|cards-env-lanes|maplist|cards|f-list|f-bands|f-regions|upkeep|canvas|v1|v2|v3` picks the exploration (Luka 14:35 / 18:15 variants; default fleet = head + search (Luka 18:39 "adopt these 2"); canvas parked). Owned by B0; each variant is owned by its builder. */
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
	import FleetMapList from './FleetMapList.svelte';
	import FleetCards from './FleetCards.svelte';
	import FleetCardsEnv from './FleetCardsEnv.svelte';
	const src = createFleet();
	const opt = $derived(page.url.searchParams.get('opt') ?? 'fleet');
</script>

<div class="w-full px-4 py-6 sm:px-6" data-fleet-page>
	<h1 class="sr-only">Fleet</h1>
	{#if src.fleet}
		{#if opt === 'fleet'}<FleetCardsEnv fleet={src.fleet} mode="fleet" />
		{:else if opt === 'maplist'}<FleetMapList fleet={src.fleet} />
		{:else if opt === 'cards'}<FleetCards fleet={src.fleet} />
		{:else if opt === 'cards-env'}<FleetCardsEnv fleet={src.fleet} mode="plain" />
		{:else if opt === 'cards-env-head'}<FleetCardsEnv fleet={src.fleet} mode="head" />
		{:else if opt === 'cards-env-search'}<FleetCardsEnv fleet={src.fleet} mode="search" />
		{:else if opt === 'cards-env-list'}<FleetCardsEnv fleet={src.fleet} mode="list" />
		{:else if opt === 'cards-env-lanes'}<FleetCardsEnv fleet={src.fleet} mode="lanes" />
		{:else if opt === 'f-list'}<FleetList fleet={src.fleet} />
		{:else if opt === 'f-bands'}<FleetBands fleet={src.fleet} />
		{:else if opt === 'f-regions'}<FleetRegions fleet={src.fleet} />
		{:else if opt === 'upkeep'}<FleetUpkeep fleet={src.fleet} />
		{:else if opt === 'v2'}<FleetClusters fleet={src.fleet} />
		{:else if opt === 'v3'}<FleetHealth fleet={src.fleet} />
		{:else if opt === 'v1'}<FleetMap fleet={src.fleet} />
		{:else}<FleetCanvas fleet={src.fleet} />{/if}
	{/if}
</div>
