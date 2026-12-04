<svelte:options runes={true} />

<script lang="ts">
	/**
	 * DIR ROW (rollouts-alt r4 "Directory"; r5 reuses it for its List view). Role: ONE ROLLOUT (one Rollout CR: app x environment x place) as one
	 * 48px line, the name leading. Why not ChangeRowItem / StrandRow: those are one row per CHANGE and lead with the change title; the Directory
	 * is a finder, so the row leads with the rollout's name and its environment, and the change is only a hover title. Borrows the film's row
	 * (16 mark slot, 14/500 name, env Chip, 12/500 neutral state word, 12 subtle detail, tabular age at the right).
	 *   mark . name | [ENV] region | version (13 mono) | 7-day spark | state word + detail | age
	 * Columns are a subgrid of the card's `.dir-rg` (defined here, globally, so any card that wraps rows in `.dir-rg` gets the same one x per column
	 * in every group). Below 720 (container) the row is two lines: mark . name . age, then [ENV] region . state.
	 * Props: `item` (the DirItem); optional `showVersion`, `showSpark`, `showDetail` (all OFF), `showTier` (ON; off where a section header already names the env): the core row is mark, name, env tag + region, state word, age,
	 * the film's text budget). A page that turns version/spark on puts `dir-rg-full` next to `dir-rg` on the grid so the extra tracks exist.
	 * No app glyph: AppGlyph is multi-hue and the film uses one blue, so rows lead with the state mark + name.
	 */
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import FilmMark from '$lib/components/home/film/FilmMark.svelte';
	import { envTheme } from '../rollout-view';
	import { truthAttrs } from '../data';
	import { wordText, type DirItem } from './dir-model';
	import DirSpark from './DirSpark.svelte';

	let { item, showSpark = false, showVersion = false, showDetail = true, showTier = true }: { item: DirItem; showTier?: boolean; showSpark?: boolean; showVersion?: boolean; showDetail?: boolean } = $props();
	const word = $derived(wordText(item.word));
	const tip = $derived(item.change ? [item.change.title, [item.change.ref, item.change.person].filter(Boolean).join(' · ')].filter(Boolean).join('  ') : undefined);
	const attrs = $derived(item.src.kind === 'active' ? truthAttrs(item.src.row.row) : { 'data-truth-state': 'healthy', 'data-truth-group': 'rest' });
</script>

<li class="dr tap-zone" data-dir-row data-key={item.key} data-state={item.state} data-truth-kind="rollout" data-truth-app={item.name} data-truth-href={item.href} {...attrs}>
	<div class="in">
		<span class="lead">
			<span class="mk">{#if item.mark === 'done'}<FilmMark mark="done" />{:else if item.mark === 'rolledback'}<FilmMark mark="back" />{:else}<StatusMark state={item.mark} recovered={item.recovered} />{/if}</span>
		</span>
		<a href={item.href} class="tap-link nm" title={tip} aria-label="{item.name}, {item.tier}{item.place ? ` ${item.place}` : ''}, {word}">{item.name}</a>
		<span class="ev">{#if showTier}<Chip role="env" theme={envTheme(item.tier)} label={item.tier} wide />{/if}{#if item.place}<span class="pl">{item.place}</span>{/if}</span>
		{#if showVersion}<span class="vr">{item.version}</span>{/if}
		{#if showSpark}<span class="sk"><DirSpark bars={item.spark} /></span>{/if}
		<p class="sn"><span class="wd" data-state-word>{word}</span>{#if showDetail && item.detail}<span class="dt">{item.detail}</span>{/if}</p>
		<span class="ag">{item.age}</span>
	</div>
</li>

<style>
	.dr { position: relative; min-width: 0; padding: 0 12px; }
	.dr:hover { background: var(--k-hover); }
	.in { display: grid; align-items: center; min-height: 48px; box-sizing: border-box; border-top: 1px solid var(--k-line-subtle); min-width: 0; }
	:global(.dr:first-child) .in { border-top: 0; }
	.lead { grid-column: lead; display: flex; align-items: center; }
	.mk { display: inline-grid; flex: none; }
	.nm { grid-column: nm; max-width: 20rem; font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: -0.004em; color: var(--k-fg); min-width: 0; overflow-wrap: anywhere; border-radius: 4px; justify-self: start; }
	.nm:hover { text-decoration: underline; text-underline-offset: 2px; }
	.nm:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
	.ev { grid-column: ev; display: flex; align-items: center; gap: 8px; min-width: 0; }
	.pl { font-size: 13px; line-height: 20px; color: var(--k-fg-muted); min-width: 0; overflow-wrap: anywhere; }
	.vr { grid-column: vr; font-family: var(--font-mono, ui-monospace, monospace); font-size: 13px; line-height: 20px; color: var(--k-fg-muted); white-space: nowrap; }
	.sk { grid-column: sk; display: flex; align-items: center; }
	.sn { grid-column: sn; margin: 0; display: flex; align-items: baseline; gap: 8px; min-width: 0; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg); }
	.wd { white-space: nowrap; }
	.dt { font-weight: 400; color: var(--k-fg-subtle); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.ag { grid-column: ag; justify-self: end; font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; white-space: nowrap; }
	@container (min-width: 720px) {
		.dr { padding: 0; display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; }
		.in { grid-column: 1 / -1; grid-template-columns: subgrid; }
	}
	/* a card under 1100 drops the detail and the spark so the name and its env stay on one line */
	@container (min-width: 720px) and (max-width: 1099px) { .dt, .sk, .vr { display: none; } }
	/* PHONE: mark . name . age; then [ENV] region and the state word. */
	@container (max-width: 719px) {
		.in { grid-template-columns: 16px minmax(0, 1fr) minmax(3rem, 45%); column-gap: 12px; row-gap: 4px; padding: 12px 0; align-items: start; }
		.lead { grid-column: 1; grid-row: 1; }
		.nm { grid-column: 2; grid-row: 1; }
		.ag { grid-column: 3; grid-row: 1; line-height: 20px; }
		.ev { grid-column: 2; grid-row: 2; flex-wrap: nowrap; min-width: 0; }
		.pl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
		.sn { grid-column: 3; grid-row: 2; justify-self: end; text-align: right; line-height: 16px; }
		/* two lines, always: the word keeps one line (ellipsis; the whole clause is on the rollout) */
		.sn { min-width: 0; max-width: 100%; }
		.wd { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
		.dt, .vr, .sk { display: none; }
	}

	/* THE DIRECTORY CARD'S ONE COLUMN GRID (fluid fr, no fixed rail): wrap the rows' sections in `.dir-rg` and every row is a subgrid of it */
	@container (min-width: 720px) {
		:global(.dir-rg) { display: grid; column-gap: 16px; grid-template-columns: [s] 0px [lead] 16px [nm] minmax(10rem, max-content) [ev] max-content [sn] minmax(0, 1fr) [ag] max-content [x] 0px [e]; }
		:global(.dir-rg.dir-rg-full) { grid-template-columns: [s] 0px [lead] 16px [nm] minmax(10rem, max-content) [ev] max-content [vr] max-content [sk] 56px [sn] minmax(0, 1fr) [ag] max-content [x] 0px [e]; }
		:global(.dir-rg > .dir-gp), :global(.dir-rg .dir-rows) { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; }
		:global(.dir-rg > .dir-gp > *) { grid-column: 1 / -1; }
	}
	:global(.dir-rows) { list-style: none; margin: 0; padding: 0; }
	@container (max-width: 719px) { :global(.dir-rows) { display: block; } }

</style>
