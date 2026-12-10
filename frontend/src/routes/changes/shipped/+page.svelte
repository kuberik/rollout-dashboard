<script lang="ts">
	/** Shipped: the change ledger over the fleet's kept deploy histories, everyone's changes. The page is new/Shipped.svelte. */
	import { page } from '$app/state';
	import { pageTitle } from '$lib/page-title';
	import { scenarioOf } from '$lib/components/new/scenario';
	import Shipped from '$lib/components/new/Shipped.svelte';
	import FleetGate from '$lib/components/new/FleetGate.svelte';
	const state = $derived(scenarioOf(page.url));
</script>

<svelte:head><title>{pageTitle('Change history')}</title></svelte:head>
<FleetGate>
	{#snippet loading()}<div class="w-full px-4 py-6 sm:px-6" data-page="shipped"><h1 class="sr-only">Change history</h1><Shipped {state} waiting /></div>{/snippet}
	<div class="w-full px-4 py-6 sm:px-6" data-page="shipped"><h1 class="sr-only">Change history</h1><Shipped {state} /></div>
</FleetGate>
