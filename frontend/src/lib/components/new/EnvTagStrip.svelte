<svelte:options runes={true} />

<script lang="ts" module>
	import { waveMark, type WaveMark as Mark, type MarkSiteState } from '$lib/view-models/wave-mark';
	import { beadRank } from '$lib/view-models/severity';
	import type { RepoCell } from '$lib/view-models/repo-card';
	export type EnvTag = { tier: string; word: string; mark: Mark | null };
	const SITE: Record<string, MarkSiteState> = { failed: 'failed', 'approval-yours': 'approval-yours', approval: 'approval', held: 'held', deploying: 'deploying', checking: 'checking', healthy: 'done', landed: 'done' };
	/** a change's RepoCells (Attention's drawing) as tags: the worst bead's mark where the change is, done before it, not reached after.
	 *  The refs inside the old pills are dropped: the card's identity line already names the change (one fact, once). */
	export function tagsOfCells(cells: readonly RepoCell[]): EnvTag[] {
		const at = cells.map((c) => c.beads.length ? c.beads.reduce((a, b) => (beadRank(a.state) <= beadRank(b.state) ? a : b)) : null);
		const furthest = at.reduce((m, b, i) => (b ? i : m), -1);
		return cells.map((c, i) => {
			const b = at[i];
			if (b) return { tier: c.label, word: b.state, mark: waveMark([{ state: SITE[b.state] ?? 'done', recovered: b.state === 'failed' && b.recovered }]) };
			return { tier: c.label, word: i < furthest ? 'passed' : 'not reached', mark: waveMark([{ state: i < furthest ? 'done' : 'notreached' }]) };
		});
	}
</script>

<script lang="ts">
	/**
	 * ENV TAG STRIP. ROLE: where a change (or an app's changes) is on the path, as the film draws it: an 11/600 caps tag per env, each
	 * with its 6px WaveMark dot (exp/wavemark: no badge in a pill). Used by the /changes by-app rows and the Attention card's drawing.
	 * WHY NEW: EnvRow draws lowercase pills with refs inside (the r39 bead row), which the film never draws; the tag + dot is the film's
	 * env strip (FILM-BAR §1 tag role, §5b no new shapes). Reference: the film's DEV/STAGING/PROD tags, the Apps f3 row strip.
	 */
	import WaveMark from '$lib/components/WaveMark.svelte';
	let { tags, class: className = '' }: { tags: readonly EnvTag[]; class?: string } = $props();
</script>

<span class="ets {className}" data-strip>
	{#each tags as m (m.tier)}
		<span class="ets-env" data-tier={m.tier} title="{m.tier}: {m.word}"><span class="t-label text-fg-muted">{m.tier}</span>{#if m.mark}<WaveMark mark={m.mark} />{/if}</span>
	{/each}
</span>

<style>
	.ets { display: inline-flex; align-items: center; gap: 16px; white-space: nowrap; }
	.ets-env { display: inline-flex; align-items: center; gap: 4px; }
</style>
