<script lang="ts">
	/** r34 — Rollouts on its real route (owner ruling 2026-11-01: the redesign replaces the page here; no /lab/new path). */
	import { page } from '$app/state';
	import { pageTitle } from '$lib/page-title';
	import { scenarioOf } from '$lib/components/new/scenario';
	import Rollouts from '$lib/components/new/Rollouts.svelte';
	/* exp/rollouts-improve (2026-12-04): the page improved in place is the default; the previous default stays at ?opt=before (verbatim markup) */
	import RolloutsBefore from '$lib/components/new/RolloutsBefore.svelte';
	import FleetGate from '$lib/components/new/FleetGate.svelte';
	const state = $derived(scenarioOf(page.url));
	const before = $derived(page.url.searchParams.get('opt') === 'before');
</script>

<svelte:head><title>{pageTitle('Rollouts')}</title></svelte:head>
<FleetGate>{#if before}<RolloutsBefore {state} />{:else}<Rollouts {state} />{/if}</FleetGate>
