<script lang="ts">
	/** r34 — Rollouts on its real route (owner ruling 2026-11-01: the redesign replaces the page here; no /lab/new path). */
	import { page } from '$app/state';
	import { pageTitle } from '$lib/page-title';
	import { scenarioOf } from '$lib/components/new/scenario';
	import Rollouts from '$lib/components/new/Rollouts.svelte';
	/* exp/rollouts-improve (2026-12-04): the page improved in place is the default; the previous default stays at ?opt=before (verbatim markup) */
	import RolloutsBefore from '$lib/components/new/RolloutsBefore.svelte';
	/* rollouts-alt (Luka 2026-12-04 11:56, "give me 3 alternatives"): ?opt=r1 deployments feed, ?opt=r2 by stage, ?opt=r3 needs you / moving / settled (WHY.md) */
	import RolloutsR1 from '$lib/components/new/rollouts-alt/RolloutsR1.svelte';
	import RolloutsR2 from '$lib/components/new/rollouts-alt/RolloutsR2.svelte';
	import RolloutsR3 from '$lib/components/new/rollouts-alt/RolloutsR3.svelte';
	import FleetGate from '$lib/components/new/FleetGate.svelte';
	const state = $derived(scenarioOf(page.url));
	const opt = $derived(page.url.searchParams.get('opt'));
	const before = $derived(opt === 'before');
</script>

<svelte:head><title>{pageTitle('Rollouts')}</title></svelte:head>
<FleetGate>{#if before}<RolloutsBefore {state} />{:else if opt === 'r1'}<RolloutsR1 {state} />{:else if opt === 'r2'}<RolloutsR2 {state} />{:else if opt === 'r3'}<RolloutsR3 {state} />{:else}<Rollouts {state} />{/if}</FleetGate>
