<svelte:options runes={true} />

<script lang="ts">
	/** TEST-ONLY HARNESS (label-grouping): the layout's bare FleetGate (always mounted, installs first) plus a list page's `labels` gate. */
	import { QueryClient, QueryClientProvider } from '@tanstack/svelte-query';
	import FleetGate from '$lib/components/new/FleetGate.svelte';
	let { withPage = true }: { withPage?: boolean } = $props();
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
</script>

<QueryClientProvider {client}>
	<FleetGate bare keyOrder>{#snippet children()}{/snippet}</FleetGate>
	{#if withPage}<FleetGate labels>{#snippet children()}<p data-testid="page">page</p>{/snippet}</FleetGate>{/if}
</QueryClientProvider>
