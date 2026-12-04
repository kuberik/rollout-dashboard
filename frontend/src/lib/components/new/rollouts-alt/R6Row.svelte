<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R6 ROW (rollouts-alt r6, Linear's finder row). Role: ONE rollout in the compact finder list, 40px, selectable.
	 *   mark . name | env tag + region | state word + detail                    age   (one x per column: a subgrid of the list)
	 * Why not RolloutGrid's row / ChangeRowItem: those carry the change, the state word and a track (48+ px, 6 facts); a finder row is only
	 * "which one is it, and is it OK" so the other facts live in the preview. References: the film row (mark first, name 14/500, the film env
	 * tag, age 12 subtle on the right). The row is ONE real link to the rollout: at >=1280 a click SELECTS (the preview shows it, Enter
	 * opens); below that, and for a modified click, the browser follows the link, so a phone tap navigates.
	 */
	import StatusMark from '$lib/components/StatusMark.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { envTheme } from '../rollout-view';
	import { wordText, type DirItem } from './dir-model';

	let { item, selected = false, split = false, onselect }: { item: DirItem; selected?: boolean; split?: boolean; onselect?: (key: string) => void } = $props();
	function click(e: MouseEvent) {
		if (!split || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
		e.preventDefault();
		onselect?.(item.key);
	}
	const word = $derived(wordText(item.word));
</script>

<li class="r" data-r6-row data-key={item.key} data-state={item.state} data-selected={selected ? '' : undefined}>
	<a href={item.href} class="in" aria-current={selected ? 'true' : undefined} onclick={click} data-r6-link>
		<span class="mk">{#if item.mark === 'done'}<FilmMark mark="done" />{:else if item.mark === 'rolledback'}<FilmMark mark="back" />{:else}<StatusMark state={item.mark} recovered={item.recovered} />{/if}</span>
		<span class="id"><span class="nm">{item.name}</span>
		<span class="tg"><Chip role="env" theme={envTheme(item.tier)} label={item.tier} wide />{#if item.place}<span class="pl">{item.place}</span>{/if}</span></span>
		<span class="sn"><span class="wd" data-state-word>{word}</span>{#if item.detail}<span class="dt">{item.detail}</span>{/if}</span>
		<span class="ag">{item.age}</span>
	</a>
</li>

<style>
	.r { min-width: 0; }
	.in { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; align-items: center; column-gap: 12px; row-gap: 4px; min-height: 40px; padding: 8px 16px; box-sizing: border-box; border-top: 1px solid var(--k-line-subtle); color: inherit; text-decoration: none; min-width: 0; }
	:global(.r:first-child) .in { border-top: 0; }
	.in:hover { background: var(--k-hover); }
	.in:focus-visible { outline: 2px solid var(--k-focus); outline-offset: -2px; }
	.r[data-selected] .in { background: var(--k-hover); box-shadow: inset 0 0 0 1px var(--k-line-strong); }
	.mk { display: inline-grid; place-items: center; }
	.nm { font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: -0.004em; color: var(--k-fg); min-width: 0; overflow-wrap: anywhere; }
	.tg { display: inline-flex; align-items: center; gap: 8px; min-width: 0; white-space: nowrap; }
	/* phone: line one never wraps (AD r2 B3, 360): the region gives way first */
	.pl { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
	.pl { font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	.ag { font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; }
	/* PHONE: mark . name + tag (the tag drops under a long name) . age: one line when it fits, never more than two */
	.id { display: flex; flex-wrap: nowrap; align-items: center; gap: 4px 8px; min-width: 0; }
	.nm { flex: none; }
	@media (max-width: 1023.98px) { .in { min-height: 44px; } }
	/* PHONE / narrow: mark . name + tag . age, then the state word under the name (12/500; the detail lives on the rollout) */
	.id { grid-column: 2; grid-row: 1; }
	.sn { grid-column: 2 / 4; grid-row: 2; display: flex; min-width: 0; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg); }
	.sn .dt { display: none; }
	.wd { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.mk { grid-column: 1; grid-row: 1; }
	.ag { grid-column: 3; grid-row: 1; }
	/* a wide card: one subgrid of the list (RolloutsR6 .rows), so the tag, the state word and the age sit at ONE x down the whole list */
	@media (min-width: 1024px) {
		.r { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; }
		.in { grid-column: 1 / -1; grid-template-columns: subgrid; padding: 8px 0; }
		.mk { grid-column: 2; }
		.id { display: contents; }
		.nm { grid-column: 3; max-width: 20rem; }
		.tg { grid-column: 4; }
		.mk, .ag { grid-row: auto; }
		.sn { grid-row: auto; grid-column: 5; display: flex; align-items: baseline; gap: 8px; min-width: 0; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg); }
		.wd { white-space: nowrap; }
		.sn .dt { display: inline; }
		.dt { font-weight: 400; color: var(--k-fg-subtle); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
		.ag { grid-column: 6; }
	}
</style>
