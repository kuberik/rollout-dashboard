<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENVIRONMENTS (ship-envs-v2, 2026-11-30; Luka: "the page should be rethought: what it shows and how"). The operator's question:
	 * "where along the line does something need a look?". ONE object, the Pipeline card (Card, 47px header, its rollup = the estate's adverse
	 * counts, linking to the first failing column): Dev → Test → Staging → Prod, Prod split into its real waves (pipeline.ts `prodWaves`, never
	 * invented), the columns joined by one line as the Progress canvas (:1438 /apps/<app>/progress) joins its nodes. A column lists only the apps
	 * that need a look there (failing, held with its cause, in progress); its healthy apps fold to "N healthy", which opens in place. A column
	 * with nothing to look at is a compact node on the line, not an empty card.
	 * Width: every column with rows gets at least 180px per unit of its weight (AD r5 E2; 180, not 220, so the line wraps only below ~1700px of canvas: a wrapped row hands Dev/Staging the whole width, which would make them WIDER at 1920 than at 3840); below that the line wraps once before Prod (r5: Prod's waves side by side on a second row), then every column stacks in flow order.
	 * Wide screens share the width (rows go one-line from 400px of column). No title: the top bar names the page (CLAUDE.md "a page title that
	 * repeats the navbar is a duplicate"); the card header is the page's head. Composition is pipeline.ts (unit-tested).
	 */
	import { GridOutline, ChevronRightOutline, ChevronDoubleRightOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { href } from '$lib/paths';
	import { envTheme } from './rollout-view';
	import EnvAppRow from './env/EnvAppRow.svelte';
	import { environmentsPipeline, capLook, rowCaps, LOOK_CAP } from './env/pipeline';
	import type { PageProps } from './pages';
	import { page } from '$app/state';
	import EnvsFilmLine from './env/EnvsFilmLine.svelte';
	import EnvsFilmMatrix from './env/EnvsFilmMatrix.svelte';
	import EnvsFilmCards from './env/EnvsFilmCards.svelte';
	import EnvironmentsMain from './env/main/EnvironmentsMain.svelte';
	import EnvsStageCanvas from './env/EnvsStageCanvas.svelte';
	import EnvsStageRings from './env/EnvsStageRings.svelte';
	import EnvsWhy from './env/EnvsWhy.svelte';
	import LabelRow from './LabelRow.svelte';

	let { state: hs }: PageProps = $props();
	/** exp/envs-film: the film-bar options behind ?opt=film (the stage line + one list, the lead after AD r1), film2 (the matrix), film3 (stage cards),
	    and main's page (truth fixes only) behind ?opt=main; the default is unchanged */
	const opt = $derived(page.url.searchParams.get('opt'));
	const P = $derived(environmentsPipeline(hs));
	const INK = { danger: 'text-fg', held: 'text-fg' } as const;
	const MIN = 180, NODE = 136, GAP = 24;
	/** AD r5 E2: a column's share of its row: 1 for up to two rows, growing to 2 at eight, so the long column gets the width to run its rows
	    on one line and a short one stops being a wide empty box */
	const weight = (n: number) => 1 + Math.min(1, Math.max(0, n - 2) / 6);
	/** the card body's own width (the sidebar eats part of the viewport): the layout steps on it, not on the viewport */
	let W = $state(0);
	const need = (cols: { look: unknown[] }[]) => cols.reduce((n, c) => n + (c.look.length ? MIN * weight(c.look.length) : NODE), 0) + (cols.length - 1) * GAP + 48;
	const allCols = $derived(P.stages.flatMap((s) => s.cols));
	/**
	 * 'across' every column side by side · 'wrap' (r5-envs-apps) the line breaks once, before Prod: Dev → Test → Staging on the first row,
	 * Prod's waves side by side on the second, each row sharing the full width (was: Prod's waves stacked under Wave 1 in one narrow track,
	 * which made Prod one long column beside sparse Dev/Test, Luka's "weird disbalance") · 'stack' every column stacked in flow order (phone)
	 */
	const lead = $derived(P.stages.filter((s) => s.tier !== 'prod'));
	const prod = $derived(P.stages.filter((s) => s.tier === 'prod'));
	const mode = $derived.by((): 'across' | 'wrap' | 'stack' => {
		if (W === 0 || W >= need(allCols)) return 'across';
		const leadCols = lead.flatMap((s) => s.cols), prodCols = prod.flatMap((s) => s.cols);
		return P.waves && leadCols.length && W >= need(leadCols) && W >= need(prodCols) ? 'wrap' : 'stack';
	});
	/** the rows of the line: one row, or (wrap) the stages before Prod and Prod */
	const rows = $derived(mode === 'wrap' ? [lead, prod] : [P.stages]);
	/** a column that lists apps takes its `weight` of the free width; one with nothing to list is a node as wide as its words */
	const track = (n: number) => (n ? `minmax(0, ${weight(n).toFixed(2)}fr)` : 'max-content');
	const tracksOf = (stages: typeof P.stages) => stages.flatMap((st) => st.cols.map((c) => track(c.look.length))).join(' ');
	/** AD r5 E2: each column folds its in-progress rows to about its tallest neighbour's height on the same row of the line (stack: LOOK_CAP) */
	const caps = $derived(rowCaps(rows.map((r) => r.flatMap((s) => s.cols))));
	const capOf = (key: string) => (mode === 'stack' ? LOOK_CAP : (caps.get(key) ?? LOOK_CAP));
	/** "+N in progress" opened, per column */
	let more = $state<Record<string, boolean>>({});
	let open = $state<Record<string, boolean>>({});
</script>

{#if opt === 'film'}<EnvsFilmLine state={hs} />
{:else if opt === 'film2'}<EnvsFilmMatrix state={hs} />
{:else if opt === 'film3'}<EnvsFilmCards state={hs} />
{:else if opt === 'main'}<EnvironmentsMain state={hs} />
<!-- exp/envs-r8 (Luka 2026-12-03 "bland", waves as big as an environment): e1 the stage canvas, e2 the stage line with gauges -->
{:else if opt === 'e1'}<EnvsStageCanvas state={hs} />
{:else if opt === 'e2'}<EnvsStageRings state={hs} />
<!-- envs-r10 (Luka 2026-12-03 "why would a user even visit environments"): the environment as an object; ENVIRONMENTS-WHY.md -->
{:else if opt === 'why'}<EnvsWhy state={hs} />
{:else}
<div class="w-full px-4 py-6 sm:px-6" data-environments-page>
	<h1 class="sr-only">Environments</h1>
	<LabelRow />
	{#if P.empty}
		<div class="empty" data-list-empty>
			<GridOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
			<p class="t-ui text-fg">No environments yet</p>
			<p class="t-meta text-fg-subtle">A rollout deployed to an environment shows up here.</p>
		</div>
	{:else}
		<Card icon={ChevronDoubleRightOutline} title="Pipeline" padded={false}>
			{#snippet rollup()}
				{#if P.rollup.length}
					<a class="pl-roll t-meta tabular-nums" href={P.firstFailing ? `#col-${P.firstFailing}` : undefined} data-pipeline-rollup>
						{#each P.rollup as part, j (part.text)}{#if j}<span class="text-fg-subtle">{' · '}</span>{/if}<span class={part.ink ? INK[part.ink] : ''}>{part.text}</span>{/each}
					</a>
				{/if}
			{/snippet}
			<div class="canvas-dots pipe-canvas" bind:clientWidth={W} data-pipeline data-mode={mode} data-waves={P.waves}>
				<!-- data-layout="sections": each column is its own environment (a section), sharing the width fluidly; no list is split -->
				{#each rows as row, ri (ri)}
				<ol class="pipe pipe-{mode}" style="--tracks:{tracksOf(row)}" data-layout="sections" data-pipe-row={ri}>
					{#each row as st, i (st.tier)}
						<!-- data-layout-node: a stage with nothing to look at is a compact node on the line (as wide as its chip), not a column; the free width goes to the stages that list apps -->
						<li class="stage" style="--span:{st.cols.length}" data-stage={st.tier} data-layout-node={st.cols.every((c) => !c.look.length) ? '' : undefined}>
							<div class="stage-h" class:stage-last={st === P.stages[P.stages.length - 1]} class:stage-row-end={i === row.length - 1}>
								<a class="stage-chip" href={href(st.href)} aria-label="Open {st.tier}"><Chip role="env" theme={envTheme(st.tier)} label={st.tier} wide /></a>
								<span class="stage-rule" aria-hidden="true"></span>
							</div>
							<div class="stage-cols">
								{#each st.cols as c, ci (c.key)}
									{@const cap = capLook(c.look, capOf(c.key))}
									<section class="col" class:col-first={i === 0 && ci === 0} id="col-{c.key}" data-col={c.key} aria-label={c.wave ? `${st.tier} wave ${c.wave}` : st.tier}>
										<p class="col-wave t-ui-sm text-fg-muted">{#if c.wave}Wave {c.wave}{/if}</p>
										<div class="col-box" class:col-node={!c.look.length}>
											{#if c.look.length > 1}
												<p class="col-h t-meta tabular-nums" data-col-counts>
													{#each c.counts.filter((x) => !/ healthy$/.test(x.text)) as part, j (part.text)}{#if j}<span class="text-fg-subtle">{' · '}</span>{/if}<span class={part.ink ? INK[part.ink] : 'text-fg-muted'}>{part.text}</span>{/each}
												</p>
											{/if}
											{#if c.look.length}<ul class="col-rows">{#each more[c.key] ? c.look : cap.shown as l (l.app)}<EnvAppRow line={l} />{/each}</ul>{/if}
											{#if cap.more.length && !more[c.key]}
												<!-- AD r5 E4: ONE footer: the folded in-progress rows, then the healthy fold, the first word on the names' x -->
												<div class="col-foot col-foot-pair t-ui-sm" data-col-foot>
													<button type="button" class="foot-btn foot-more" onclick={() => (more[c.key] = true)} data-look-more={cap.more.length}><span class="tabular-nums">{cap.moreWord}</span></button>
													{#if c.healthy.length}
														<span class="text-fg-subtle" aria-hidden="true">·</span>
														<button type="button" class="foot-btn" aria-expanded={!!open[c.key]} onclick={() => (open[c.key] = !open[c.key])} data-healthy-fold={c.healthy.length}>
															<StatusMark state="newest" />
															<span class="tabular-nums">{c.healthy.length} healthy</span>
															<ChevronRightOutline class="fold-chev h-3 w-3" aria-hidden="true" />
														</button>
													{/if}
												</div>
											{:else if c.healthy.length}
												<button type="button" class="col-foot t-ui-sm" class:col-foot-only={!c.look.length} aria-expanded={!!open[c.key]} onclick={() => (open[c.key] = !open[c.key])} data-healthy-fold={c.healthy.length}>
													<StatusMark state="newest" />
													<span class="tabular-nums">{c.healthy.length} healthy</span>
													<ChevronRightOutline class="fold-chev h-3 w-3" aria-hidden="true" />
												</button>
											{/if}
											{#if c.healthy.length}
												{#if open[c.key]}<ul class="col-rows col-healthy">{#each c.healthy as l (l.app)}<EnvAppRow line={l} quiet />{/each}</ul>{/if}
											{/if}
										</div>
									</section>
								{/each}
							</div>
						</li>
					{/each}
				</ol>
				{/each}
			</div>
		</Card>
	{/if}
</div>
{/if}

<style>
	.pl-roll { color: inherit; }
	.pl-roll[href]:hover { text-decoration: underline; text-underline-offset: 3px; }
	.pipe-canvas { padding: 24px; min-width: 0; border-bottom-left-radius: 7px; border-bottom-right-radius: 7px; }
	.pipe { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 24px; min-width: 0; }
	/* wrap: the line's two rows, 32px apart (a section step) */
	.pipe-wrap + .pipe-wrap { margin-top: 32px; }
	/* AD r5 E1: the line continues: Staging's rule runs on to the canvas edge, and Prod's row opens with the same 1px rule from that edge
	   into its chip, ending in a small arrowhead, so the two rows read as one line that wrapped (as text does), not two pipelines */
	.pipe-wrap + .pipe-wrap .stage:first-child .stage-h::before { content: ''; position: absolute; left: -24px; top: 10px; width: 18px; height: 1px; background: var(--k-line); }
	.pipe-wrap + .pipe-wrap .stage:first-child .stage-h::after { content: ''; position: absolute; left: -7px; top: 6.5px; width: 0; height: 0; border-top: 4px solid transparent; border-bottom: 4px solid transparent; border-left: 5px solid var(--k-line-strong, var(--k-line)); }
	.pipe-wrap + .pipe-wrap .stage:first-child .stage-h { position: relative; }
	.stage { display: flex; flex-direction: column; min-width: 0; }
	.stage-cols { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
	/* across / wrap: one grid of columns per row; each stage spans its columns (subgrid), so every box starts at one y and the line runs on one row */
	.pipe-across, .pipe-wrap { display: grid; grid-template-columns: var(--tracks); grid-template-rows: auto auto 1fr; column-gap: 24px; row-gap: 0; }
	.pipe-across .stage, .pipe-wrap .stage { display: grid; grid-column: span var(--span); grid-row: 1 / span 3; grid-template-columns: subgrid; grid-template-rows: subgrid; column-gap: 24px; }
	.pipe-across .stage-h, .pipe-wrap .stage-h { grid-column: 1 / -1; grid-row: 1; }
	.pipe-across .stage-cols, .pipe-wrap .stage-cols, .pipe-across .col, .pipe-wrap .col { display: contents; }
	.pipe-across .col-wave, .pipe-wrap .col-wave { grid-row: 2; }
	.pipe-across .col-box, .pipe-wrap .col-box { grid-row: 3; }
	/* the stage line: the chip, then a hairline on to the next stage across the gap */
	.stage-h { display: flex; align-items: center; gap: 12px; min-width: 0; padding-bottom: 8px; }
	.stage-chip { position: relative; display: inline-flex; border-radius: 4px; }
	/* the 20px chip keeps its size; its link reaches 44px tall */
	.stage-chip::after { content: ''; position: absolute; inset: -14px -8px; z-index: 1; }
	.stage-chip:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.stage-rule { flex: 1 1 auto; height: 1px; background: var(--k-line); }
	.pipe-across .stage-h:not(.stage-last) .stage-rule, .pipe-wrap .stage-h:not(.stage-last) .stage-rule { margin-right: -24px; }
	.col { min-width: 0; }
	.col-wave { margin: 0; padding-bottom: 8px; }
	.col-wave:empty { display: none; }
	.pipe-across .col-wave:empty, .pipe-wrap .col-wave:empty { display: block; }
	.col-box { position: relative; border: 1px solid var(--k-line); border-radius: 8px; background: var(--k-surface); min-width: 0; align-self: start; }
	/* card to card: a connector from the previous column into this box, at its first row's height */
	.pipe-across .col:not(.col-first) .col-box::before, .pipe-wrap .col:not(.col-first) .col-box::before { content: ''; position: absolute; left: -25px; top: 21px; width: 24px; height: 1px; background: var(--k-line-strong, var(--k-line)); }
	.col-box:not(.col-node) { container: envrows / inline-size; }
	/* a column with nothing to look at: a compact node on the line, as wide as its words (no size containment, or it would measure 0) */
	.col-node { justify-self: start; }
	.col-h { margin: 0; padding: 12px; border-bottom: 1px solid var(--k-line); }
	.col-rows { margin: 0; padding: 0; overflow: hidden; }
	.col-healthy { border-top: 1px solid var(--k-line); }
	.col-foot { display: flex; align-items: center; gap: 8px; width: 100%; white-space: nowrap; min-height: 44px; padding: 0 12px; border-top: 1px solid var(--k-line); color: var(--k-fg-muted); text-align: left; }
	.col-foot-only { border-top: 0; }
	/* AD r5 E4: the one footer when in-progress rows are folded: "+3 in progress · ● 13 healthy", its first word on the names' x (12 + 16 + 8) */
	.col-foot-pair { gap: 8px; padding-left: 36px; }
	.col-foot-pair:hover { background: transparent; }
	.foot-btn { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; color: var(--k-fg-muted); white-space: nowrap; }
	.foot-btn:hover { color: var(--k-fg); text-decoration: underline; text-underline-offset: 3px; }
	.foot-btn:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; border-radius: 4px; }
	.foot-btn :global(.fold-chev) { transition: transform 120ms; }
	.foot-btn[aria-expanded='true'] :global(.fold-chev) { transform: rotate(90deg); }
	.col-foot:hover { background: var(--k-hover); color: var(--k-fg); }
	.col-foot:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.col-foot :global(.fold-chev) { transition: transform 120ms; }
	.col-foot[aria-expanded='true'] :global(.fold-chev) { transform: rotate(90deg); }
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 32px 16px; text-align: center; border: 1px solid var(--k-line); border-radius: 8px; }
	.empty p { margin: 0; }
	@media (max-width: 639.98px) { .pipe-canvas { padding: 16px; } }
	@media (prefers-reduced-motion: reduce) { .col-foot :global(.fold-chev) { transition: none; } }
</style>
