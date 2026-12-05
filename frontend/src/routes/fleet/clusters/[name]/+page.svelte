<script lang="ts">
	import { page } from '$app/state';
	import { pageTitle } from '$lib/page-title';
	import FleetClusterPage from '$lib/components/new/fleet/FleetClusterPage.svelte';
	import FleetGate from '$lib/components/new/FleetGate.svelte';
	const name = $derived(page.params.name ?? '');
</script>

<svelte:head><title>{pageTitle(name)}</title></svelte:head>
<FleetGate><FleetClusterPage {name} /></FleetGate>
