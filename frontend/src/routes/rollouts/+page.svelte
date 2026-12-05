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
	/* rollouts-alt-2 (Luka 2026-12-04 12:21, "focus on rollout name / environment ... the searchbar"): ?opt=r4 directory, ?opt=r5 views, ?opt=r6 search + preview */
	import RolloutsR4 from '$lib/components/new/rollouts-alt/RolloutsR4.svelte';
	import RolloutsR5 from '$lib/components/new/rollouts-alt/RolloutsR5.svelte';
	import RolloutsR6 from '$lib/components/new/rollouts-alt/RolloutsR6.svelte';
	import FleetGate from '$lib/components/new/FleetGate.svelte';
	const state = $derived(scenarioOf(page.url));
	const opt = $derived(page.url.searchParams.get('opt'));
	/* Luka 2026-12-05: r6 (search + preview) is the default; ?opt=before is the previous default; ?opt=before0 the older verbatim page */
	const before = $derived(opt === 'before0');
	const prev = $derived(opt === 'before');
</script>

<svelte:head><title>{pageTitle('Rollouts')}</title></svelte:head>
<FleetGate>{#if before}<RolloutsBefore {state} />{:else if prev}<Rollouts {state} />{:else if opt === 'r1'}<RolloutsR1 {state} />{:else if opt === 'r2'}<RolloutsR2 {state} />{:else if opt === 'r3'}<RolloutsR3 {state} />{:else if opt === 'r4'}<RolloutsR4 {state} />{:else if opt === 'r5'}<RolloutsR5 {state} />{:else if opt === 'r6'}<RolloutsR6 {state} />{:else}<RolloutsR6 {state} />{/if}</FleetGate>
