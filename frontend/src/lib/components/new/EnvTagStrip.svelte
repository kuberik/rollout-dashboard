<svelte:options runes={true} />

<script lang="ts" module>
	import { beadRank } from '$lib/view-models/severity';
	import type { MarkSiteState } from '$lib/view-models/wave-mark';
	import type { RepoCell } from '$lib/view-models/repo-card';
	export type EnvTag = { tier: string; word: string; state: MarkSiteState; recovered?: boolean };
	const SITE: Record<string, MarkSiteState> = { failed: 'failed', 'approval-yours': 'approval-yours', approval: 'approval', held: 'held', deploying: 'deploying', checking: 'checking', healthy: 'done', landed: 'done' };
	/** a change's RepoCells (Attention's drawing) as env pills: the worst bead's dot where the change is, done before it, not reached after.
	 *  The refs inside the old bead pills are dropped: the card's identity line already names the change (one fact, once). */
	export function tagsOfCells(cells: readonly RepoCell[]): EnvTag[] {
		const at = cells.map((c) => (c.beads.length ? c.beads.reduce((a, b) => (beadRank(a.state) <= beadRank(b.state) ? a : b)) : null));
		const furthest = at.reduce((m, b, i) => (b ? i : m), -1);
		return cells.map((c, i) => {
			const b = at[i];
			if (b) return { tier: c.label, word: b.state, state: SITE[b.state] ?? 'done', recovered: b.state === 'failed' && b.recovered };
			return { tier: c.label, word: i < furthest ? 'passed' : 'not reached', state: i < furthest ? 'done' : 'notreached' };
		});
	}
</script>

<script lang="ts">
	/**
	 * ENV PILL STRIP (by data). ROLE: where a change (or an app's changes) is on the path, drawn as the film's env strip: the shared
	 * EnvRow progression pills (lowercase env name + one 6px WaveMark dot, exp/wavemark: no badge in a pill), size M.
	 * It only MAPS `EnvTag`s to EnvRow cells; it draws nothing itself. Used by the /changes by-app rows and the Attention card's drawing.
	 * Reference: the film's env strip ("dev • Deployed" pills), EnvRow's own anatomy.
	 */
	import EnvRow, { type EnvCell } from '$lib/components/EnvRow.svelte';
	let { tags, class: className = '' }: { tags: readonly EnvTag[]; class?: string } = $props();
	const cells = $derived<EnvCell[]>(tags.map((t) => ({ key: t.tier, label: t.tier, title: `${t.tier}: ${t.word}`, sites: [{ key: t.tier, name: t.tier, wave: null, state: t.state, recovered: t.recovered, word: t.word }] })));
</script>

<EnvRow {cells} size="M" class={className} />
