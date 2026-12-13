<svelte:options runes={true} />

<script lang="ts">
	/**
	 * LABEL UNAPPLIED (label-grouping r4, R3-UX-3). ROLE: a page with a QueryBar whose address names a label key no rollout carries
	 * (`?label.squad=x`: a typo or a stale shared link). The bar cannot hold the clause (it has no facet for it), so without this the page
	 * filtered nothing and said nothing. This draws the clause as the ONE chip every page uses for it (LabelChip, marked "not applied", with its x),
	 * and the x takes it out of the address. Pages without a bar (Apps, Home) draw the same chip through LabelChips. Why no existing component
	 * fits: LabelChips is fed applied clauses by its page; here the page only knows its key universe. Reference: QueryBar `.qb-in.unapplied`.
	 */
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import LabelChips from './LabelChips.svelte';
	import { parseLabelClauses, unappliedClauses, labelKeyOf, paramOf } from '$lib/labels/labels';
	import { queryString } from '$lib/components/filter/filter-model';
	let { universe, taken = new Set<string>(), ready = true, class: className = '' }: {
		/** the page's UNFILTERED key universe */
		universe: readonly { key: string }[];
		taken?: ReadonlySet<string>;
		/** the rows have loaded: a real key must not flash as unapplied */
		ready?: boolean;
		class?: string;
	} = $props();
	const un = $derived(unappliedClauses(parseLabelClauses(page.url.searchParams, taken), universe, taken, ready));
	function clear(tokenKey: string) {
		const p = new URLSearchParams(page.url.searchParams);
		const k = paramOf(labelKeyOf(tokenKey, taken));
		p.delete(k); p.delete(k + '!');
		void goto(page.url.pathname + queryString(p), { replaceState: true, keepFocus: true, noScroll: true });
	}
</script>

{#if un.length}<div class={className} data-label-unapplied><LabelChips clauses={[]} unapplied={un} onclear={clear} /></div>{/if}
