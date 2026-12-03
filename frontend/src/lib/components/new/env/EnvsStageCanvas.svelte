<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENVIRONMENTS, TAKE E1: THE STAGE CANVAS (?opt=e1, exp/envs-r8; Luka 2026-12-03: "environments just look bland. and waves shouldn't
	 * take up as much space as the entire environment").
	 * The operator's question: "where along the pipeline does anything need a look?". ONE drawing answers it: the App Progress canvas
	 * (film5.js `progressPanel`, /apps/<app>/progress) lifted to the fleet. A dotted ground, FOUR equal place blocks (Dev, Test, Staging,
	 * Prod; the four peers) joined by one connector. A block = [env badge ... N apps] / its tallies ([mark] 3 failing, [mark] 3, ...;
	 * StageTallies) / a proportion BAND of its apps (settled is neutral, so colour lands only where something needs a look). Prod's waves
	 * are NOT blocks: three short pieces of Prod's band, each with a dot and its number, inside Prod's block, so a wave never gets the
	 * width or weight of an environment. The first stage with a live failure is the focal block: its first mark wears the film's ring.
	 * Tracks grow to 400 and the connector takes the rest (2560 / 3840 draw a longer pipeline, not slabs). The list names the apps.
	 * AD r1 (envs-r8): app glyphs left the blocks (six identity hues beside state marks), rolled back is never dropped, healthy is neutral.
	 * Why nothing fits: the Progress canvas draws ONE app's places; this draws the fleet per stage. Borrows its place card (radius 10,
	 * surface on the dotted ground), the 40px connector and the env badge row. Model: stage-model.ts (unit-tested).
	 */
	import { GridOutline, ChevronDoubleRightOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { href as hrefOf } from '$lib/paths';
	import { envTheme } from '../rollout-view';
	import { environmentsPipeline } from './pipeline';
	import { stageSummaries, segmentsOf, SEG_COLOR, markColor } from './stage-model';
	import StageTallies from './StageTallies.svelte';
	import LookListCard from './LookListCard.svelte';
	import type { PageProps } from '../pages';
	import './held-amber.css';

	let { state: hs }: PageProps = $props();
	const P = $derived(environmentsPipeline(hs));
	const stages = $derived(stageSummaries(P));
	const appsWord = (n: number) => `${n} ${n === 1 ? 'app' : 'apps'}`;
</script>

<div class="w-full px-4 py-6 sm:px-6" data-environments-page data-held-amber data-opt="EnvsStageCanvas">
	<h1 class="sr-only">Environments</h1>
	{#if P.empty}
		<div class="empty" data-list-empty>
			<GridOutline class="h-5 w-5 text-fg-disabled" aria-hidden="true" />
			<p class="t-ui text-fg">No environments yet</p>
			<p class="t-meta text-fg-subtle">A rollout deployed to an environment shows up here.</p>
		</div>
	{:else}
		<div class="stack">
			<Card icon={ChevronDoubleRightOutline} title="Pipeline" padded={false}>
				<div class="cw">
					<!-- data-layout="canvas": the four stages are a drawing (the Progress canvas), not one list split into columns -->
					<ol class="canvas" data-layout="canvas" data-stage-canvas>
						{#each stages as s (s.tier)}
							<li class="cell" data-stage={s.tier}>
								<a class="block" class:focal={s.focal} href={hrefOf(s.href)} title={s.tallies.map((t) => t.text).join(' · ')} data-focal={s.focal ? '' : undefined}>
									<span class="top">
										<Chip role="env" theme={envTheme(s.tier)} label={s.tier} wide />
										{#if !(s.tallies.length === 1 && s.tallies[0].kind === 'healthy')}<span class="t-meta text-fg-subtle tabular-nums" data-stage-total>{appsWord(s.total)}</span>{/if}
									</span>
									<StageTallies tallies={s.tallies} ring={s.focal} />
									{#if s.waves.length}
										<span class="waves" data-waves={s.waves.length}>
											{#each s.waves as w (w.wave)}
												<span class="wave" title="Wave {w.wave}: {w.word}" data-wave={w.wave}>
													<span class="band">{#each segmentsOf(w.parts) as g (g.kind)}<i class="seg" style="flex-grow:{g.n}; background:{SEG_COLOR[g.kind]}"></i>{/each}</span>
													<span class="wl t-ui-sm text-fg-subtle tabular-nums"><span class="wd" style="background:{markColor(w.mark)}" aria-hidden="true"></span><span class="wlong">Wave {w.wave}</span><span class="wshort">W{w.wave}</span></span>
												</span>
											{/each}
										</span>
									{:else}
										<span class="band" aria-hidden="true">{#each segmentsOf(s.parts) as g (g.kind)}<i class="seg" style="flex-grow:{g.n}; background:{SEG_COLOR[g.kind]}"></i>{/each}</span>
									{/if}
								</a>
							</li>
						{/each}
					</ol>
				</div>
			</Card>
			<LookListCard {P} {hs} />
		</div>
	{/if}
</div>

<style>
	.stack { display: flex; flex-direction: column; gap: 16px; }
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 48px 16px; text-align: center; }

	/* the canvas: the Progress page's dotted ground. Four EQUAL tracks (the four peers) that grow to a place card's comfortable width
	   (400) and then let the connector take the rest, so a wide screen draws a longer pipeline, never a stretched slab */
	.cw { container: stagecanvas / inline-size; background-image: radial-gradient(circle, var(--k-line) 1px, transparent 1.2px); background-size: 24px 24px; background-position: 12px 12px; }
	.canvas { position: relative; list-style: none; margin: 0; padding: 32px 24px; display: grid; grid-template-columns: repeat(4, minmax(0, 400px)); justify-content: space-between; column-gap: 40px; row-gap: 12px; }
	/* the connector: ONE line behind the blocks, through the badge row's centre (the film joins places at their middle) */
	.canvas::before { content: ''; position: absolute; left: 24px; right: 24px; top: calc(32px + 16px + 14px); height: 1px; background: var(--k-line-strong); }
	.cell { position: relative; min-width: 0; }
	.block { display: flex; flex-direction: column; gap: 12px; height: 100%; padding: 16px; border: 1px solid var(--k-line); border-radius: 10px; background: var(--k-surface); color: var(--k-fg); }
	.block:hover { background: var(--k-hover); }
	.block:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.top { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 28px; }

	/* the band: how the stage's apps split; settled is neutral, colour only where something needs a look. 6 tall, radius 4 */
	.band { display: flex; gap: 2px; height: 6px; width: 100%; border-radius: 4px; overflow: hidden; margin-top: auto; }
	.seg { display: block; min-width: 4px; height: 100%; }
	/* Prod's waves: three short pieces of ONE band inside Prod's block, each with a small dot and its number under it */
	.waves { display: flex; gap: 8px; width: 100%; margin-top: auto; }
	.wave { display: flex; flex-direction: column; gap: 6px; flex: 1 1 0; min-width: 0; }
	.wave .band { margin-top: 0; }
	.wl { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
	.wd { width: 6px; height: 6px; border-radius: 999px; flex: none; }
	.wshort { display: none; }

	/* below ~720 of canvas: a 2 x 2 grid, no connector (the order reads left-to-right, top-to-bottom) */
	@container stagecanvas (max-width: 719px) {
		.canvas { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 12px; padding: 16px; }
		.canvas::before { display: none; }
		.block { padding: 12px; }
		.wlong { display: none; }
		.wshort { display: inline; }
	}
</style>
