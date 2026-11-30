<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE ENVIRONMENT STATE LINE + BAR (r39 kit parts/envtile.js `envStateLine` + `envBar`), extracted from EnvTile so the Environments tile and the
	 * single Environment page's header draw the SAME two lines: ONE state line (the worst fact leads in its ink, the rest muted, on a 16px mark
	 * column) and ONE proportional bar (one fill per state, healthy neutral). Nothing is decided here: the model is environments-page.ts.
	 */
	import { hueInk, TONE } from '$lib/view-models/state-tone';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { barSegments, type EnvTile } from './environments-page';

	let { tile }: { tile: Pick<EnvTile, 'mark' | 'markRecovered' | 'lead' | 'parts' | 'calm' | 'label' | 'failing' | 'waiting' | 'moving' | 'rest'> } = $props();
	const segs = $derived(barSegments(tile));
	/** bar segment key -> fill (the table's solids; `r` rest stays the neutral line in CSS) */
	const FILL: Record<string, string | undefined> = { f: TONE.failed.solid, w: TONE.held.solid, m: TONE.deploying.solid };
</script>

<p class="et-state">
	<span class="et-mk">
		{#if tile.mark === 'rest'}<StatusMark state="newest" />
		{:else if tile.mark === 'approval-yours'}<StatusMark state="approval" tone="held" />
		{:else if tile.mark === 'approval'}<StatusMark state="approval" tone="neutral" />
		{:else}<StatusMark state={tile.mark} recovered={tile.markRecovered} />{/if}
	</span>
	<span class="et-lead {hueInk(tile.lead.ink)}" data-truth="state-lead">{tile.lead.text}{#if tile.lead.you}{' '}<span class="text-held">({tile.lead.you})</span>{/if}</span>
	{#if tile.parts.length}<span class="et-rest">{#each tile.parts as p, i (i)}{#if i}<span aria-hidden="true">{' · '}</span>{/if}{p.text}{#if p.you}{' '}<span class="text-held">({p.you})</span>{/if}{/each}</span>{/if}
</p>

<div class="et-bar" class:ok={tile.calm} role="img" aria-label={tile.label}>
	{#each segs as s (s.k)}<i class={s.k} style="--g:{s.v};{FILL[s.k] ? `background:${FILL[s.k]}` : ''}" title={String(s.v)}></i>{/each}
</div>

<style>
	/* film treatment (ship-envs 2026-11-30): the state counts at the film's state-word size, 16px, on the 16px mark column */
	.et-state { display: flex; align-items: center; flex-wrap: wrap; column-gap: 8px; min-width: 0; font-size: 16px; line-height: 24px; color: var(--k-fg-muted); }
	.et-mk { width: 16px; height: 24px; display: inline-grid; place-items: center; flex: none; }
	.et-lead { font-weight: 500; }
	.et-rest { min-width: 0; }
	.et-bar { display: flex; gap: 2px; height: 6px; border-radius: 3px; overflow: hidden; background: var(--k-subtle); }
	.et-bar i { display: block; height: 100%; flex: var(--g) var(--g) 0; }
	.et-bar .r { background: var(--k-line-strong); }
	.et-bar.ok { background: var(--k-line-strong); }
</style>
