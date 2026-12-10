<script lang="ts">
	/** App page, History tab (deploy-history r1): the same AppDetail header and banners, then this app's change ledger (new/Shipped.svelte, `app` set). */
	import { page } from '$app/state';
	import { pageTitle } from '$lib/page-title';
	import { scenarioOf } from '$lib/components/new/scenario';
	import AppDetail from '$lib/components/new/app/AppDetail.svelte';
	import FleetGate from '$lib/components/new/FleetGate.svelte';
	import Shipped from '$lib/components/new/Shipped.svelte';
	import AppIdentity from '$lib/components/new/identity/AppIdentity.svelte';
	import SkeletonBar from '$lib/components/skeleton/SkeletonBar.svelte';
	const state = $derived(scenarioOf(page.url));
	const appName = $derived(page.params.name as string);
</script>

<svelte:head><title>{pageTitle(`${appName} · History`)}</title></svelte:head>
<!-- the header is the Overview's own (film on by default, as the Overview route passes it): the strip says "Healthy" here as there, never "no releases" (R5-DES-6) -->
<FleetGate>
	<!-- the frame before the fleet answers: the app's own name (it needs nothing), a bar where the build strip lands, then the ledger's own skeleton -->
	{#snippet loading()}
		<div class="w-full px-4 py-6 sm:px-6" data-app-detail>
			<header class="flex min-w-0 flex-col gap-3"><div class="flex min-w-0 items-center gap-3"><AppIdentity name={appName} size={24} showRepo="never" heading /></div><SkeletonBar width="w-full" height="h-9" /></header>
			<div class="mt-4 flex flex-col gap-4"><Shipped app={appName} state={state} waiting /></div>
		</div>
	{/snippet}
	<AppDetail {state} name={appName} tab="history" lean={page.url.searchParams.get('opt') === 'lean'} film={!['before', 'lean'].includes(page.url.searchParams.get('opt') ?? '')} />
</FleetGate>
