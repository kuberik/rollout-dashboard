<svelte:options runes={true} />

<script lang="ts">
	/**
	 * LABEL CONTROL (label-grouping, 2026-12-12; owner: "group and filter by the labels on the Rollout, one shared control on every page").
	 * ROLE: the ONE toolbar control for Kubernetes labels. Two buttons (each is ToolbarMenu: icon + one word):
	 *   Group  a radio menu: None + every visible label key; the page groups its list by the chosen key (remembered per page by the page).
	 *   Label  a checkbox menu: each visible key with its values and counts; ticking a value filters by `key = value` (any of within a key, all keys).
	 * Either button is absent when the page does not give its handler (`ongroup` / `ontoggle`): Activity and Fleet use Label only, a page with
	 * a QueryBar passes an `ontoggle` that writes `team:payments` tokens into the bar (the bar is the one filter source there). A page WITHOUT a bar
	 * sets `chips` and the active filters show as removable FilterChips next to the buttons; its state is the URL `label.*` params (labels.ts).
	 * The key universe is the UNFILTERED rows' (FleetGate `labelUniverse`), so a menu never shrinks to the filtered set.
	 * Why no existing component fits: QueryBar is free text with fixed facets; QuickFilters are fixed presets; nothing offers keys that only the
	 * data knows. It reuses ToolbarMenu (the sort menu's look), FilterChip (the removable chip), spelled-out words. No colour for state.
	 */
	import { LayersOutline, TagOutline, CheckOutline, MinusOutline } from 'flowbite-svelte-icons';
	import FilterChip from '$lib/components/FilterChip.svelte';
	import ToolbarMenu from './ToolbarMenu.svelte';
	import { shortKey, tokenKeyOf, countWord, type LabelKey } from '$lib/labels/labels';
	import type { Clause } from '$lib/components/filter/filter-model';

	type Props = {
		/** every visible label key and its values over ALL the page's rows */
		universe: readonly LabelKey[];
		/** the page's own facet keys (a label key that equals one is spelt `label.<key>` in a clause) */
		taken?: ReadonlySet<string>;
		/** the key the page groups by ('' = none); the Group button shows only with `ongroup` */
		groupBy?: string;
		ongroup?: (key: string) => void;
		/** the label clauses now applied (clause key = token key); the Label button shows only with `ontoggle` */
		clauses?: readonly Clause[];
		/** a value was ticked or unticked: (label key, value) */
		ontoggle?: (key: string, value: string) => void;
		/** draw the active filters as removable chips beside the buttons (pages without a QueryBar) */
		chips?: boolean;
		/** a chip's x: the clause's token key */
		onclear?: (tokenKey: string) => void;
		/** the noun a count speaks of in the Label menu ("rollout"), default "rollout" */
		noun?: string;
		/** keep the button words on a phone (the control has a row of its own there); false = icon only, for a crowded toolbar */
		phoneWord?: boolean;
	};
	let { universe, taken = new Set<string>(), groupBy = '', ongroup, clauses = [], ontoggle, chips = false, onclear, noun = 'rollout', phoneWord = true }: Props = $props();

	const clauseOfKey = (key: string) => clauses.find((c) => c.key === tokenKeyOf(key, taken));
	/** the values the filter KEEPS (an `is` clause): ticked */
	const picked = (key: string): string[] => { const c = clauseOfKey(key); return c && c.op === 'is' ? c.values : []; };
	/** the values a `not` clause leaves out: drawn as excluded (minus), never as ticked (R1-QA-6) */
	const excluded = (key: string): string[] => { const c = clauseOfKey(key); return c && c.op === 'not' ? c.values : []; };
	const nSel = $derived(clauses.reduce((n, c) => n + c.values.length, 0));
	const groupWord = $derived(groupBy ? `Group: ${shortKey(groupBy)}` : 'Group');
	/* the Label button is ONE word, always: what is picked is already on screen (a bar token, or the chips beside it), so it never repeats it (R1-DES-4);
	   a set filter only darkens its ink */
	const labelWord = 'Label';
	/** a clause key back to the label key the universe knows */
	const keyOfClause = (tk: string) => universe.find((k) => tokenKeyOf(k.key, taken) === tk)?.key ?? tk;
</script>

{#if universe.length}
	<div class="lc" data-label-control>
		{#if ongroup}
			<ToolbarMenu icon={LayersOutline} text={groupWord} ariaLabel={groupBy ? `Group by ${groupBy}` : 'Group by label'} title="Group by a label" menuLabel="Group by" active={!!groupBy} fixedWidth {phoneWord} data-label-group>
				{#snippet children(close)}
					<button type="button" role="menuitemradio" aria-checked={!groupBy} class="si" data-group-key="" onclick={() => { ongroup(''); close(); }}><span class="sc">{#if !groupBy}<CheckOutline class="vi" size="sm" aria-hidden="true" />{/if}</span>None</button>
					{#each universe as k (k.key)}
						<button type="button" role="menuitemradio" aria-checked={groupBy === k.key} class="si" data-group-key={k.key} onclick={() => { ongroup(k.key); close(); }}><span class="sc">{#if groupBy === k.key}<CheckOutline class="vi" size="sm" aria-hidden="true" />{/if}</span><span class="kn">{k.key}</span></button>
					{/each}
				{/snippet}
			</ToolbarMenu>
		{/if}
		{#if ontoggle}
			<ToolbarMenu icon={TagOutline} text={labelWord} ariaLabel={nSel ? `Label filter, ${nSel} selected` : 'Filter by label'} title="Filter by a label" menuLabel="Filter by label" subtle={nSel > 0} {phoneWord} align="left" data-label-filter>
				{#snippet children()}
					{#each universe as k (k.key)}
						<div role="group" aria-label={k.key} class="kg">
							<div class="kh" aria-hidden="true">{k.key}</div>
							{#each k.values as v (v.value)}
								{@const on = picked(k.key).includes(v.value)}
								{@const off = excluded(k.key).includes(v.value)}
								<button type="button" role="menuitemcheckbox" aria-checked={on} class="si" data-label-value="{k.key}={v.value}" data-excluded={off || undefined} aria-label="{k.key} {v.value}, {off ? 'excluded, ' : ''}{countWord(v.rows, noun)}" onclick={() => ontoggle(k.key, v.value)}><span class="sc">{#if on}<CheckOutline class="vi" size="sm" aria-hidden="true" />{:else if off}<MinusOutline class="vi" size="sm" aria-hidden="true" />{/if}</span><span class="kn">{v.value}</span><span class="kc">{v.rows.toLocaleString('en-US')}</span></button>
							{/each}
						</div>
					{/each}
				{/snippet}
			</ToolbarMenu>
		{/if}
		{#if chips && clauses.length}
			<div class="lch" data-label-chips>
				{#each clauses as c (c.key)}
					<FilterChip removable label="{c.op === 'not' ? 'not ' : ''}{keyOfClause(c.key)}: {c.values.join(', ')}" title="Remove {keyOfClause(c.key)}" onclick={() => onclear?.(c.key)} />
				{/each}
			</div>
		{/if}
	</div>
{/if}

<style>
	.lc { display: flex; align-items: center; gap: 4px; min-width: 0; }
	.lch { display: flex; flex-wrap: wrap; gap: 4px; }
	.kn { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.kc { margin-left: auto; padding-left: 16px; min-width: 3.5ch; box-sizing: content-box; text-align: right; color: var(--k-fg-subtle); font-size: 12px; font-variant-numeric: tabular-nums; }
	.kg + .kg { margin-top: 4px; padding-top: 4px; border-top: 1px solid var(--k-line-subtle); }
	.kh { padding: 4px 12px 2px 4px; font-size: 11px; line-height: 16px; font-weight: 500; color: var(--k-fg-subtle); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
