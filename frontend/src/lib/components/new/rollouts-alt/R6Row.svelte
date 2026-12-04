<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R6 ROW (rollouts-alt r6, Linear's finder row; spec ROW-SPEC-r6). Role: ONE rollout in the compact finder list, 44px, one line, selectable.
	 *   A identity   name . env tag . region (muted, ellipsis)              one cell
	 *   B state      one dot (this place) + ONE word; the reason only for failing / waiting
	 *   C where      the app's places in THIS tier: a small dot per wave + "k of N" when the tier has more than one place
	 *   D time       age, right
	 * The four columns are a subgrid of the list (RolloutsR6 .rows), so each sits at ONE x down the list. Phone (< 640): line one = name . tag .
	 * region ... age, line two = dot + word (+ reason); C is hidden; 56px.
	 * Why not RolloutGrid's row / ChangeRowItem: those carry the change and a track (48+ px, 6 facts); a finder row is only "which one is it, is it OK,
	 * where else is it", the rest lives in the preview. References: film-overview Builds rows (dot . tag + region . word at one x) and the film
	 * rollback banner's Health-check rows (mark . name 14/500 . meta 13 muted . word right). The row is ONE real link; RolloutsR6 intercepts the
	 * click to select (>= 1024) or open the sheet (below); a modified click follows the link.
	 */
	import WaveMark from '$lib/components/WaveMark.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { envTheme } from '../rollout-view';
	import { stateWord, reasonOf, markOf, type Where } from './r6-model';
	import type { DirItem } from './dir-model';

	let { item, selected = false, where = null, onselect }: { item: DirItem; selected?: boolean; where?: Where | null; onselect?: (key: string, e: MouseEvent) => void } = $props();
	function click(e: MouseEvent) {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
		e.preventDefault();
		onselect?.(item.key, e);
	}
	const word = $derived(stateWord(item));
	/* m1: a waiting (approval) row's reason repeats the preview's statement, so only failing keeps one */
	const reason = $derived(item.state === 'waiting' ? '' : reasonOf(item));
	const mark = $derived(markOf(item));
	/* m2: a wave that has not reached a state would draw a hollow dotted ring (a speck); only reached waves get a mark, the rest is "k of N" */
	const reached = (m: { slices: { kind: string }[] }) => m.slices.some((x) => x.kind !== 'notreached' && x.kind !== 'notaffected');
</script>

<li class="r" data-r6-row data-key={item.key} data-state={item.state} data-selected={selected ? '' : undefined}>
	<a href={item.href} class="in" aria-current={selected ? 'true' : undefined} onclick={click} data-r6-link>
		<span class="id" data-col="a"><span class="nm">{item.name}</span><Chip role="env" theme={envTheme(item.tier)} label={item.tier} wide />{#if item.place}<span class="pl">{item.place}</span>{/if}</span>
		<span class="sn" data-col="b"><span class="mk"><WaveMark {mark} /></span><span class="wd" data-state-word>{word}</span>{#if reason}<span class="dt">{reason}</span>{/if}</span>
		<span class="wh" data-col="c">{#if where}{#each where.marks as m, i (i)}{#if reached(m)}<WaveMark mark={m} />{/if}{/each}{#if where.n > 1}<span class="kn">{where.k} of {where.n}</span>{/if}{/if}</span>
		<span class="ag" data-col="d">{item.age}</span>
	</a>
</li>

<style>
	.r { min-width: 0; }
	.in { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; column-gap: 16px; row-gap: 2px; min-height: 56px; padding: 8px 16px; box-sizing: border-box; border-top: 1px solid var(--k-line-subtle); color: inherit; text-decoration: none; min-width: 0; }
	:global(.r:first-child) .in { border-top: 0; }
	.in:hover { background: var(--k-hover); }
	.in:focus-visible { outline: 2px solid var(--k-focus); outline-offset: -2px; }
	.r[data-selected] .in { background: var(--k-hover); box-shadow: inset 0 0 0 1px var(--k-line-strong); }
	/* A: name, tag, region in ONE cell, gap 8; the region gives way first, then the name (ellipsis, never a wrap) */
	.id { display: flex; align-items: center; gap: 8px; min-width: 0; white-space: nowrap; grid-column: 1; grid-row: 1; }
	.nm { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: -0.004em; color: var(--k-fg); }
	.id :global(.chip) { flex: none; }
	.pl { flex: 0 1000 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	/* B: the dot, ONE word (12/500), the reason (12/400 subtle) */
	.sn { grid-column: 1 / -1; grid-row: 2; display: flex; align-items: center; gap: 4px; min-width: 0; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg); }
	.mk { display: inline-flex; flex: none; margin: 0 0 0 -4px; }
	.wd { flex: none; white-space: nowrap; }
	.dt { flex: 0 1 auto; margin-left: 4px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 400; color: var(--k-fg-subtle); }
	.wh { display: none; }
	.ag { grid-column: 2; grid-row: 1; font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; }
	@media (min-width: 640px) {
		.r { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; }
		.in { grid-column: 1 / -1; grid-template-columns: subgrid; padding: 0; min-height: 44px; row-gap: 0; }
		.id { grid-column: 2; grid-row: auto; }
		.sn { grid-column: 3; grid-row: auto; }
		.wh { grid-column: 4; min-width: 0; overflow: hidden; display: flex; align-items: center; white-space: nowrap; font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); }
		.wh :global(.wm) { margin: 0 -3px; }
		.wh :global(.wm:first-child) { margin-left: -4px; }
		.kn { margin-left: 10px; font-variant-numeric: tabular-nums; }
		.ag { grid-column: 5; grid-row: auto; }
		.mk { margin-left: -4px; }
	}
	@media (min-width: 1024px) and (max-width: 1279.98px) {
		.wh { display: none; }
	}
</style>
