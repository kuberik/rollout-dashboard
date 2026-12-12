<svelte:options runes={true} />

<script lang="ts">
	/**
	 * LABEL ROW (label-grouping lane B, 2026-12-12). ROLE: the one toolbar row of a list page that has no QueryBar (Home, Apps, Environments):
	 * the shared LabelControl (Group menu, Label menu, removable chips) wired to the URL `label.*` params that FleetGate `labels` filters by.
	 * Why no existing component fits: LabelControl is state-free on purpose, and each of these pages would otherwise copy the same
	 * URL glue. Reference: the Rollouts toolbar row (`.vr`: 32px ghost menus, 4px apart, 16px under it). The row is not drawn when the fleet
	 * carries no visible label key, so a fleet without labels sees today's page unchanged. `by` = the page's remembered group-by
	 * (group-by.svelte.ts); without it the row is filter-only (Environments).
	 */
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
	import LabelControl from '$lib/components/labels/LabelControl.svelte';
	import { clausesOfParams, toggleLabelParam, clearLabelParam } from './label-page';
	import { queryString } from '$lib/components/filter/filter-model';
	let { by, noun = 'rollout' }: { by?: { key: string; set: (k: string) => void }; noun?: string } = $props();
	const universe = $derived(liveSource()?.labelUniverse ?? []);
	const clauses = $derived(clausesOfParams(page.url.searchParams));
	const go = (p: URLSearchParams) => goto(page.url.pathname + queryString(p), { replaceState: true, keepFocus: true, noScroll: true });
</script>

{#if universe.length}
	<div class="mb-4 flex min-w-0 items-center" data-label-row>
		<LabelControl {universe} {clauses} {noun} chips phoneWord={!clauses.length} groupBy={by?.key ?? ''} ongroup={by ? (k) => by.set(k) : undefined}
			ontoggle={(k, v) => go(toggleLabelParam(page.url.searchParams, k, v))} onclear={(k) => go(clearLabelParam(page.url.searchParams, k))} />
	</div>
{/if}
