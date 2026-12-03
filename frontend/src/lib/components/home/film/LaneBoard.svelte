<svelte:options runes={true} />

<script lang="ts" module>
	import type { Track, NeedRow } from './home-film';
	/** one item of yours on the board: an ask (with its action) or a change of yours in flight */
	export type Lane = { key: string; kind: 'need' | 'change'; app: string; name: string; refTitle?: string; href: string; word: string | null; track: Track; recovered: boolean; need?: NeedRow };
</script>

<script lang="ts">
	/**
	 * LANE BOARD (exp/home-film; h2's Your changes, h3's Your work). Role: every item of yours as ONE line across the environments, the
	 * environments named ONCE as the film's tags over their columns (Progress), so the same environment lines up down the card and the eye
	 * reads the columns, not the text (AD r1: "fixed env tracks, same env lines up, every stop named once in the header").
	 *   glyph · title | a cell per environment column | the one word (or the ask's action)
	 * A lane runs from its first environment to its last (through a column its app does not have, as a plain line), solid up to where the
	 * item has reached, dashed beyond. Where it is: the film's raised place (a 28 disc, surface, strong edge). Where it has been: the film dot.
	 * Ahead: the hollow ring. A gate it waits at sits ON the line after the column it reached. A change resting healthy prints no word
	 * (its disc says where; "Deployed" would read as finished). `canvas` adds the Progress canvas's dot lattice (h3).
	 * Why not ChangeRow: its strips are right-aligned and ragged (AD r1: same env 60px apart down the card). Why a shared-column drawing and
	 * not a table: the cells hold marks on a promotion path, no text; one list, one column of lanes, never split.
	 */
	import { UndoOutline } from 'flowbite-svelte-icons';
	import Chip from '$lib/components/Chip.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import ApproveButton from '$lib/components/new/ApproveButton.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import { TIERS } from '$lib/components/new/change-view';
	import FilmMark from './FilmMark.svelte';
	import type { Mark } from './home-film';

	let { lanes, canvas = false, primaryKey = null, section = 'mine' }: { lanes: Lane[]; canvas?: boolean; /** the lane whose action is the page's one filled button */ primaryKey?: string | null; section?: string } = $props();

	const cols = $derived(TIERS.filter((t) => lanes.some((l) => l.track.stops.some((s) => s.tier === t))) as string[]);
	type Cell = { tier: string; kind: 'done' | 'here' | 'next' | 'pass' | 'none'; mark: Mark | null; l: boolean; r: boolean; ls: boolean; rs: boolean; gateAfter: Mark | null; gateBefore: Mark | null };
	function cellsOf(l: Lane): Cell[] {
		const at = (t: string) => cols.indexOf(t);
		const idx = l.track.stops.map((s) => at(s.tier));
		const firstC = Math.min(...idx), lastC = Math.max(...idx);
		const reachedStops = l.track.stops.filter((s) => s.kind !== 'next');
		const reached = reachedStops.length ? Math.max(...reachedStops.map((s) => at(s.tier))) : -1;
		const gateCol = l.track.gateAfter === null ? null : l.track.gateAfter < 0 ? -1 : at(l.track.stops[l.track.gateAfter].tier);
		return cols.map((tier, c) => {
			const s = l.track.stops.find((x) => x.tier === tier) ?? null;
			const inside = c >= firstC && c <= lastC;
			return {
				tier, kind: s ? s.kind : inside ? 'pass' : 'none', mark: s ? s.mark : null,
				l: inside && c > firstC, r: inside && c < lastC,
				ls: c <= reached && c > firstC, rs: c < reached,
				gateAfter: gateCol === c ? l.track.gateMark : null,
				gateBefore: gateCol === -1 && c === firstC ? l.track.gateMark : null
			};
		});
	}
</script>

<div class="bd" class:bd--canvas={canvas} style="--bd-cols: {cols.length}" data-board data-layout="canvas">
	<div class="bd-head" aria-hidden="true">
		<span></span>
		{#each cols as t (t)}<span class="bd-col"><Chip role="env" theme={envTheme(t)} label={t} wide /></span>{/each}
		<span></span>
	</div>
	<ul class="m-0 list-none p-0">
		{#each lanes as l, i (l.key)}
			{#if i > 0 && l.kind !== lanes[i - 1].kind}<li class="bd-split" aria-hidden="true"></li>{/if}
			<li class="bd-lane tap-zone" class:bd-lane--need={l.kind === 'need'} data-lane={l.kind} data-truth-app={l.app} data-section={l.kind === 'need' ? 'attention' : section} data-lane-word={l.word ?? ''}>
				<span class="bd-name" title={l.refTitle}>
					<AppGlyph name={l.app} size={20} />
					<a href={l.href} class="tap-link bd-title">{l.name}</a>
					{#if l.need?.build}<span class="bd-build" data-need-build>{l.need.build}</span>{/if}
				</span>
				{#each cellsOf(l) as c (c.tier)}
					<span class="bd-cell bd-cell--{c.kind}" class:bd-l={c.l} class:bd-r={c.r} class:bd-ls={c.ls} class:bd-rs={c.rs} data-cell={c.tier} data-cell-kind={c.kind}>
						{#if c.gateBefore}<span class="bd-gate bd-gate--before"><FilmMark mark={c.gateBefore} label="Waiting before {c.tier}" /></span>{/if}
						{#if c.kind === 'here'}<span class="bd-here"><FilmMark mark={c.mark!} recovered={l.recovered} label="{c.tier}{l.word ? ': ' + l.word : ''}" /></span>
						{:else if c.kind === 'done' || c.kind === 'next'}<span class="bd-node"><FilmMark mark={c.mark!} label={c.tier} /></span>{/if}
						{#if c.gateAfter}<span class="bd-gate"><FilmMark mark={c.gateAfter} label="Waiting before the next environment" /></span>{/if}
					</span>
				{/each}
				<span class="bd-act">
					{#if l.need?.approve}<ApproveButton target={l.need.approve} fallbackHref={l.href} class="btn {l.key === primaryKey ? 'btn-primary' : 'btn-secondary'} btn-sm max-sm:min-h-11" />
					{:else if l.need?.rollbackHref}<a href={l.need.rollbackHref} class="btn btn-secondary btn-sm relative z-[1] max-sm:min-h-11"><UndoOutline class="h-4 w-4" aria-hidden="true" />Roll back</a>
					{:else if l.word}<span class="bd-word">{l.word}</span>{/if}
				</span>
			</li>
		{/each}
	</ul>
</div>

<style>
	.bd { --bd-grid: minmax(18rem, 8fr) repeat(var(--bd-cols), minmax(4.75rem, 1fr)) 5.5rem; padding-bottom: 4px; }
	/* h3: the film's Progress ground, a quiet dot lattice */
	.bd--canvas { --bd-grid: minmax(18rem, 8fr) repeat(var(--bd-cols), minmax(4.75rem, 1fr)) 5.5rem; background-image: radial-gradient(circle, color-mix(in oklab, var(--k-fg) 9%, transparent) 1px, transparent 1.2px); background-size: 16px 16px; background-position: 8px 8px; }
	.bd-head, .bd-lane { display: grid; grid-template-columns: var(--bd-grid); align-items: center; padding: 0 16px; }
	.bd-head { height: 40px; }
	.bd-col { display: flex; justify-content: center; }
	.bd-lane { position: relative; min-height: 48px; }
	.bd-lane:hover { background: color-mix(in oklab, var(--k-hover) 80%, transparent); }
	.bd-split { height: 1px; margin: 4px 16px; background: var(--k-line); }
	.bd-name { display: inline-flex; align-items: center; gap: 8px; min-width: 0; padding-right: 16px; }
	.bd-title { min-width: 0; font-size: 14px; font-weight: 500; color: var(--k-fg); }
	.bd-build { flex: none; font-family: var(--font-mono, ui-monospace, monospace); font-size: 12px; color: var(--k-fg-muted); white-space: nowrap; }
	.bd-cell { position: relative; display: flex; align-items: center; justify-content: center; height: 48px; }
	.bd-l::before, .bd-r::after { content: ''; position: absolute; top: 50%; height: 0; border-top: 1px dashed var(--k-line-strong); }
	.bd-l::before { left: 0; right: 50%; }
	.bd-r::after { left: 50%; right: 0; }
	.bd-ls::before, .bd-rs::after { border-top-style: solid; border-top-color: color-mix(in oklab, var(--k-fg) 35%, transparent); }
	.bd-node, .bd-here { position: relative; z-index: 1; display: inline-grid; place-items: center; border-radius: 999px; background: var(--k-surface); }
	.bd-node { width: 20px; height: 20px; }
	.bd-here { width: 28px; height: 28px; border: 1px solid var(--k-line-strong); box-shadow: 0 1px 2px color-mix(in oklab, var(--k-fg) 8%, transparent); }
	.bd-gate { position: absolute; right: 0; top: 50%; z-index: 2; transform: translate(50%, -50%); display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 999px; background: var(--k-surface); }
	.bd-gate--before { right: auto; left: 0; transform: translate(-50%, -50%); }
	.bd-act { display: flex; align-items: center; justify-content: flex-end; }
	.bd-word { font-size: 12px; font-weight: 500; color: var(--k-fg-muted); white-space: nowrap; }
	@media (max-width: 639.98px) {
		/* phone: the title line, then the lane with its word in a fixed last column (one shape for the header and every lane) */
		.bd { --bd-grid: repeat(var(--bd-cols), minmax(0, 1fr)) 5.5rem; }
		.bd-head > span:first-child { display: none; }
		.bd-head, .bd-lane { padding: 0 8px; }
		.bd-lane { padding-top: 8px; }
		.bd-name { grid-column: 1 / -1; padding: 0 8px; }
		.bd-cell { height: 40px; }
		.bd-act { padding-right: 8px; }
		.bd-act:has(.btn) { grid-column: 1 / -1; justify-content: flex-start; padding: 0 8px 10px; }
	}
</style>
