<svelte:options runes={true} />

<script lang="ts" module>
	/** what leads a chip: an icon, a state dot (the WaveMark the strips draw), or an env tag (the Chip env role) */
	export type QuickLead = { icon: 'user' | 'approval' | 'check' } | { dot: 'failed' | 'held' | 'approval' | 'deploying' | 'checking' } | { env: string };
	export type QuickItem = { id: string; label: string; /** null: a chip with no count (a page that says the count once elsewhere) */ count: number | null; active: boolean; /** the count is not known yet (drawn as a quiet dash, never a wrong number) */ pending?: boolean; lead?: QuickLead; /** the accessible name when the label is empty (an env-tag chip) */ name?: string };
</script>

<script lang="ts">
	/**
	 * QUICK FILTERS: the one row of preset chips beside a QueryBar (rollouts r6 "saved views", /changes quick filters).
	 * ROLE: each chip is only a preset QUERY the page owns; pressing it writes or removes its token in the bar, so the bar stays the
	 * one filter source. Anatomy (rollouts r6, 1802e88a0, signed with Luka 18:20): 32 tall (44 on a phone), r6, 12/500 muted label with a
	 * leading 16px icon or a state dot, the count muted (subtle, 400, tabular), the ACTIVE chip filled on the surface with the strong line
	 * and fg ink. Lifted out of RolloutsR6.svelte so both pages draw the same chip (coordinator 2026-12-04).
	 * The row wraps (a phone shows every chip); a page puts it on the same row as its bar when it fits.
	 */
	import { UserOutline, UserCircleOutline, CheckOutline } from 'flowbite-svelte-icons';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { envTheme } from '$lib/components/new/rollout-view';
	let { items, onpick, label = 'Quick filters', role = 'group', class: className = '' }: { items: readonly QuickItem[]; onpick: (id: string) => void; label?: string; /** 'tablist' where exactly one view is active (rollouts r6); 'group' for toggles */ role?: 'group' | 'tablist'; class?: string } = $props();
</script>

<div class="qfs {className}" {role} aria-label={label} data-quick-filters>
	{#each items as v (v.id)}
		<button type="button" class="qft" role={role === 'tablist' ? 'tab' : undefined} aria-selected={role === 'tablist' ? v.active : undefined} aria-pressed={role === 'group' ? v.active : undefined} data-quick={v.id} data-view={v.id} aria-label="{v.name ?? v.label}{v.count === null ? '' : ` ${v.pending ? 'loading' : v.count}`}" aria-busy={v.pending || undefined} onclick={() => onpick(v.id)}>
			{#if v.lead && 'icon' in v.lead}
				{#if v.lead.icon === 'user'}<UserOutline class="qfi" size="sm" aria-hidden="true" />{:else if v.lead.icon === 'approval'}<UserCircleOutline class="qfi" size="sm" aria-hidden="true" />{:else}<CheckOutline class="qfi" size="sm" aria-hidden="true" />{/if}
			{:else if v.lead && 'dot' in v.lead}<span class="qfd"><WaveMark mark={waveMark([{ state: v.lead.dot }])} /></span>
			{:else if v.lead && 'env' in v.lead}<span class="qfe"><Chip role="env" theme={envTheme(v.lead.env)} label={v.lead.env} /></span>{/if}
			{v.label}{#if v.count !== null}<span class="qfn">{v.pending ? '–' : v.count.toLocaleString('en-US')}</span>{/if}
		</button>
	{/each}
</div>

<style>
	.qfs { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-width: 0; }
	.qft { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 6px; border: 1px solid transparent; background: transparent; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); white-space: nowrap; cursor: pointer; }
	.qft:hover { background: var(--k-hover); }
	.qft[aria-selected='true'], .qft[aria-pressed='true'] { background: var(--k-surface); border-color: var(--k-line-strong); color: var(--k-fg); }
	.qft :global(.qfi) { width: 16px; height: 16px; color: var(--k-fg-subtle); flex: none; }
	.qfd { display: inline-flex; margin: 0 -4px 0 -5px; }
	.qfe { display: inline-flex; }
	.qft:focus-visible { outline: 2px solid var(--k-focus, var(--k-active)); outline-offset: 2px; }
	.qfn { font-weight: 400; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	@media (max-width: 639.98px) { .qft { height: 44px; } }
</style>
