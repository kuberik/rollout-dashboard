<script lang="ts">
	/** /fleet: clusters and environments (exploration, exp/fleet). No sidebar entry until Luka picks it. */
	import { pageTitle } from '$lib/page-title';
	import Fleet from '$lib/components/new/fleet/Fleet.svelte';
	import FleetGate from '$lib/components/new/FleetGate.svelte';
</script>

<svelte:head><title>{pageTitle('Fleet')}</title></svelte:head>
<FleetGate><Fleet /></FleetGate>
