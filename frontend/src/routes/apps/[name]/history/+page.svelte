<script lang="ts">
	/** App page, History tab (deploy-history r1): the same AppDetail header and banners, then this app's change ledger (new/Shipped.svelte, `app` set). */
	import { page } from '$app/state';
	import { pageTitle } from '$lib/page-title';
	import { scenarioOf } from '$lib/components/new/scenario';
	import AppDetail from '$lib/components/new/app/AppDetail.svelte';
	import FleetGate from '$lib/components/new/FleetGate.svelte';
	const state = $derived(scenarioOf(page.url));
	const appName = $derived(page.params.name as string);
</script>

<svelte:head><title>{pageTitle(`${appName} · History`)}</title></svelte:head>
<!-- the header is the Overview's own (film on by default, as the Overview route passes it): the strip says "Healthy" here as there, never "no releases" (R5-DES-6) -->
<FleetGate><AppDetail {state} name={appName} tab="history" lean={page.url.searchParams.get('opt') === 'lean'} film={!['before', 'lean'].includes(page.url.searchParams.get('opt') ?? '')} /></FleetGate>
