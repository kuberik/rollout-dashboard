<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENVIRONMENTS, TAKE E1: THE STAGE CANVAS (?opt=e1, exp/envs-r8; Luka 2026-12-03: "environments just look bland. and waves shouldn't
	 * take up as much space as the entire environment").
	 * The operator's question: "where along the pipeline does anything need a look?". ONE drawing answers it: the App Progress canvas
	 * (film5.js `progressPanel`, /apps/<app>/progress) lifted to the fleet. A dotted ground, FOUR equal place blocks (Dev, Test, Staging,
	 * Prod; the four peers) joined by one connector. A block = [env badge ... N apps] / [mark] counts / a proportion BAND (how many of its
	 * apps are settled, moving, held, failing: colour on the band and the mark only) / the glyphs of the apps that need a look there.
	 * Prod's waves are NOT blocks: they are segments of Prod's band, each with its own small mark and number, inside Prod's block, so a
	 * wave never gets the width or weight of an environment. The first stage with a live failure is the focal block: its mark wears the
	 * film's ring (the held-gate ring on the Progress frame). The list below names the apps (LookListCard).
	 * Why nothing fits: the Progress canvas draws ONE app's places; this draws the fleet per stage. Borrows its place card (radius 10,
	 * surface on the dotted ground), the 40px connector and the env badge row. Model: stage-model.ts (unit-tested).
	 */
	import { GridOutline, ChevronDoubleRightOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import { href as hrefOf } from '$lib/paths';
	import { envTheme } from '../rollout-view';
	import { environmentsPipeline } from './pipeline';
	import { stageSummaries, segmentsOf } from './stage-model';
	import LookListCard from './LookListCard.svelte';
	import type { PageProps } from '../pages';
	import './held-amber.css';

	let { state: hs }: PageProps = $props();
	const P = $derived(environmentsPipeline(hs));
	const stages = $derived(stageSummaries(P));
	const GLYPHS = 4;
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
							{@const extra = s.look.length - GLYPHS}
							<li class="cell" data-stage={s.tier}>
								<a class="block" class:focal={s.focal} href={hrefOf(s.href)} title={s.allCounts.map((c) => c.text).join(' · ')} data-focal={s.focal ? '' : undefined}>
									<span class="top">
										<Chip role="env" theme={envTheme(s.tier)} label={s.tier} wide />
										<span class="t-meta text-fg-subtle tabular-nums" data-stage-total>{appsWord(s.total)}</span>
									</span>
									<span class="state">
										{#if s.mark}<span class="mk"><StatusMark state={s.mark} label={s.counts[0]?.text} /></span>{/if}
										<span class="t-ui tabular-nums" data-stage-counts>
											{#each s.counts as c, j (c.text)}{#if j}<span class="text-fg-subtle">{' · '}</span>{/if}<span class={j ? 'text-fg-muted' : s.mark === 'passed' ? 'text-fg-muted' : 'text-fg'}>{c.text}</span>{/each}
										</span>
									</span>
									{#if s.waves.length}
										<span class="waves" data-waves={s.waves.length}>
											{#each s.waves as w (w.wave)}
												<span class="wave" title="Wave {w.wave}: {w.word}" data-wave={w.wave}>
													<span class="band">{#each segmentsOf(w.parts) as g (g.kind)}<i class="seg seg-{g.kind}" style="flex-grow:{g.n}"></i>{/each}</span>
													<span class="wl t-ui-sm text-fg-subtle tabular-nums"><span class="wd wd-{w.mark ?? 'none'}" aria-hidden="true"></span><span class="wlong">Wave {w.wave}</span><span class="wshort">W{w.wave}</span></span>
												</span>
											{/each}
										</span>
									{:else}
										<span class="band" aria-hidden="true">{#each segmentsOf(s.parts) as g (g.kind)}<i class="seg seg-{g.kind}" style="flex-grow:{g.n}"></i>{/each}</span>
									{/if}
									<span class="who" data-stage-apps>
										{#each s.look.slice(0, GLYPHS) as l (l.app)}<span title="{l.app} · {l.word}"><AppGlyph name={l.app} size={20} /></span>{/each}
										{#if extra > 0}<span class="t-ui-sm text-fg-subtle tabular-nums">+{extra}</span>{/if}
									</span>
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

	/* the canvas: the Progress page's dotted ground; four EQUAL tracks (the four peers), 40 between them for the connector */
	.cw { container: stagecanvas / inline-size; background-image: radial-gradient(circle, var(--k-line) 1px, transparent 1.2px); background-size: 24px 24px; background-position: 12px 12px; }
	.canvas { list-style: none; margin: 0; padding: 32px 24px; display: grid; grid-template-columns: repeat(var(--cols, 4), minmax(0, 1fr)); column-gap: 40px; row-gap: 16px; }
	.canvas { --cols: 4; }
	.cell { position: relative; min-width: 0; }
	/* the connector: from the previous block's edge into this one, at the badge row's centre (the film joins places at their middle) */
	.cell + .cell::before { content: ''; position: absolute; left: -40px; width: 40px; top: 30px; height: 1px; background: var(--k-line-strong, var(--k-line)); }
	.block { display: flex; flex-direction: column; gap: 12px; height: 100%; padding: 16px; border: 1px solid var(--k-line); border-radius: 10px; background: var(--k-surface); color: var(--k-fg); }
	.block:hover { background: var(--k-hover); }
	.block:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.top { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 28px; }
	.state { display: flex; align-items: center; gap: 8px; min-width: 0; }
	.state > :last-child { min-width: 0; }
	.mk { display: inline-flex; flex: none; border-radius: 999px; }
	/* the focal block: its mark wears the film's ring (Progress frame, the held gate), in the failing hue: a mark, not a fill or border */
	.focal .mk { box-shadow: 0 0 0 4px var(--k-surface), 0 0 0 5px var(--k-danger-line), 0 0 0 9px color-mix(in oklch, var(--k-danger-tint) 70%, transparent); }
	.focal { border-color: var(--k-line-strong, var(--k-line)); }

	/* the band: how the stage's apps split (settled · moving · held · failing). 6 tall, radius 3, a 2px gap between parts */
	.band { display: flex; gap: 2px; height: 6px; width: 100%; border-radius: 3px; overflow: hidden; }
	.seg { display: block; min-width: 3px; height: 100%; }
	.seg-healthy { background: var(--k-success-solid); opacity: 0.55; }
	.seg-moving { background: var(--k-active-solid); }
	.seg-held { background: var(--k-held-solid); }
	.seg-failing { background: var(--k-danger-solid); }
	/* Prod's waves: segments of ONE band inside Prod's block, each sized by its apps, a small mark + number under it */
	.waves { display: flex; gap: 6px; width: 100%; }
	.wave { display: flex; flex-direction: column; gap: 6px; flex: 1 1 0; min-width: 0; }
	.wl { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
	.wd { width: 6px; height: 6px; border-radius: 999px; flex: none; background: var(--k-fg-disabled); }
	.wd-passed, .wd-newest { background: var(--k-success-solid); }
	.wd-failed, .wd-stuck { background: var(--k-danger-solid); }
	.wd-held, .wd-approval { background: var(--k-held-solid); }
	.wd-deploying { background: var(--k-active-solid); }
	.wd-checking { background: var(--k-progress-solid); }
	.wshort { display: none; }
	.who { display: flex; align-items: center; gap: 4px; min-height: 20px; margin-top: auto; }

	/* below ~720 of canvas: a 2 x 2 grid, no connectors (the order reads left-to-right, top-to-bottom) */
	@container stagecanvas (max-width: 719px) {
		.canvas { --cols: 2; column-gap: 12px; row-gap: 12px; padding: 16px; }
		.cell + .cell::before { display: none; }
		.block { padding: 12px; gap: 10px; }
		.wlong { display: none; }
		.wshort { display: inline; }
	}
</style>
