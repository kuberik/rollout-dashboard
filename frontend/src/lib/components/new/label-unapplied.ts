/**
 * LABEL UNAPPLIED (label-grouping r5; R4-DES-3, R4-UX-2). ROLE: on a page with a QueryBar, an address that names a label key the ONE applied rule
 * (fleet-labels.svelte.ts: some rollout of the unfiltered fleet carries it, tool keys never) does not apply (`?label.squad=x`: a typo, a stale link, a tool key).
 * The bar cannot hold the clause as a facet token, so QueryBar draws it as a bar token marked "not applied" (its `unapplied` prop); this file only works the tokens out
 * and clears one from the address. Pages without a bar (Apps, Home) draw the same clause through LabelChips/LabelChip. Replaces the chip row under the toolbar
 * (it made the list jump and gave one kind of fact two shapes).
 */
import { page } from '$app/state';
import { goto } from '$app/navigation';
import { parseLabelClauses, unappliedClauses, labelKeyOf, paramOf } from '$lib/labels/labels';
import { appliedKeys, fleetReady } from '$lib/labels/fleet-labels.svelte';
import { queryString } from '$lib/components/filter/filter-model';

export type UnappliedToken = { /** the clause key (token key) */ key: string; /** the label key as written */ prop: string; not: boolean; vals: string };
export function unappliedTokens(params: URLSearchParams, taken: ReadonlySet<string> = new Set()): UnappliedToken[] {
	return unappliedClauses(parseLabelClauses(params, taken), appliedKeys(), taken, fleetReady()).map((c) => ({ key: c.key, prop: labelKeyOf(c.key, taken), not: c.op === 'not', vals: c.values.join(', ') }));
}
/** the x of a not-applied token: takes the clause out of the address */
export function clearUnapplied(tokenKey: string, taken: ReadonlySet<string> = new Set()): void {
	const p = new URLSearchParams(page.url.searchParams);
	const k = paramOf(labelKeyOf(tokenKey, taken));
	p.delete(k); p.delete(k + '!');
	void goto(page.url.pathname + queryString(p), { replaceState: true, keepFocus: true, noScroll: true });
}
