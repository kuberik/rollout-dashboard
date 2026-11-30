<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENVIRONMENTS (ship-envs-v2, 2026-11-30; Luka: "the page should be rethought: what it shows and how"). The operator's question:
	 * "where along the line does something need a look?". ONE object: the pipeline, Dev → Test → Staging → Prod, Prod split into its real
	 * waves (pipeline.ts `prodWaves`, never invented), the stages joined by one line as the film's Progress canvas joins them. Each column
	 * lists only the apps that need a look there (failing, held with its cause, deploying / checking / paused); the healthy ones fold to
	 * "N healthy ›", which opens that environment's healthy section. Narrow: the columns stack in flow order. Wide: they share the width.
	 * No tiles, no bars, no arrivals, no rail: the facts that moved out live on /envs/<name> and /activity. Composition is pipeline.ts (unit-tested).
	 */
	import { GridOutline, ChevronRightOutline } from 'flowbite-svelte-icons';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { href } from '$lib/paths';
	import { envTheme } from './rollout-view';
	import EnvAppRow from './env/EnvAppRow.svelte';
	import { environmentsPipeline } from './env/pipeline';
	import type { PageProps } from './pages';

	let { state: hs }: PageProps = $props();
	const P = $derived(environmentsPipeline(hs));
	const cols = $derived(P.stages.flatMap((s) => s.cols));
	const nCols = $derived(cols.length);
	/* a column with apps to show gets the room (3fr); one that only folds its healthy apps stays narrow (2fr) */
	const tracks = $derived(cols.map((c) => (c.look.length ? 'minmax(0, 3fr)' : 'minmax(max-content, 2fr)')).join(' '));
	/** the page's own width (the sidebar eats part of the viewport): the columns sit side by side only where each gets 168px */
	let W = $state(0);
	const across = $derived(W === 0 || W - 96 >= nCols * 150 + (nCols - 1) * 24);
	const INK = { danger: 'text-danger', held: 'text-held' } as const;
</script>

<div class="w-full px-4 py-6 sm:px-6" bind:clientWidth={W} data-environments-page>
	<h1 class="sr-only">Environments</h1>
	{#if P.empty}
		<div class="empty" data-list-empty>
			<GridOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
			<p class="t-ui text-fg">No environments yet</p>
			<p class="t-meta text-fg-subtle">A rollout deployed to an environment shows up here.</p>
		</div>
	{:else}
		<div class="canvas-dots pipe-canvas" data-pipeline data-across={across} data-waves={P.waves}>
			<!-- data-layout="sections": each column is its own environment (a section), sharing the width fluidly; no list is split -->
			<ol class="pipe" class:pipe-across={across} data-layout="sections" style="--tracks:{tracks}">
				{#each P.stages as st, i (st.tier)}
					<li class="stage" style="--span:{st.cols.length}" data-stage={st.tier}>
						<div class="stage-h" class:stage-last={i === P.stages.length - 1}>
							<a class="stage-chip" href={href(st.href)} aria-label="Open {st.tier}"><Chip role="env" theme={envTheme(st.tier)} label={st.tier} wide /></a>
							<span class="stage-rule" aria-hidden="true"></span>
						</div>
						{#each st.cols as c (c.key)}
							<section class="col" data-col={c.key} aria-label={c.wave ? `${st.tier} wave ${c.wave}` : st.tier}>
								<p class="col-wave t-ui-sm text-fg-muted">{#if c.wave}Wave {c.wave}{/if}</p>
								<div class="col-box">
									{#if c.look.length}
										<p class="col-h t-meta tabular-nums" data-col-counts>
											{#each c.counts.filter((x) => !/ healthy$/.test(x.text)) as part, j (part.text)}{#if j}<span class="text-fg-subtle">{' · '}</span>{/if}<span class={part.ink ? INK[part.ink] : 'text-fg-muted'}>{part.text}</span>{/each}
										</p>
										<ul class="col-rows">{#each c.look as l (l.app)}<EnvAppRow line={l} />{/each}</ul>
									{/if}
									{#if c.healthy}
										<a class="col-foot t-ui-sm" class:col-foot-only={!c.look.length} href={href(c.healthyHref)} data-healthy-fold={c.healthy}>
											<StatusMark state="newest" />
											<span class="tabular-nums">{c.healthy} healthy</span>
											<ChevronRightOutline class="h-3 w-3" aria-hidden="true" />
										</a>
									{/if}
								</div>
							</section>
						{/each}
					</li>
				{/each}
			</ol>
		</div>
	{/if}
</div>

<style>
	.pipe-canvas { border: 1px solid var(--k-line); border-radius: 8px; padding: 24px; min-width: 0; }
	.pipe { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 24px; min-width: 0; }
	.stage { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
	/* across: one grid of columns; each stage spans its columns (subgrid), so every box starts at one y and the line runs on one row */
	.pipe-across { display: grid; grid-template-columns: var(--tracks); grid-template-rows: auto auto auto; column-gap: 24px; row-gap: 0; }
	.pipe-across .stage { display: grid; grid-column: span var(--span); grid-row: 1 / span 3; grid-template-columns: subgrid; grid-template-rows: subgrid; gap: 0; column-gap: 24px; }
	.pipe-across .stage-h { grid-column: 1 / -1; grid-row: 1; }
	.pipe-across .col { display: contents; }
	.pipe-across .col-wave { grid-row: 2; }
	.pipe-across .col-box { grid-row: 3; }
	/* the stage line: the chip, then a hairline to the next stage (it runs across the 24px gap, as the Progress canvas joins its stages) */
	.stage-h { display: flex; align-items: center; gap: 12px; min-width: 0; padding-bottom: 8px; }
	.stage-chip { position: relative; display: inline-flex; border-radius: 4px; }
	/* the 20px chip keeps its size; its link reaches 44px tall */
	.stage-chip::after { content: ''; position: absolute; inset: -12px -8px; }
	.stage-chip:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.stage-rule { flex: 1 1 auto; height: 1px; background: var(--k-line); }
	.pipe-across .stage-h:not(.stage-last) .stage-rule { margin-right: -24px; }
	.col-wave { margin: 0; min-height: 0; }
	.pipe-across .col-wave { padding: 4px 0 12px; }
	.col-wave:empty { display: none; }
	.pipe-across .col-wave:empty { display: block; }
	.col-box { border: 1px solid var(--k-line); border-radius: 8px; background: var(--k-surface); min-width: 0; overflow: hidden; align-self: start; }
	.col + .col .col-wave { margin-top: 8px; }
	.pipe-across .col + .col .col-wave { margin-top: 0; }
	.col-h { margin: 0; padding: 10px 12px; border-bottom: 1px solid var(--k-line); }
	.col-rows { margin: 0; padding: 0; }
	.col-foot { white-space: nowrap; display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 12px; border-top: 1px solid var(--k-line); color: var(--k-fg-muted); }
	.col-foot-only { border-top: 0; }
	.col-foot:hover { background: var(--k-hover); color: var(--k-fg); }
	.col-foot:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 32px 16px; text-align: center; border: 1px solid var(--k-line); border-radius: 8px; }
	.empty p { margin: 0; }
	@media (max-width: 639.98px) { .pipe-canvas { padding: 16px; } }
</style>
