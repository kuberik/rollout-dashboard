<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENVIRONMENTS, TAKE E2: THE STAGE LINE WITH GAUGES (?opt=e2, exp/envs-r8; Luka 2026-12-03: "environments just look bland. and waves
	 * shouldn't take up as much space as the entire environment").
	 * The operator's question: "where along the pipeline does anything need a look?". ONE drawing: the film's stage line (env badges on
	 * one hairline) turned into FOUR stations, the four peers, each a 64px RING GAUGE on the line: the ring is the stage's apps split by
	 * state (settled, moving, held, failing: colour only on the ring and the mark), the stage's worst mark sits in its centre, and under
	 * it the counts in neutral words. Prod's waves are SATELLITES: three 24px rings in a row under Prod's own gauge, inside Prod's station,
	 * each numbered; at a third of the size and none of the words they read as parts of Prod, never as stations. The first station with a
	 * live failure is the focal one: its gauge wears the film's halo ring. The list below names the apps (LookListCard).
	 * Why nothing fits: the film's stage line carries env badges only, and StatusMark is one state; a gauge is one stage's MIX at a glance.
	 * Reference: Linear's project progress ring (a ring + a figure beside it), Vercel's usage rings; the line is the film's (frame fw-5.5).
	 */
	import { GridOutline, ChevronDoubleRightOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { href as hrefOf } from '$lib/paths';
	import { envTheme } from '../rollout-view';
	import { environmentsPipeline } from './pipeline';
	import { stageSummaries, arcsOf, SEG_COLOR, type Parts } from './stage-model';
	import StageTallies from './StageTallies.svelte';
	import LookListCard from './LookListCard.svelte';
	import type { PageProps } from '../pages';
	import './held-amber.css';

	let { state: hs }: PageProps = $props();
	const P = $derived(environmentsPipeline(hs));
	const stages = $derived(stageSummaries(P));
	/* gauge geometry: big = a stage (64, stroke 6), small = a wave (24, stroke 4) */
	const G = { big: { s: 64, r: 28, w: 6 }, small: { s: 16, r: 6.5, w: 3 } } as const;
	const C = (r: number) => 2 * Math.PI * r;
</script>

{#snippet gauge(parts: Parts, size: 'big' | 'small')}
	{@const g = G[size]}
	<svg class="gauge gauge-{size}" viewBox="0 0 {g.s} {g.s}" aria-hidden="true">
		<circle cx={g.s / 2} cy={g.s / 2} r={g.r} fill="none" stroke-width={g.w} class="trk" />
		<g transform="rotate(-90 {g.s / 2} {g.s / 2})">
			{#each arcsOf(parts, C(g.r), size === 'big' ? 3 : 2) as a (a.kind)}
				<circle cx={g.s / 2} cy={g.s / 2} r={g.r} fill="none" stroke-width={g.w} stroke={SEG_COLOR[a.kind]} stroke-dasharray="{a.len} {C(g.r)}" stroke-dashoffset={a.offset} />
			{/each}
		</g>
	</svg>
{/snippet}

<div class="w-full px-4 py-6 sm:px-6" data-environments-page data-held-amber data-opt="EnvsStageRings">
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
				<div class="lw">
					<!-- data-layout="canvas": four stations on one line (a drawing), not one list split into columns -->
					<ol class="line" data-layout="canvas" data-stage-line>
						{#each stages as s (s.tier)}
							<li class="st" data-stage={s.tier}>
								<a class="sta" class:focal={s.focal} href={hrefOf(s.href)} title={s.tallies.map((t) => t.text).join(' · ')} data-focal={s.focal ? '' : undefined}>
									<span class="badge"><Chip role="env" theme={envTheme(s.tier)} label={s.tier} wide /></span>
									<span class="hub">
										<span class="gw">
											{@render gauge(s.parts, 'big')}
											{#if s.mark}<span class="ctr"><StatusMark state={s.mark} label={s.tallies[0]?.text} /></span>{/if}
										</span>
										{#if s.waves.length}
											<!-- Prod's waves: satellites BESIDE its gauge, a quarter of its size, inside Prod's station and its link (AD r2: no taller than the gauge) -->
											<span class="sats" data-waves={s.waves.length}>
												{#each s.waves as w (w.wave)}
													<span class="sat" title="Wave {w.wave}: {w.counts}" data-wave={w.wave}>
														{@render gauge(w.parts, 'small')}
														<span class="t-ui-sm text-fg-subtle tabular-nums"><span class="sr-only">Wave </span><span aria-hidden="true">W</span>{w.wave}</span>
													</span>
												{/each}
											</span>
										{/if}
									</span>
									<span class="words">
										<StageTallies tallies={s.tallies} firstMark={false} />
									</span>
								</a>
							</li>
						{/each}
					</ol>
				</div>
			</Card>
			<LookListCard {P} {hs} compact />
		</div>
	{/if}
</div>

<style>
	.stack { display: flex; flex-direction: column; gap: 16px; }
	.empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 48px 16px; text-align: center; }

	/* the line on the Progress page's dotted ground; four EQUAL tracks; the connector runs through the gauges' centres */
	.lw { container: stageline / inline-size; background-image: radial-gradient(circle, var(--k-line) 1px, transparent 1.2px); background-size: 24px 24px; background-position: 12px 12px; --gs: 64px; --ss: 16px; }
	.line { list-style: none; margin: 0; padding: 24px 16px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); position: relative; }
	/* y of the gauges' centre: padding 24 + station padding 12 + badge 20 + gap 12 + half the gauge */
	.line::before { content: ''; position: absolute; left: 12.5%; right: 12.5%; top: calc(24px + 12px + 20px + 12px + var(--gs) / 2); height: 1px; background: var(--k-line-strong); }
	.st { position: relative; min-width: 0; display: flex; justify-content: center; }
	.sta { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 12px 16px 16px; border-radius: 10px; color: var(--k-fg); min-width: 0; text-align: center; }
	.sta:hover { background: var(--k-hover); }
	.sta:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.badge { display: inline-flex; height: 20px; align-items: center; }
	/* the gauge and (Prod only) its satellites on one row, the gauge on the line */
	.hub { position: relative; display: flex; align-items: center; gap: 16px; height: var(--gs); }
	.gw { position: relative; width: var(--gs); height: var(--gs); border-radius: 999px; background: var(--k-surface); flex: none; }
	.ctr { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
	/* the focal station: the film's halo round its gauge (a mark, not a fill) */
	.focal .gw { box-shadow: 0 0 0 6px var(--k-surface), 0 0 0 7px var(--k-danger-line), 0 0 0 12px color-mix(in oklch, var(--k-danger-tint) 70%, transparent); }
	:global(.gauge) { display: block; }
	.gw :global(.gauge-big) { width: var(--gs); height: var(--gs); }
	.trk { stroke: var(--k-line); }
	/* the satellites sit to the gauge's right IN Prod's station (inside its link and hover), a column no taller than the gauge */
	.sats { display: flex; flex-direction: column; justify-content: center; gap: 4px; height: var(--gs); padding: 0 8px; border-radius: 8px; background: var(--k-surface); }
	.sat { display: flex; align-items: center; gap: 6px; white-space: nowrap; }
	.sat :global(.gauge-small) { width: var(--ss); height: var(--ss); }
	.words { display: flex; flex-direction: column; align-items: center; gap: 4px; min-height: 20px; }
	/* wide canvases: a bigger gauge, so 2560 and 3840 draw a pipeline, not four dots */
	@container stageline (min-width: 1700px) { .line { --gs: 96px; --ss: 24px; } }
	/* very wide (2560+ screens): the gauge and the stage words step up once more, so the line holds the width */
	@container stageline (min-width: 2100px) { .line { --gs: 120px; --ss: 28px; } .words :global(.t-ui) { font-size: 16px; } }

	/* phone: a 2 x 2 of stations, no line; Prod's satellites go under its gauge, still inside its station */
	@container stageline (max-width: 599px) {
		.line { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 8px; padding: 12px 8px; }
		.line::before { display: none; }
		.sta { padding: 12px 8px; }
		.hub { flex-direction: column; height: auto; gap: 8px; }
		.sats { flex-direction: row; gap: 8px; padding: 0; height: auto; background: none; }
		.sat { flex-direction: column; gap: 4px; }
	}
</style>
