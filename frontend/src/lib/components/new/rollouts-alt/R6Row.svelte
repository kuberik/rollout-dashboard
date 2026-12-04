<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R6 ROW (rollouts-alt r6, Linear's finder row; spec ROW-SPEC-r6). Role: ONE rollout in the compact finder list, 44px, one line, selectable.
	 *   A name       14/500, ellipsis (its own column: the env tag after it sits at ONE x down the list, Luka 18:20)
	 *   B env        the env tag, then the region as muted text (ellipsis)
	 *   C state      one dot (this place) + ONE word; the reason only for failing / waiting
	 *   D where      ONE dot (the tier's worst place, never a split pie) + "k of N regions" when the tier has more than one place
	 *   E time       age, right
	 * The five columns are a subgrid of the list (RolloutsR6 .rows), so each sits at ONE x down the list. Fixed heights (44 / 56 phone: the list is virtual). Phone (< 640): line one = name . tag .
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
</script>

<li class="r" data-r6-row data-key={item.key} data-state={item.state} data-selected={selected ? '' : undefined} data-nowhere={where ? undefined : ''} data-reason={reason ? '' : undefined}>
	<a href={item.href} class="in" aria-current={selected ? 'true' : undefined} onclick={click} data-r6-link>
		<span class="id"><span class="nm" data-col="a">{item.name}</span><span class="ev" data-col="env"><Chip role="env" theme={envTheme(item.tier)} label={item.tier} wide />{#if item.place}<span class="pl">{item.place}</span>{/if}</span></span>
		<span class="sn" data-col="b"><span class="mk"><WaveMark {mark} /></span><span class="wd" data-state-word>{word}</span>{#if reason}<span class="dt">{reason}</span>{/if}</span>
		<span class="wh" data-col="c" title={where?.title}>{#if where}<WaveMark mark={where.mark} /><span class="kn"><span class="kl">{where.k} of {where.n} regions on the newest</span><span class="ks">{where.k}/{where.n} on newest</span></span>{/if}</span>
		<span class="ag" data-col="d">{item.age}</span>
	</a>
</li>

<style>
	.r { min-width: 0; }
	.in { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; column-gap: 16px; row-gap: 2px; height: 56px; padding: 8px 16px; box-sizing: border-box; border-top: 1px solid var(--k-line-subtle); color: inherit; text-decoration: none; min-width: 0; }
	:global(.r:first-child) .in { border-top: 0; }
	.in:hover { background: var(--k-hover); }
	.in:focus-visible { outline: 2px solid var(--k-focus); outline-offset: -2px; }
	.r[data-selected] .in { background: var(--k-hover); box-shadow: inset 0 0 0 1px var(--k-line-strong); }
	/* phone: name, tag, region on line one in ONE flex cell; the region gives way first, then the name (ellipsis, never a wrap). >= 640 the cell dissolves into columns A and B */
	.id { display: flex; align-items: center; gap: 8px; min-width: 0; white-space: nowrap; grid-column: 1; grid-row: 1; }
	.ev { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 0 1000 auto; }
	.nm { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: -0.004em; color: var(--k-fg); }
	.ev :global(.chip) { flex: none; }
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
		.in { grid-column: 1 / -1; grid-template-columns: subgrid; padding: 0; height: 44px; row-gap: 0; }
		.id { display: contents; }
		.nm { grid-column: 2; grid-row: auto; }
		.ev { grid-column: 3; grid-row: auto; }
		.sn { grid-column: 4; grid-row: auto; }
		.wh { grid-column: 5; min-width: 0; overflow: hidden; display: flex; align-items: center; white-space: nowrap; font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); }
		.wh :global(.wm) { margin: 0 0 0 -4px; }
		/* D4: no where mark = the reason runs into column C, so a failing reason is not clipped beside empty space */
		.r[data-nowhere] .sn { grid-column: 4 / 6; }
		.r[data-nowhere] .wh { display: none; }
		.kn { margin-left: 0; font-variant-numeric: tabular-nums; }
		.ks { display: none; }
		.ag { grid-column: 6; grid-row: auto; }
		.mk { margin-left: -4px; }
	}
	@media (min-width: 1024px) and (max-width: 1279.98px) {
		.wh { display: none; }
		.sn { grid-column: 4 / 6; }
	}
	/* tight (< 1536): "2/3 regions" */
	@media (max-width: 1535.98px) { .kl { display: none; } .ks { display: inline; } }
	/* N3 (AD r8): from 640 to 1535 a row with a failing reason gives the where column to the reason (the reason outranks the count; the preview
	   strip still draws the places) */
	@media (min-width: 640px) and (max-width: 1535.98px) { .r[data-reason] .sn { grid-column: 4 / 6; } .r[data-reason] .wh { display: none; } }
</style>
