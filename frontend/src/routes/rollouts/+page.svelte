<script lang="ts">
	/** r34 — Rollouts on its real route (owner ruling 2026-11-01: the redesign replaces the page here; no /lab/new path). */
	import { page } from '$app/state';
	import { pageTitle } from '$lib/page-title';
	import { scenarioOf } from '$lib/components/new/scenario';
	/* exp/rollouts-improve (2026-12-04): the page improved in place is the default; the previous default stays at ?opt=before (verbatim markup) */
	/* rollouts-alt (Luka 2026-12-04 11:56, "give me 3 alternatives"): ?opt=r1 deployments feed, ?opt=r2 by stage, ?opt=r3 needs you / moving / settled (WHY.md) */
	/* rollouts-alt-2 (Luka 2026-12-04 12:21, "focus on rollout name / environment ... the searchbar"): ?opt=r4 directory, ?opt=r5 views, ?opt=r6 search + preview */
	import RolloutsR6 from '$lib/components/new/rollouts-alt/RolloutsR6.svelte';
	import FleetGate from '$lib/components/new/FleetGate.svelte';
	const state = $derived(scenarioOf(page.url));
	const opt = $derived(page.url.searchParams.get('opt'));
	/* Luka 2026-12-05: r6 (search + preview) is the default; ?opt=before is the previous default; ?opt=before0 the older verbatim page */
	/* PERF (2026-12-06): only the default variant (R6) is imported eagerly. The other eight were static imports, so every visit to /rollouts
	 * (e.g. a Fleet cluster click) fetched ~130 dev modules / one big chunk for pages nobody opened. They load on demand behind ?opt=. */
	const alt: Record<string, () => Promise<{ default: import('svelte').Component<{ state: any }> }>> = {
		before0: () => import('$lib/components/new/RolloutsBefore.svelte'),
		before: () => import('$lib/components/new/Rollouts.svelte'),
		r1: () => import('$lib/components/new/rollouts-alt/RolloutsR1.svelte'),
		r2: () => import('$lib/components/new/rollouts-alt/RolloutsR2.svelte'),
		r3: () => import('$lib/components/new/rollouts-alt/RolloutsR3.svelte'),
		r4: () => import('$lib/components/new/rollouts-alt/RolloutsR4.svelte'),
		r5: () => import('$lib/components/new/rollouts-alt/RolloutsR5.svelte')
	};
	const loader = $derived(opt && Object.hasOwn(alt, opt) ? alt[opt] : null);
</script>

<svelte:head><title>{pageTitle('Rollouts')}</title></svelte:head>
<FleetGate>{#if loader}{#await loader() then m}{@const V = m.default}<V {state} />{/await}{:else}<RolloutsR6 {state} />{/if}</FleetGate>
