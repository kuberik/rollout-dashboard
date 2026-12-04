<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R1 TRACK (rollouts-alt r1). Role: where ONE change is on its app's own environments, one line, 24px tall: dev -> staging -> prod.
	 * Why not StopTrack: it draws the state mark inside the current pill; here the row's single state mark sits in the state column (one mark per
	 * object), so the track shows only PROGRESS: a passed stop is the film's dot + its word, the stop the change is at is the raised pill, a stop
	 * still ahead is the dashed pill. Borrows StopTrack / EnvRow--film's proportions (24 tall, radius 6, 16px hairline joins) and FilmMark's dot and ring.
	 * `×N` after a tier = the change is at N places of it (regions). Phone: the same strip, never wrapped.
	 */
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import type { R1Track } from './r1-model';
	let { track }: { track: R1Track } = $props();
</script>

<span class="tr" data-r1-track>
	{#each track.stops as s, i (s.tier)}
		{#if i > 0}<span class="jn" class:solid={s.kind !== 'next'}></span>{/if}
		<span class="st {s.kind}" data-stop={s.tier} data-stop-kind={s.kind} title={s.kind === 'done' ? `${s.tier}: passed` : s.kind === 'here' ? `${s.tier}: here` : `${s.tier}: next`}>
			{#if s.kind === 'done'}<FilmMark mark="done" />{/if}<span class="w">{s.tier}</span>{#if s.n > 1}<span class="n">×{s.n}</span>{/if}
		</span>
	{/each}
</span>

<style>
	.tr { display: inline-flex; align-items: center; min-width: 0; white-space: nowrap; }
	.st { display: inline-flex; align-items: center; gap: 2px; height: 24px; border-radius: 6px; border: 1px solid transparent; font-size: 12px; font-weight: 500; line-height: 16px; color: var(--k-fg-muted); }
	.st.done { padding: 0 4px 0 0; }
	.st.here { padding: 0 8px; background: var(--k-surface); border-color: var(--k-line-strong); box-shadow: 0 1px 2px color-mix(in oklab, var(--k-fg) 8%, transparent); color: var(--k-fg); }
	.st.next { padding: 0 8px; border: 1px dashed var(--k-line); color: var(--k-fg-subtle); }
	.n { margin-left: 4px; font-weight: 400; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.jn { flex: none; width: 12px; height: 1px; background: var(--k-line); }
	.jn.solid { background: var(--k-line-strong); }
</style>
