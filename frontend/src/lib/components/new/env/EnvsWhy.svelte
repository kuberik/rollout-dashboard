<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENVIRONMENTS, ?opt=why (envs-r10 round 2, 2026-12-03; .work/review/film-restyle/ENVIRONMENTS-WHY.md). The environment as an OBJECT, drawn
	 * with the product's own PROGRESS grammar (stages/Stages.svelte, the film's Progress frame) applied to environments instead of a release.
	 * ROLE: the page's one object. REFERENCE: Stages.svelte (env chips over a hairline, "Wave N" labels, place tiles, the 1.5px connector, the
	 * gate on the connector, the dotted canvas). Why no existing component fits: Stages draws ONE release's places by topology; this draws every
	 * env's places by what needs a look, so the tiles are the worst places only and the healthy ones fold to one count (FILM-BAR 5c: the same
	 * height at 23 or 214 apps). Round 3: ONE constant scale at every desktop width, the Progress tab's (s = 0.8 of the film: tile 80 tall, mark 18, name 17/600, word 13/500, wave label 14/500,
	 * the env tag the shared Chip at its normal size); tiles fluid 150 to 220, connectors fluid (the gap tracks), so wide screens spread the columns and never grow a size. "N waiting" is the env-strip pill ON the connector. Nothing new is drawn: the tile, the
	 * StatusMark, the rollback mark (StageTallies' own-rb), the env chip, the connector, the dotted canvas.
	 * The operator's questions, left to right = the flow: what needs a look in each env (tiles), can it take a deploy (the line under the env
	 * chip), what waits to enter it (the connector's label, the list under the canvas), how is it set up (Setup, quiet, under the chip's hairline).
	 * FILM-BAR 5a (no coloured text), 5b (no new shapes), 5c (counts and what's next; tiles capped at 4 + "N more"). Model: why-model.ts.
	 */
	import { ChevronDoubleRightOutline, ChevronDownOutline, ChevronRightOutline, UserOutline, GridOutline, UndoOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import { href as hrefOf } from '$lib/paths';
	import { envTheme } from '../rollout-view';
	import HoldKindMark from '../HoldKindMark.svelte';
	import StageTallies from './StageTallies.svelte';
	import { whyEnvs, type WhyEnv, type WhyPlace, type WhyColumn, type Rule } from './why-model';
	import type { PageProps } from '../pages';
	import './held-amber.css';

	let { state: hs }: PageProps = $props();
	const E = $derived(whyEnvs(hs));
	/* the rollup: every place that needs a look (the tiles drawn plus the ones folded into "N more"), one basis for the whole page */
	const troubled = $derived(E.reduce((n, e) => n + e.counts.needLook, 0));
	let open = $state<{ tier: string; what: 'waiting' | 'setup' } | null>(null);
	const toggle = (tier: string, what: 'waiting' | 'setup') => (open = open?.tier === tier && open.what === what ? null : { tier, what });
	const WAIT_CAP = 8;
	const ruleWord: Record<Rule['kind'], string> = { schedule: 'Deploy window', approval: 'Approval', dependency: 'Contract', promotion: 'Promotion', other: 'Rule' };

	/* ONE CONSTANT SCALE (the Progress tab's, 0.8 of the film): tiles are 150..220 wide and 80 tall at every desktop width; the connectors are the grid's fluid gap tracks, so a wide
	   screen spreads the columns with longer connectors and never grows a size. Below the width where the columns fit at their minimum, the stacked list. */
	const TILE = { min: 128, max: 220 }, PAD = 12;
	let w = $state(0);
	const cols = $derived(E.flatMap((e) => e.columns.map((c) => ({ e, c }))));
	const intoTier = (i: number) => i > 0 && cols[i - 1].e.tier !== cols[i].e.tier;
	const waitingInto = (i: number) => (intoTier(i) ? cols[i].e.waiting.length : 0);
	const heldInto = (i: number) => intoTier(i) && !!cols[i].e.entry.window && !cols[i].e.entry.window!.open;
	/* a connector's least length: room for the "N waiting" pill, or the held gate, else just a line */
	const baseGap = (i: number) => (i === 0 ? 0 : waitingInto(i) ? 76 : heldInto(i) ? 48 : 24);
	/* the entry line is ONE line that never wraps: an env's span (its columns, their connectors, the connector after it) must hold it, else the connector after it grows by the
	   difference (6.4px a character at t-meta, plus the mark); the tiles stay one size. The last env has no connector after it, and its 3 waves hold the line. */
	const lineNeed = (e: WhyEnv) => e.entry.line.length * 6.4 + (e.entry.closed ? 22 : 0) + 8;
	const gapMin = (i: number) => {
		if (i === 0) return 0;
		const e = cols[i - 1].e;
		if (cols[i].e === e) return baseGap(i);
		const f = cols.findIndex((x) => x.e === e);
		let span = 0; for (let j = f; j < i; j++) span += TILE.min + (j > f ? baseGap(j) : 0);
		return Math.max(baseGap(i), Math.ceil(lineNeed(e) - span));
	};
	const minWidth = $derived(cols.reduce((n, _, i) => n + TILE.min + gapMin(i), 0) + 2 * PAD);
	const horizontal = $derived(w === 0 || w >= minWidth);
	const track = (i: number) => 1 + 2 * i;
	const gridCols = $derived(cols.map((_, i) => (i ? `minmax(${gapMin(i)}px, 1fr) ` : '') + `minmax(${TILE.min}px, ${TILE.max}px)`).join(' '));
	const anyMulti = $derived(E.some((e) => e.columns.length > 1));
	const tileRow = $derived(3 + (anyMulti ? 1 : 0));
	const firstOf = (e: WhyEnv) => cols.findIndex((x) => x.e === e);
	const openEnv = $derived(open ? E.find((e) => e.tier === open!.tier) ?? null : null);
</script>

{#snippet mark(p: WhyPlace)}
	{#if p.word.kind === 'rolledBack'}<span class="own-rb" aria-hidden="true"><UndoOutline class="h-2.5 w-2.5" /></span>{:else}<StatusMark state={p.word.mark} recovered={p.word.kind === 'recovered'} />{/if}
{/snippet}

{#snippet placeTile(p: WhyPlace)}
	<a class="tile" href={hrefOf(p.href)} title="{p.label}: {p.tallies.map((t) => t.text).join(' · ')}" data-place={p.key}>
		<span class="mk" aria-hidden="true">{@render mark(p)}</span>
		<span class="tx"><span class="nm text-fg">{p.label}</span><span class="l2 text-fg-muted" data-tile-word>{p.word.text}</span></span>
	</a>
{/snippet}

{#snippet healthyTile(n: number, href: string)}
	<a class="tile" href={hrefOf(href)} data-healthy-tile>
		<span class="mk" aria-hidden="true"><StatusMark state="passed" /></span>
		<span class="tx"><span class="nm text-fg">{n} {n === 1 ? 'place' : 'places'}</span><span class="l2 text-fg-muted">Healthy</span></span>
	</a>
{/snippet}

{#snippet moreTile(n: number, href: string)}
	<a class="tile quiet" href={hrefOf(href)} data-more-tile>
		<span class="mk" aria-hidden="true"><svg class="wait" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="4.25" /></svg></span>
		<span class="tx"><span class="nm text-fg-muted">{n} more</span><span class="l2 text-fg-muted">need a look</span></span>
	</a>
{/snippet}

{#snippet colTiles(e: WhyEnv, c: WhyColumn)}
	{#each c.look as p (p.key)}{@render placeTile(p)}{/each}
	{#if c.more}{@render moreTile(c.more, e.href)}{/if}
	{#if c.healthy}{@render healthyTile(c.healthy, e.href)}{/if}
{/snippet}

{#snippet entryLine(e: WhyEnv)}
	<span class="entry t-meta {e.entry.closed || e.entry.window ? 'text-fg-muted' : 'text-fg-subtle'}" data-entry>{#if e.entry.closed}<StatusMark state="held" />{/if}<span>{e.entry.line}</span></span>
{/snippet}

{#snippet setupBtn(e: WhyEnv)}
	<button type="button" class="setup-btn t-meta text-fg-subtle" aria-expanded={open?.tier === e.tier && open.what === 'setup'} onclick={() => toggle(e.tier, 'setup')} data-setup>Setup<ChevronDownOutline class="h-3 w-3 {open?.tier === e.tier && open.what === 'setup' ? 'rotate-180' : ''}" aria-hidden="true" /></button>
{/snippet}

{#snippet chipHead(e: WhyEnv)}
	<div class="ch" data-env-name={e.tier}>
		<a class="chip" href={hrefOf(e.href)}><Chip role="env" theme={envTheme(e.tier)} label={e.tier} /></a>
		<span class="hair" aria-hidden="true"></span>
		{@render setupBtn(e)}
	</div>
{/snippet}

{#snippet waitingPill(i: number)}
	{@const e = cols[i].e}
	<button type="button" class="wpill t-ui-sm tabular-nums text-fg" aria-expanded={open?.tier === e.tier && open.what === 'waiting'} onclick={() => toggle(e.tier, 'waiting')} data-waiting={e.waiting.length}>{e.waiting.length} waiting</button>
{/snippet}

<div class="w-full px-4 py-6 sm:px-6" data-environments-page data-held-amber data-opt="EnvsWhy">
	<h1 class="sr-only">Environments</h1>
	{#if !E.length}
		<div class="empty" data-list-empty>
			<GridOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
			<p class="t-ui text-fg">No environments yet</p>
		</div>
	{:else}
		<Card icon={ChevronDoubleRightOutline} title="Environments" padded={false}>
			{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-muted" data-why-rollup>{troubled ? `${troubled} ${troubled === 1 ? 'place needs' : 'places need'} a look` : 'Every place healthy'}</span>{/snippet}
			<div class="canvas-dots why-canvas min-w-0" class:h={horizontal} bind:clientWidth={w} data-why-canvas data-why-form={horizontal ? 'graph' : 'list'}>
				{#if horizontal}
					<div class="graph" style="grid-template-columns: {gridCols};">
						{#each E as e, k (e.tier)}
							{@const f = firstOf(e)}
							<div class="hrow" style="grid-column: {track(f)} / {track(f + e.columns.length - 1) + 1}; grid-row: 1;">{@render chipHead(e)}</div>
							<div class="erow" style="grid-column: {track(f)} / {track(f + e.columns.length - 1) + (k < E.length - 1 ? 2 : 1)}; grid-row: 2;">{@render entryLine(e)}</div>
							{#if e.columns.length > 1}{#each e.columns as c, j (c.key)}<span class="wave text-fg-muted" style="grid-column: {track(f + j)}; grid-row: 3;">Wave {c.wave}</span>{/each}{/if}
						{/each}
						{#each cols as { e, c }, i (c.key)}
							{#if i > 0}
								<div class="cn" style="grid-column: {track(i) - 1}; grid-row: {tileRow};" data-connector>
									{#if waitingInto(i)}{@render waitingPill(i)}{:else if heldInto(i)}<span class="gate" role="img" aria-label="Closed to new deploys"><StatusMark state="held" /></span>{/if}
								</div>
							{/if}
							<div class="col" style="grid-column: {track(i)}; grid-row: {tileRow};" data-col={c.key}>{@render colTiles(e, c)}</div>
						{/each}
					</div>
				{:else}
					<!-- THE STACKED LIST (phone and any canvas too narrow for the graph): one env per block, the chip and its line, the tiles in 2 columns, "N waiting" as a 44px row -->
					<div class="list">
						{#each E as e (e.tier)}
							{#if e.waiting.length}
								<!-- the connector INTO this env: sits between the previous env's block and this env's tag -->
								<div class="lwait">
									<button type="button" class="wrow44 t-ui text-fg tabular-nums" aria-expanded={open?.tier === e.tier && open.what === 'waiting'} onclick={() => toggle(e.tier, 'waiting')} data-waiting={e.waiting.length}>{e.waiting.length} waiting<ChevronDownOutline class="h-3 w-3 text-fg-subtle {open?.tier === e.tier && open.what === 'waiting' ? 'rotate-180' : ''}" aria-hidden="true" /></button>
									{#if openEnv === e && open?.what === 'waiting'}{@render drawer(e)}{/if}
								</div>
							{/if}
							<section class="lenv" data-env={e.tier}>
								{@render chipHead(e)}
								{@render entryLine(e)}
								{#each e.columns as c (c.key)}
									{#if e.columns.length > 1}<span class="wave text-fg-muted">Wave {c.wave}</span>{/if}
									<div class="grid2" data-col={c.key}>{@render colTiles(e, c)}</div>
								{/each}
								{#if openEnv === e && open?.what === 'setup'}{@render drawer(e)}{/if}
							</section>
						{/each}
					</div>
				{/if}
			</div>
			{#if horizontal && openEnv}{@render drawer(openEnv)}{/if}
		</Card>
	{/if}
</div>

{#snippet drawer(e: WhyEnv)}
	<div class="dh"><Chip role="env" theme={envTheme(e.tier)} label={e.tier} /><span class="t-meta tabular-nums text-fg-muted">{open?.what === 'waiting' ? `${e.waiting.length} waiting` : 'Setup'}</span></div>
	{#if open?.what === 'waiting'}
		<!-- on demand: apps on a newer build in the previous env, what holds each here; capped (FILM-BAR 5c) -->
		<ul class="drawer m-0 list-none p-0" data-waiting-list>
			{#each e.waiting.slice(0, WAIT_CAP) as x (x.app)}
				<li><a class="wrow" href={hrefOf(x.href)}>
					<AppGlyph name={x.app} size={20} /><span class="t-ui text-fg">{x.app}</span>
					<span class="builds"><span class="t-code-sm text-fg-muted">{x.to ?? '—'}</span><span class="text-fg-subtle" aria-hidden="true">→</span><span class="t-code-sm text-fg">{x.from ?? '—'}</span>{#if e.prev}<Chip role="env" theme={envTheme(e.prev)} label={e.prev} />{/if}</span>
					<span class="cause">{#if x.cause}{#if x.rolledBack}<span class="own-rb" aria-hidden="true"><UndoOutline class="h-2.5 w-2.5" /></span>{:else}<StatusMark state={x.mark} />{/if}<span class="t-ui-sm text-fg-muted">{x.cause}</span>{:else}<span class="t-ui-sm text-fg-subtle">Next in line</span>{/if}</span>
				</a></li>
			{/each}
			{#if e.waiting.length > WAIT_CAP}<li><a class="wrow nav-link t-ui-sm" href={hrefOf(e.href)}>+{e.waiting.length - WAIT_CAP} more<ChevronRightOutline class="h-3 w-3" aria-hidden="true" /></a></li>{/if}
		</ul>
	{:else}
		<!-- reference, not live: how many waves and places, and the rules that guard the env (no place list) -->
		<dl class="drawer setup" data-setup-facts>
			<dt class="t-meta text-fg-subtle">Shape</dt><dd class="t-ui-sm text-fg tabular-nums">{e.setup.waves} {e.setup.waves === 1 ? 'wave' : 'waves'} · {e.setup.places} {e.setup.places === 1 ? 'place' : 'places'}</dd>
			<dt class="t-meta text-fg-subtle">Rules</dt>
			<dd class="rules">{#each e.setup.rules as r (r.kind + r.name)}<span class="rule">{#if r.kind === 'schedule'}<HoldKindMark kind="schedule" />{:else if r.kind === 'dependency'}<HoldKindMark kind="dependency" />{:else if r.kind === 'approval'}<UserOutline class="h-3.5 w-3.5 text-fg-muted" aria-hidden="true" />{:else if r.kind === 'promotion'}<ChevronDoubleRightOutline class="h-3.5 w-3.5 text-fg-muted" aria-hidden="true" />{:else}<HoldKindMark kind="check" />{/if}<span class="t-ui-sm text-fg">{r.name}</span><span class="t-meta text-fg-subtle">{ruleWord[r.kind]}</span></span>{:else}<span class="t-ui-sm text-fg-subtle">None</span>{/each}</dd>
		</dl>
	{/if}
{/snippet}

<style>
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 48px 16px; text-align: center; }
	/* THE CANVAS (Stages' .stg-canvas): the block centred on the dots */
	.why-canvas { display: flex; flex-direction: column; justify-content: center; padding: 16px; border-bottom-left-radius: 7px; border-bottom-right-radius: 7px; }
	.why-canvas.h { padding: 28px 12px; }
	.graph { display: grid; width: 100%; align-items: start; justify-content: stretch; }
	.hrow { min-width: 0; margin-bottom: 8px; }
	.erow { min-width: 0; min-height: 20px; margin-bottom: 12px; }
	.ch { display: flex; align-items: center; min-width: 0; }
	.chip { display: inline-flex; }
	.hair { flex: 1; min-width: 0; height: 1px; margin: 0 12px; background: var(--k-line); }
	.setup-btn { display: inline-flex; align-items: center; gap: 4px; min-height: 28px; padding: 0 6px; margin-right: -6px; border-radius: 6px; white-space: nowrap; }
	.setup-btn:hover, .setup-btn[aria-expanded='true'] { background: var(--k-hover); color: var(--k-fg); }
	/* the entry line: ONE line, never wraps (it may run on into the connector's room) */
	.entry { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
	.entry :global(svg) { flex: none; }
	.wave { display: block; font-size: 14px; line-height: 20px; font-weight: 500; margin-bottom: 12px; white-space: nowrap; }
	/* a column: its tiles, worst first, one gap between */
	.col { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
	/* TILES (Stages' .stg-tile at the Progress tab's scale, 0.8 of the film): 80 tall, radius 8, a hairline, mark 18, name 17/600, ONE state word 13/500 */
	.tile { display: grid; grid-template-columns: 18px minmax(0, 1fr); align-items: center; column-gap: 10px; height: 80px; padding: 0 8px 0 12px; border: 1px solid var(--k-line); border-radius: 8px; background: var(--k-surface); min-width: 0; }
	.tile:hover { background: var(--k-hover); }
	.tile:focus-visible, .wpill:focus-visible, .setup-btn:focus-visible, .wrow:focus-visible, .wrow44:focus-visible, .chip:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.tile.quiet { background: var(--k-ground); border-style: dashed; border-color: var(--k-line-strong); }
	.mk { display: flex; width: 18px; height: 18px; align-items: center; justify-content: center; }
	.mk > :global(*) { transform: scale(1.125); }
	.tx { display: flex; flex-direction: column; min-width: 0; }
	.nm { font-size: 17px; line-height: 22px; font-weight: 600; letter-spacing: -0.01em; overflow-wrap: anywhere; }
	.l2 { display: block; font-size: 13px; line-height: 18px; font-weight: 500; margin-top: 2px; }
	.wait circle { fill: none; stroke: var(--k-fg-subtle); stroke-width: 1.5; }
	/* the rollback mark: StageTallies' own-rb / LookListCard's, an undo glyph in a held-ringed disc */
	.own-rb { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 999px; border: 1px solid var(--k-held-line); color: var(--k-held-solid); background: var(--k-held-tint); flex: none; }
	/* CONNECTORS (Stages): one 1.5px neutral line at the first tile's mark centre, across the fluid gap track; healthy spends no hue */
	.cn { position: relative; height: 80px; min-width: 0; }
	.cn::before { content: ''; position: absolute; top: 39.25px; left: -1px; right: -1px; height: 1.5px; background: var(--k-line-strong); }
	/* "N waiting" ON the connector into an env: the env-strip pill (radius 6, a neutral hairline, surface fill, neutral ink), the disclosure button */
	.wpill { position: absolute; z-index: 1; top: 40px; left: 50%; transform: translate(-50%, -50%); display: inline-flex; align-items: center; height: 26px; padding: 0 8px; border: 1px solid var(--k-line); border-radius: 6px; background: var(--k-surface); white-space: nowrap; }
	.wpill:hover, .wpill[aria-expanded='true'] { background: var(--k-hover); }
	.gate { position: absolute; z-index: 1; top: 40px; left: 50%; transform: translate(-50%, -50%); display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; border: 1px solid var(--k-held-line); border-radius: 9999px; background: var(--k-surface); }
	/* the drawers under the canvas: the card's own rows (44px) */
	.dh { display: flex; align-items: center; gap: 8px; padding: 12px 16px 0; border-top: 1px solid var(--k-line-subtle); }
	.drawer { padding: 4px 16px 12px; }
	.wrow { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px; min-height: 44px; padding: 4px 8px; border-radius: 6px; }
	.wrow:hover { background: var(--k-hover); }
	.builds { display: inline-flex; align-items: center; gap: 8px; }
	.cause { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; }
	.setup { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 8px 16px; align-items: baseline; margin: 0; padding-top: 12px; }
	.setup dd { margin: 0; }
	.rules { display: flex; flex-wrap: wrap; gap: 6px 16px; }
	.rule { display: inline-flex; align-items: center; gap: 6px; }
	/* THE STACKED LIST (phone): the tiles at 44px+ rows in two columns, the type at the list sizes */
	.list { display: flex; flex-direction: column; gap: 24px; }
	.lenv { display: flex; flex-direction: column; gap: 8px; }
	.lwait { margin: -8px 0; }
	.lenv .setup-btn { min-height: 44px; }
	.lenv .wave { font-size: 12px; line-height: 16px; margin: 4px 0 0; }
	.grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
	.grid2 > :last-child:nth-child(odd) { grid-column: 1 / -1; }
	.list .tile { grid-template-columns: 16px minmax(0, 1fr); column-gap: 10px; height: auto; min-height: 56px; padding: 6px 10px 6px 12px; }
	.list .mk, .list .mk > :global(*) { transform: none; width: 16px; height: 16px; }
	.list .nm { font-size: 14px; line-height: 20px; }
	.list .l2 { font-size: 12px; line-height: 16px; margin-top: 0; }
	.wrow44 { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 44px; padding: 0 12px; border: 1px solid var(--k-line); border-radius: 6px; background: var(--k-surface); }
	.lenv .drawer, .lwait .drawer { padding-left: 0; padding-right: 0; }
	.lenv .dh, .lwait .dh { padding-left: 0; padding-right: 0; }
</style>
