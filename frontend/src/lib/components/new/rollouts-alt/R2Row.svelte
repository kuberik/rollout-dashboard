<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R2 STAGE ROW (rollouts r2 "By stage"). Role: one change AT a stage (env), the page's list row for r2.
	 * Why not ChangeRowItem: that row is page-wide (subgrid with env chips and an author column) because it lists every place of a change; here the
	 * STAGE is the card, so the env chip is redundant and the row drops to the change, its app, its state and its age. Reference: ChangeRowItem's
	 * title (14/500, quiet #PR) and state column; the film's build row for the 16px mark + 20px AppGlyph leading.
	 *   wide (list >= 560):  mark . glyph . title [+N] app[ . place]  ......  state word + short detail . age        one line, 44px
	 *   phone:               mark . glyph . title ........ age   /   app . place . state (second line, 13px)
	 */
	import StatusMark from '$lib/components/StatusMark.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import CauseText from '$lib/components/CauseText.svelte';
	import { atoms } from '$lib/components/atoms/atoms-context';
	import type { R2Item } from './r2-model';

	let { item }: { item: R2Item } = $props();
	const AT = atoms();
	const pg = $derived(item.mark === 'checking' && AT.progress ? (AT.progress.get(item.href.split('/').filter(Boolean).slice(2, 4).join('/')) ?? null) : null);
	const lead = $derived(typeof item.lead === 'string' ? [item.lead] : item.lead);
</script>

<li class="r2r tap-zone" data-r2-row data-key={item.key} data-truth-kind="rollout" data-truth-app={item.app} data-truth-href={item.href}>
	<span class="r2r-mk"><StatusMark state={item.mark} recovered={item.recovered} progress={pg?.fraction ?? null} /></span>
	<span class="r2r-gl"><AppGlyph name={item.app} size={20} /></span>
	<div class="r2r-ch">
		<a href={item.href} class="tap-link r2r-tt" aria-label="{item.title}, {item.app}" title={item.hover}>{item.title}</a>{#if item.more}<span class="r2r-more t-meta" title="{item.more} more change{item.more === 1 ? '' : 's'} in this release">+{item.more}</span>{/if}
		<span class="r2r-app">{item.app}{#if item.place}<span class="r2r-pl">{item.place}</span>{/if}</span>
	</div>
	<p class="r2r-sn"><span class="r2r-app r2r-app2" aria-hidden="true">{item.app}{#if item.place}<span class="r2r-pl">{item.place}</span>{/if}</span><span class="r2r-ld" data-state-word><CauseText parts={lead} /></span>{#if pg?.words}<span class="r2r-dt tabular-nums">{pg.words}</span>{:else if item.detail}<span class="r2r-dt">{item.detail}</span>{/if}</p>
	<span class="r2r-age tabular-nums">{item.age}</span>
</li>

<style>
	.r2r { position: relative; display: grid; grid-template-columns: 16px 20px minmax(0, 1fr) auto 40px; align-items: center; column-gap: 12px; min-height: 44px; box-sizing: border-box; padding: 6px 16px; border-top: 1px solid var(--k-line-subtle); min-width: 0; }
	.r2r:first-child { border-top: 0; }
	.r2r:hover { background: var(--k-hover); }
	.r2r-mk { display: grid; place-items: center; width: 16px; }
	.r2r-gl { display: grid; place-items: center; }
	.r2r-ch { display: flex; align-items: baseline; flex-wrap: wrap; column-gap: 8px; min-width: 0; }
	.r2r-tt { font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: -0.004em; color: var(--k-fg); overflow-wrap: anywhere; border-radius: 4px; }
	.r2r-tt:hover { text-decoration: underline; text-underline-offset: 2px; }
	.r2r-tt:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
	.r2r-more { color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.r2r-app { font-size: 13px; line-height: 20px; color: var(--k-fg-muted); white-space: nowrap; }
	.r2r-pl { color: var(--k-fg-subtle); margin-left: 4px; }
	.r2r-sn { margin: 0; font-size: 13px; line-height: 20px; color: var(--k-fg-muted); white-space: nowrap; }
	.r2r-ld { font-weight: 500; color: var(--k-fg); }
	.r2r-dt { margin-left: 8px; }
	.r2r-age { font-size: 12px; color: var(--k-fg-subtle); text-align: right; white-space: nowrap; }
	.r2r-app2 { display: none; }
	@container (max-width: 599px) {
		.r2r { grid-template-columns: 16px 20px minmax(0, 1fr) auto; row-gap: 2px; padding: 10px 12px; align-items: start; }
		.r2r-mk { padding-top: 2px; }
		.r2r-ch { grid-column: 3; grid-row: 1; display: block; }
		.r2r-more { margin-left: 8px; white-space: nowrap; }
		.r2r-ch .r2r-app { display: none; }
		.r2r-age { grid-column: 4; grid-row: 1; line-height: 20px; }
		.r2r-sn { grid-column: 3 / 5; grid-row: 2; white-space: normal; }
		.r2r-app2 { display: inline; margin-right: 8px; }
	}
</style>
