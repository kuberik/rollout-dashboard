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
	 * chip), what waits to enter it (the connector's label, the list under the canvas), how is it set up (the env tag links to /envs/<name>, where setup lives).
	 * FILM-BAR 5a (no coloured text), 5b (no new shapes), 5c (counts and what's next; tiles capped at 4 + "N more"). Model: why-model.ts.
	 */
	import { ChevronDoubleRightOutline, GridOutline, UndoOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { href as hrefOf } from '$lib/paths';
	import { envTheme } from '../rollout-view';
	import StageTallies from './StageTallies.svelte';
	import WhyWaitingRows from './WhyWaitingRows.svelte';
	import { whyEnvs, rollupOf, PAGE_LOOK_CAP, type WhyEnv, type WhyPlace, type WhyColumn } from './why-model';
	import { MARK_OF } from './pipeline';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import { ChevronRightOutline } from 'flowbite-svelte-icons';
	import type { TierKey } from '../data';
	import type { PageProps } from '../pages';
	import './held-amber.css';

	/* PAGE MODE (`only`): the env page's centrepiece (EnvWhy): this env's row alone, tiles up to PAGE_LOOK_CAP, no page wrapper, no env link, no waiting pill (the Waiting card shows it);
	   a tile with apps needing a look opens them under the canvas (one at a time). Index mode (no `only`) is the /environments row set. */
	let { state: hs, only }: PageProps & { only?: TierKey } = $props();
	const E = $derived(only ? whyEnvs(hs, PAGE_LOOK_CAP).filter((e) => e.tier === only) : whyEnvs(hs));
	let pick = $state<string | null>(null);
	const togglePick = (k: string) => (pick = pick === k ? null : k);
	const pickPlace = $derived(only && pick ? E.flatMap((e) => e.places).find((p) => p.key === pick) ?? null : null);
	const pickEnv = $derived(pickPlace ? E[0] : null);
	/* "opens 08:00 · in 7h": the page appends the relative half the index leaves out */
	const l2Of = (e: WhyEnv) => (e.entry.l2 ? e.entry.l2 + (only && e.entry.window?.opensIn ? ` · ${e.entry.window.opensIn}` : '') : null);
	/* the rollup names the places that need a PERSON (rollupOf); deploying / checking places move on their own */
	const roll = $derived(rollupOf(E));
	let open = $state<{ tier: string; what: 'waiting' } | null>(null);
	const toggle = (tier: string, what: 'waiting') => (open = open?.tier === tier && open.what === what ? null : { tier, what });
	const WAIT_CAP = 8;

	/* EQUAL TILES (r4): every column is as wide as the WIDEST tile's max-content (names never wrap); the env's entry rows do not widen their column, they may overflow to the right
	   over the following connector (min = overflow + 8). All connectors share the remaining space equally (each minmax(min, 1fr)). The graph is measured at its natural width in a
	   0 x 0 clipped box while the list shows (it adds nothing to layout or scroll); the stacked list takes over only when it does not fit the canvas. */
	/* r7: ONE tile width on every estate (demo 141 vs stress 126 measured in r6): at least TILE_MIN, wider only when a name needs it */
	const PAD = 12, TILE_X = 2 * 12 + 2 + 18 + 8, TILE_MIN = 144;
	let w = $state(0), gw = $state(0), tw = $state(0);
	let ow = $state<Record<string, number>>({});
	let pw = $state<Record<string, number>>({});
	let graphEl = $state<HTMLElement>();
	const cols = $derived(E.flatMap((e) => e.columns.map((c) => ({ e, c }))));
	const intoTier = (i: number) => i > 0 && cols[i - 1].e.tier !== cols[i].e.tier;
	const waitingInto = (i: number) => (intoTier(i) ? cols[i].e.waiting.length : 0);
	/* the entry rows of the env whose first column is i-1 overflow the tile by this much: that connector is at least that + 8 */
	const overflowAt = (i: number) => (i > 0 && cols[i - 1].c === cols[i - 1].e.columns[0] ? Math.max(0, (ow[cols[i - 1].e.tier] ?? 0) - tw + 8) : 0);
	const gapMin = (i: number) => (i === 0 ? 0 : Math.ceil(Math.max(waitingInto(i) ? (pw[cols[i].e.tier] ?? 104) + 12 : 24, overflowAt(i))));
	let horizontal = $state(true);
	/* the graph needs: every column + every connector at its minimum (the 1fr share only grows them equally once there is room) */
	const need = $derived(tw ? cols.length * tw + cols.reduce((n, _, i) => n + gapMin(i), 0) : 0);
	$effect(() => { if (w > 0 && need > 0) horizontal = need <= w - 2 * PAD; });
	/* measure the text (hugging spans), not the stretched boxes: tile width = padding + border + mark + gap + the longest name / word of ANY tile */
	$effect(() => {
		void E;
		const g = graphEl; if (!g) return;
		queueMicrotask(() => {
			let m = 0;
			g.querySelectorAll<HTMLElement>('.tile .nm, .tile .l2').forEach((n) => { m = Math.max(m, n.offsetWidth); });
			const o: Record<string, number> = {};
			g.querySelectorAll<HTMLElement>('.entry').forEach((n) => { o[n.dataset.tier ?? ''] = n.offsetWidth; });
			const p: Record<string, number> = {};
			g.querySelectorAll<HTMLElement>('.wpill').forEach((n) => { p[n.dataset.tier ?? ''] = Math.ceil(n.offsetWidth); });
			if (JSON.stringify(p) !== JSON.stringify(pw)) pw = p;
			const t = Math.max(TILE_MIN, Math.ceil(m + TILE_X));
			if (t !== tw) tw = t;
			if (JSON.stringify(o) !== JSON.stringify(ow)) ow = o;
		});
	});
	/* CONNECTORS never stretch past 96px (their minimum, when larger, wins); on a wide canvas the graph keeps its natural width and is centred (Stages centres its block) */
	const gapMax = (i: number) => Math.max(gapMin(i), 96);
	const graphMax = $derived(tw ? cols.length * tw + cols.reduce((n, _, i) => n + (i ? gapMax(i) : 0), 0) : 0);
	const track = (i: number) => 1 + 2 * i;
	const gridCols = $derived(cols.map((_, i) => (i ? `minmax(${gapMin(i)}px, ${gapMax(i)}px) ` : '') + (tw ? `${tw}px` : 'max-content')).join(' '));
	const anyMulti = $derived(E.some((e) => e.columns.length > 1));
	const tileRow = $derived(3 + (anyMulti ? 1 : 0));
	const firstOf = (e: WhyEnv) => cols.findIndex((x) => x.e === e);
	const openEnv = $derived(open ? E.find((e) => e.tier === open!.tier) ?? null : null);
</script>

{#snippet mark(p: WhyPlace)}
	{#if p.word.kind === 'rolledBack'}<span class="own-rb" aria-hidden="true"><UndoOutline class="h-2.5 w-2.5" /></span>{:else}<StatusMark state={p.word.mark} recovered={p.word.kind === 'recovered'} />{/if}
{/snippet}

{#snippet placeTile(p: WhyPlace)}
	{#if only && p.apps.length}
		<button type="button" class="tile" class:bad={p.parts.failing > 0} aria-expanded={pick === p.key} onclick={() => togglePick(p.key)} title="{p.label}: {p.tallies.map((t) => t.text).join(' · ')}" data-place={p.key} data-person={p.person}>
			<span class="mk" aria-hidden="true">{@render mark(p)}</span>
			<span class="tx"><span class="nm text-fg">{p.label}</span><span class="l2 text-fg-muted" data-tile-word>{p.word.text}</span></span>
		</button>
	{:else if only}
		<span class="tile" data-place={p.key} data-person={p.person}>
			<span class="mk" aria-hidden="true">{@render mark(p)}</span>
			<span class="tx"><span class="nm text-fg">{p.label}</span><span class="l2 text-fg-muted" data-tile-word>{p.word.text}</span></span>
		</span>
	{:else}
	<a class="tile" class:bad={p.parts.failing > 0} href={hrefOf(p.href)} title="{p.label}: {p.tallies.map((t) => t.text).join(' · ')}" data-place={p.key} data-person={p.person}>
		<span class="mk" aria-hidden="true">{@render mark(p)}</span>
		<span class="tx"><span class="nm text-fg">{p.label}</span><span class="l2 text-fg-muted" data-tile-word>{p.word.text}</span></span>
	</a>
	{/if}
{/snippet}

{#snippet healthyTile(n: number, href: string)}
	<svelte:element this={only ? 'span' : 'a'} class="tile" href={only ? undefined : hrefOf(href)} data-healthy-tile>
		<span class="mk" aria-hidden="true"><StatusMark state="passed" /></span>
		<span class="tx"><span class="nm text-fg">{n} {n === 1 ? 'place' : 'places'}</span><span class="l2 text-fg-muted">Healthy</span></span>
	</svelte:element>
{/snippet}

{#snippet moreTile(n: number, href: string)}
	<svelte:element this={only ? 'span' : 'a'} class="tile quiet" href={only ? undefined : hrefOf(href)} data-more-tile>
		<span class="mk" aria-hidden="true"><svg class="wait" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="4.25" /></svg></span>
		<span class="tx"><span class="nm text-fg-muted">{n} more</span><span class="l2 text-fg-muted">need a look</span></span>
	</svelte:element>
{/snippet}

{#snippet colTiles(e: WhyEnv, c: WhyColumn)}
	{#each c.look as p (p.key)}{@render placeTile(p)}{/each}
	{#if c.more}{@render moreTile(c.more, e.href)}{/if}
	{#if c.healthy}{@render healthyTile(c.healthy, e.href)}{/if}
{/snippet}

{#snippet entryLine(e: WhyEnv)}
	<span class="entry" data-entry data-tier={e.tier} title={e.entry.window?.opens ?? undefined}>
		<span class="e1 t-ui-sm {e.entry.window ? 'text-fg' : 'text-fg-subtle'}">{#if e.entry.closed}<StatusMark state="held" />{/if}<span>{e.entry.l1}</span></span>
		{#if e.entry.l2}<span class="e2 t-meta text-fg-subtle">{l2Of(e)}</span>{/if}
	</span>
{/snippet}


{#snippet entryOne(e: WhyEnv)}
	<!-- r7: the phone's ONE drawing of the window, for every env alike: one muted line, the pause mark when closed -->
	<div class="lec" data-entry-line data-tier={e.tier}><span class="le t-meta text-fg-subtle">{#if e.entry.closed}<StatusMark state="held" />{/if}<span class="le-full">{e.entry.line}{only && e.entry.l2 && e.entry.window?.opensIn ? ` · ${e.entry.window.opensIn}` : ''}</span><span class="le-short">{e.entry.l1.replace(' to new deploys', '')}{e.entry.l2 ? ` · ${l2Of(e)}` : ''}</span></span></div>
{/snippet}

{#snippet chipHead(e: WhyEnv)}
	{#if only}<!-- page mode: the page header already shows the env chip (one fact once); the canvas starts at the window line -->{:else}
	<div class="ch" data-env-name={e.tier}>
		<a class="chiplink" href={hrefOf(e.href + "?opt=why")}><Chip role="env" theme={envTheme(e.tier)} label={e.tier} /></a>
		<span class="hair" aria-hidden="true"></span>
	</div>
	{/if}
{/snippet}

{#snippet waitingPill(i: number)}
	{@const e = cols[i].e}
	<button type="button" class="wpill t-ui-sm tabular-nums text-fg" aria-expanded={open?.tier === e.tier && open.what === 'waiting'} onclick={() => toggle(e.tier, 'waiting')} data-waiting={e.waiting.length} data-tier={e.tier}>{e.waiting.length} waiting</button>
{/snippet}

{#snippet body()}
	{#if !E.length}
		<div class="empty" data-list-empty>
			<GridOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
			<p class="t-ui text-fg">No environments yet</p>
		</div>
	{:else}
		<Card icon={ChevronDoubleRightOutline} title={only ? 'Places' : 'Environments'} padded={false}>
			{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-muted" data-why-rollup>{roll.text}</span>{/snippet}
			<div class="canvas-dots why-canvas min-w-0" class:h={horizontal} bind:clientWidth={w} data-why-canvas data-why-form={horizontal ? 'graph' : 'list'}>
				<div class="gwrap" class:mb={!horizontal} inert={!horizontal} aria-hidden={!horizontal}>
				<div class="graph" bind:this={graphEl} bind:offsetWidth={gw} style="grid-template-columns: {gridCols};{graphMax ? ` max-width: ${graphMax}px;` : ''}">
						{#each E as e, k (e.tier)}
							{@const f = firstOf(e)}
							{#if !only}<div class="hrow" style="grid-column: {track(f)} / {track(f + e.columns.length - 1) + 1}; grid-row: 1;">{@render chipHead(e)}</div>{/if}
							<div class="erow" style="grid-column: {track(f)}; grid-row: 2;">{@render entryLine(e)}</div>
							{#if e.columns.length > 1}{#each e.columns as c, j (c.key)}<span class="wave text-fg-muted" style="grid-column: {track(f + j)}; grid-row: 3;">Wave {c.wave}</span>{/each}{/if}
						{/each}
						{#each cols as { e, c }, i (c.key)}
							{#if i > 0}
								<div class="cn" style="grid-column: {track(i) - 1}; grid-row: {tileRow};" data-connector>
									{#if waitingInto(i) && !only}{@render waitingPill(i)}{/if}
								</div>
							{/if}
							<div class="col" style="grid-column: {track(i)}; grid-row: {tileRow};" data-col={c.key}>{@render colTiles(e, c)}</div>
						{/each}
					</div>
				</div>
				{#if !horizontal}
					<!-- THE STACKED LIST (phone and any canvas too narrow for the graph): one env per block, the chip and its line, the tiles in 2 columns, "N waiting" as a 44px row -->
					<div class="list">
						{#each E as e (e.tier)}
							{#if e.waiting.length && !only}
								<!-- the connector INTO this env: sits between the previous env's block and this env's tag -->
								<div class="lwait">
									<!-- r7: the desktop connector turned upright: a 1.5px line between the two envs with the same "N waiting" pill on it (44px tap row), never a select-like box -->
									<button type="button" class="wrow44" aria-expanded={open?.tier === e.tier && open.what === 'waiting'} onclick={() => toggle(e.tier, 'waiting')} data-waiting={e.waiting.length}><span class="vpill t-ui-sm tabular-nums text-fg">{e.waiting.length} waiting</span></button>
									{#if openEnv === e && open?.what === 'waiting'}<WhyWaitingRows env={e} cap={WAIT_CAP} flush />{/if}
								</div>
							{/if}
							{#if e.places.length === 1 && e.columns.length === 1 && e.columns[0].look.length === 1}
								<!-- ONE SHAPE per one-place env (dev, test, staging, whatever its state): ONE 44px row [tag] [mark] word, plus its entry fact as a subtle second row only when it has a window; a failing place tints the row -->
								{@const p = e.columns[0].look[0]}
								<div class="lone" class:bad={p.parts.failing > 0} data-env={e.tier} data-lone>
									<div class="lone1">
										{#if only}{:else}<a class="chiplink" href={hrefOf(e.href + '?opt=why')}><Chip role="env" theme={envTheme(e.tier)} label={e.tier} /></a>{/if}
										{#if only && p.apps.length}
											<button type="button" class="lw t-ui-sm text-fg" aria-expanded={pick === p.key} onclick={() => togglePick(p.key)} data-tile-word><span class="mk" aria-hidden="true">{@render mark(p)}</span>{p.word.text}</button>
										{:else if only}
											<span class="lw t-ui-sm text-fg" data-tile-word><span class="mk" aria-hidden="true">{@render mark(p)}</span>{p.word.text}</span>
										{:else}
										<a class="lw t-ui-sm text-fg" href={hrefOf(p.href)} data-tile-word><span class="mk" aria-hidden="true">{@render mark(p)}</span>{p.word.text}</a>
										{/if}
									</div>
									{#if e.entry.window}{@render entryOne(e)}{/if}
								</div>
							{:else}
							<section class="lenv" data-env={e.tier}>
								{@render chipHead(e)}
								{#if e.entry.window}{@render entryOne(e)}{/if}
								{#each e.columns as c (c.key)}
									{#if e.columns.length > 1}<span class="wave text-fg-muted">Wave {c.wave}</span>{/if}
									<div class="grid2" data-col={c.key}>{@render colTiles(e, c)}</div>
								{/each}
															</section>
							{/if}
						{/each}
					</div>
				{/if}
			</div>
			{#if horizontal && openEnv && open?.what === 'waiting'}<WhyWaitingRows env={openEnv} cap={WAIT_CAP} />{/if}
			{#if pickPlace && pickEnv}{@render placeApps(pickPlace, pickEnv)}{/if}
		</Card>
	{/if}
{/snippet}

{#snippet placeApps(p: WhyPlace, e: WhyEnv)}
	<!-- PAGE MODE: the apps of one place that need a look, in the waiting rows' shape (WhyWaitingRows): glyph, name, mark + one word; each row opens the app's rollout; capped -->
	<div class="pdh" data-place-apps={p.key}><Chip role="env" theme={envTheme(e.tier)} label={e.tier} /><span class="t-ui-sm text-fg">{p.label}</span><span class="t-meta tabular-nums text-fg-muted">{p.apps.length} need a look</span></div>
	<ul class="pdrawer m-0 list-none p-0">
		{#each p.apps.slice(0, WAIT_CAP) as l (l.app)}
			<li><a class="prow" href={hrefOf(l.href)}>
				<AppGlyph name={l.app} size={20} /><span class="t-ui text-fg">{l.app}</span>
				<span class="pcause">{#if l.key === 'rolledBack'}<span class="own-rb" aria-hidden="true"><UndoOutline class="h-2.5 w-2.5" /></span>{:else}<StatusMark state={MARK_OF[l.key]} />{/if}<span class="t-ui-sm text-fg-muted">{l.cause ?? l.word}</span></span>
			</a></li>
		{/each}
		{#if p.apps.length > WAIT_CAP}<li><a class="prow nav-link t-ui-sm" href={hrefOf('/rollouts')}>+{p.apps.length - WAIT_CAP} more<ChevronRightOutline class="h-3 w-3" aria-hidden="true" /></a></li>{/if}
	</ul>
{/snippet}

{#if only}
	{@render body()}
{:else}
	<div class="w-full px-4 py-6 sm:px-6" data-environments-page data-held-amber data-opt="EnvsWhy">
		<h1 class="sr-only">Environments</h1>
		{@render body()}
	</div>
{/if}


<style>
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 48px 16px; text-align: center; }
	/* THE CANVAS (Stages' .stg-canvas): the block centred on the dots */
	.why-canvas { display: flex; flex-direction: column; justify-content: center; padding: 16px; border-bottom-left-radius: 7px; border-bottom-right-radius: 7px; }
	.why-canvas.h { padding: 24px 12px; }
	.graph { display: grid; width: 100%; margin-inline: auto; align-items: start; }
	.gwrap.mb { position: absolute; left: 0; top: 0; width: 0; height: 0; overflow: hidden; visibility: hidden; pointer-events: none; }
	.gwrap.mb .graph { width: max-content; }
	.why-canvas { position: relative; }
	.hrow { min-width: 0; margin-bottom: 8px; }
	.erow { min-width: 0; width: 0; overflow: visible; min-height: 40px; margin-bottom: 12px; }
	.ch { display: flex; align-items: center; min-width: 0; }
	.chiplink { display: inline-flex; }
	.hair { flex: 1; min-width: 0; height: 1px; margin: 0 12px; background: var(--k-line); }
	/* the entry: TWO one-line rows under the env tag, never wrapping; they are part of the first column's max-content */
	.entry { width: max-content; display: flex; flex-direction: column; gap: 4px; white-space: nowrap; }
	.e1 { display: inline-flex; align-items: center; gap: 8px; margin: 0 -4px; padding: 0 4px; background: var(--k-ground); }
	.e2 { margin: 0 -4px; padding: 0 4px; background: var(--k-ground); width: max-content; }
	.e1 :global(svg) { flex: none; }
	.wave { display: block; width: max-content; font-size: 14px; line-height: 20px; font-weight: 500; margin: 0 -4px 12px; padding: 0 4px; background: var(--k-ground); white-space: nowrap; }
	/* a column: its tiles, worst first, one gap between */
	.col { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
	/* TILES (Stages' .stg-tile at the Progress tab's scale, 0.8 of the film): 80 tall, radius 8, a hairline, mark 18, name 17/600, ONE state word 13/500 */
	.tile { display: grid; grid-template-columns: 18px minmax(0, 1fr); align-items: center; column-gap: 8px; height: 80px; padding: 0 12px; border: 1px solid var(--k-line); border-radius: 8px; background: var(--k-surface); min-width: 0; }
	.tile:hover { background: var(--k-hover); }
	.tile:focus-visible, .wpill:focus-visible, .wrow44:focus-visible, .chiplink:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.tile.bad { background: color-mix(in oklab, var(--k-danger-tint) 28%, var(--k-surface)); }
	.tile.bad:hover { background: color-mix(in oklab, var(--k-danger-tint) 40%, var(--k-surface)); }
	.tile.quiet { background: var(--k-ground); border-style: dashed; border-color: var(--k-line-strong); }
	.mk { display: flex; width: 18px; height: 18px; align-items: center; justify-content: center; }
	.mk > :global(*) { transform: scale(1.125); }
	.tx { display: flex; flex-direction: column; min-width: 0; }
	.nm { align-self: flex-start; width: max-content; font-size: 16px; line-height: 22px; font-weight: 600; letter-spacing: -0.01em; white-space: nowrap; }
	.l2 { display: block; align-self: flex-start; width: max-content; white-space: nowrap; font-size: 13px; line-height: 18px; font-weight: 500; margin-top: 4px; }
	button.tile { text-align: left; font: inherit; color: inherit; width: 100%; cursor: pointer; }
	button.tile:hover, button.tile[aria-expanded='true'] { background: var(--k-hover); }
	button.tile.bad:hover, button.tile.bad[aria-expanded='true'] { background: color-mix(in oklab, var(--k-danger-tint) 40%, var(--k-surface)); }
	button.lw { background: none; border: 0; padding: 0; font: inherit; color: inherit; cursor: pointer; }
	/* the page's place-apps drawer: the same rows as WhyWaitingRows (.dh / .drawer / .wrow), 44px, glyph + name left, mark + one word right */
	.pdh { display: flex; align-items: center; gap: 8px; padding: 12px 16px 0; border-top: 1px solid var(--k-line-subtle); }
	.pdrawer { padding: 4px 16px 12px; }
	.prow { display: flex; align-items: center; gap: 8px 12px; min-height: 44px; padding: 4px 8px; border-radius: 6px; }
	.prow:hover { background: var(--k-hover); }
	.prow:focus-visible, button.tile:focus-visible, button.lw:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.pcause { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; min-width: 0; }
	.wait circle { fill: none; stroke: var(--k-fg-subtle); stroke-width: 1.5; }
	/* the rollback mark: StageTallies' own-rb / LookListCard's, an undo glyph in a held-ringed disc */
	.own-rb { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 999px; border: 1px solid var(--k-held-line); color: var(--k-held-solid); background: var(--k-held-tint); flex: none; }
	/* CONNECTORS (Stages): one 1.5px neutral line at the first tile's mark centre, across the fluid gap track; healthy spends no hue */
	.cn { position: relative; height: 80px; min-width: 0; }
	.cn::before { content: ''; position: absolute; top: 39.25px; left: -1px; right: -1px; height: 1.5px; background: var(--k-line-strong); }
	/* "N waiting" ON the connector into an env: the env-strip pill (radius 6, a neutral hairline, surface fill, neutral ink), the disclosure button */
	.wpill { position: absolute; z-index: 1; top: 40px; left: 50%; transform: translate(-50%, -50%); display: inline-flex; align-items: center; height: 28px; padding: 0 8px; border: 1px solid var(--k-line); border-radius: 6px; background: var(--k-surface); white-space: nowrap; }
	.wpill:hover, .wpill[aria-expanded='true'] { background: linear-gradient(var(--k-hover), var(--k-hover)), var(--k-surface); }
	/* THE STACKED LIST (phone): the tiles at 44px+ rows in two columns, the type at the list sizes */
	.lone { display: flex; flex-direction: column; justify-content: center; min-height: 44px; min-width: 0; container-type: inline-size; border-radius: 8px; }
	.lone + .lone { margin-top: -12px; }
	.lone.bad { background: color-mix(in oklab, var(--k-danger-tint) 28%, var(--k-ground)); padding: 0 8px; }
	.lone1 { display: flex; align-items: center; gap: 12px; min-height: 44px; min-width: 0; }
	.lw { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; white-space: nowrap; }
	.lec { container-type: inline-size; min-width: 0; }
	.lone .lec { margin: -8px 0 8px; }
	.le { display: flex; align-items: center; gap: 8px; min-width: 0; white-space: nowrap; overflow: hidden; }
	.le > span { overflow: hidden; text-overflow: ellipsis; }
	.le :global(svg) { flex: none; }
	.le-short { display: none; }
	@container (max-width: 300px) { .le-full { display: none; } .le-short { display: inline; } }
	.list { display: flex; flex-direction: column; gap: 24px; }
	.lenv { display: flex; flex-direction: column; gap: 8px; }
	.lwait { margin: -8px 0; }
		.lenv .wave { font-size: 12px; line-height: 16px; margin: 4px -4px 0; }
	.grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
	.grid2 > :last-child:nth-child(odd) { grid-column: 1 / -1; }
	.list .tile { grid-template-columns: 16px minmax(0, 1fr); column-gap: 8px; height: auto; min-height: 56px; padding: 8px 12px; }
	.list .mk, .list .mk > :global(*) { transform: none; width: 16px; height: 16px; }
	.list .nm { font-size: 14px; line-height: 20px; }
	.list .l2 { font-size: 12px; line-height: 16px; margin-top: 0; }
	.wrow44 { position: relative; display: flex; align-items: center; min-height: 44px; padding: 0; background: none; }
	.wrow44::before { content: ''; position: absolute; left: 16px; top: -8px; bottom: -8px; width: 1.5px; background: var(--k-line-strong); }
	.vpill { position: relative; display: inline-flex; align-items: center; height: 28px; padding: 0 8px; border: 1px solid var(--k-line); border-radius: 6px; background: var(--k-surface); white-space: nowrap; }
	.wrow44:hover .vpill, .wrow44[aria-expanded='true'] .vpill { background: linear-gradient(var(--k-hover), var(--k-hover)), var(--k-surface); }
</style>
