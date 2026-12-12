<script lang="ts">
	/** /fleet: clusters and environments (exploration, exp/fleet). No sidebar entry until Luka picks it. */
	import { pageTitle } from '$lib/page-title';
	import Fleet from '$lib/components/new/fleet/Fleet.svelte';
	import FleetGate from '$lib/components/new/FleetGate.svelte';
	import { onMount } from 'svelte';
	import { preloadCode } from '$app/navigation';
	import { base } from '$app/paths';
	/* PERF (2026-12-06): every card here links to /rollouts?cluster=|env=. Fetch that route's code as soon as Fleet mounts (the cards render later,
	 * so data-sveltekit-preload-code="eager" finds no links), so the click only swaps the view. */
	onMount(() => void preloadCode(`${base}/rollouts`).catch(() => {}));
</script>

<svelte:head><title>{pageTitle('Fleet')}</title></svelte:head>
<FleetGate labels><Fleet /></FleetGate>
