<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENVIRONMENTS (ship-envs-v2, 2026-11-30; Luka: "the page should be rethought: what it shows and how"). The operator's question:
	 * "where along the line does something need a look?". ONE object, the Pipeline card (Card, 47px header, its rollup = the estate's adverse
	 * counts, linking to the first failing column): Dev → Test → Staging → Prod, Prod split into its real waves (pipeline.ts `prodWaves`, never
	 * invented), the columns joined by one line as the Progress canvas (:1438 /apps/<app>/progress) joins its nodes. A column lists only the apps
	 * that need a look there (failing, held with its cause, in progress); its healthy apps fold to "N healthy", which opens in place. A column
	 * with nothing to look at is a compact node on the line, not an empty card.
	 * Width: every column with rows gets at least 240px; below that the line wraps once before Prod (r5: Prod's waves side by side on a second row), then every column stacks in flow order.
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
	import { environmentsPipeline, capLook } from './env/pipeline';
	import type { PageProps } from './pages';

	let { state: hs }: PageProps = $props();
	const P = $derived(environmentsPipeline(hs));
	const INK = { danger: 'text-danger', held: 'text-held' } as const;
	const MIN = 240, NODE = 136, GAP = 24;
	/** the card body's own width (the sidebar eats part of the viewport): the layout steps on it, not on the viewport */
	let W = $state(0);
	const need = (cols: { look: unknown[] }[]) => cols.reduce((n, c) => n + (c.look.length ? MIN : NODE), 0) + (cols.length - 1) * GAP + 48;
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
	const track = (looks: boolean) => (looks ? 'minmax(0, 1fr)' : 'max-content');
	const tracksOf = (stages: typeof P.stages) => stages.flatMap((st) => st.cols.map((c) => track(!!c.look.length))).join(' ');
	/** "+N more" opened, per column */
	let more = $state<Record<string, boolean>>({});
	let open = $state<Record<string, boolean>>({});
</script>

<div class="w-full px-4 py-6 sm:px-6" data-environments-page>
	<h1 class="sr-only">Environments</h1>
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
									{@const cap = capLook(c.look)}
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
												<button type="button" class="col-foot col-more t-ui-sm" onclick={() => (more[c.key] = true)} data-look-more={cap.more.length}>
													<span class="tabular-nums">+{cap.more.length} more</span>
													<ChevronRightOutline class="h-3 w-3" aria-hidden="true" />
												</button>
											{/if}
											{#if c.healthy.length}
												<button type="button" class="col-foot t-ui-sm" class:col-foot-only={!c.look.length} aria-expanded={!!open[c.key]} onclick={() => (open[c.key] = !open[c.key])} data-healthy-fold={c.healthy.length}>
													<StatusMark state="newest" />
													<span class="tabular-nums">{c.healthy.length} healthy</span>
													<ChevronRightOutline class="fold-chev h-3 w-3" aria-hidden="true" />
												</button>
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

<style>
	.pl-roll { color: inherit; }
	.pl-roll[href]:hover { text-decoration: underline; text-underline-offset: 3px; }
	.pipe-canvas { padding: 24px; min-width: 0; border-bottom-left-radius: 7px; border-bottom-right-radius: 7px; }
	.pipe { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 24px; min-width: 0; }
	/* wrap: the line's two rows, 32px apart (a section step) */
	.pipe-wrap + .pipe-wrap { margin-top: 32px; }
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
	.stage-chip::after { content: ''; position: absolute; inset: -12px -8px; }
	.stage-chip:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.stage-rule { flex: 1 1 auto; height: 1px; background: var(--k-line); }
	.pipe-across .stage-h:not(.stage-last) .stage-rule, .pipe-wrap .stage-h:not(.stage-last):not(.stage-row-end) .stage-rule { margin-right: -24px; }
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
	/* "+N more": the folded tail of the needs-a-look rows; quiet like the healthy fold, no mark (its rows carry their own) */
	.col-more { padding-left: 36px; }
	.col-foot:hover { background: var(--k-hover); color: var(--k-fg); }
	.col-foot:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.col-foot :global(.fold-chev) { transition: transform 120ms; }
	.col-foot[aria-expanded='true'] :global(.fold-chev) { transform: rotate(90deg); }
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 32px 16px; text-align: center; border: 1px solid var(--k-line); border-radius: 8px; }
	.empty p { margin: 0; }
	@media (max-width: 639.98px) { .pipe-canvas { padding: 16px; } }
	@media (prefers-reduced-motion: reduce) { .col-foot :global(.fold-chev) { transition: none; } }
</style>
