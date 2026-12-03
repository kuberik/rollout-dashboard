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
	import { stageSummaries, arcsOf, type Parts } from './stage-model';
	import LookListCard from './LookListCard.svelte';
	import type { PageProps } from '../pages';
	import './held-amber.css';

	let { state: hs }: PageProps = $props();
	const P = $derived(environmentsPipeline(hs));
	const stages = $derived(stageSummaries(P));
	const appsWord = (n: number) => `${n} ${n === 1 ? 'app' : 'apps'}`;
	/* gauge geometry: big = a stage (64, stroke 6), small = a wave (24, stroke 4) */
	const G = { big: { s: 64, r: 28, w: 6 }, small: { s: 24, r: 10, w: 4 } } as const;
	const C = (r: number) => 2 * Math.PI * r;
</script>

{#snippet gauge(parts: Parts, size: 'big' | 'small')}
	{@const g = G[size]}
	<svg class="gauge" width={g.s} height={g.s} viewBox="0 0 {g.s} {g.s}" aria-hidden="true">
		<circle cx={g.s / 2} cy={g.s / 2} r={g.r} fill="none" stroke-width={g.w} class="trk" />
		<g transform="rotate(-90 {g.s / 2} {g.s / 2})">
			{#each arcsOf(parts, C(g.r), size === 'big' ? 3 : 2) as a (a.kind)}
				<circle cx={g.s / 2} cy={g.s / 2} r={g.r} fill="none" stroke-width={g.w} class="arc arc-{a.kind}" stroke-dasharray="{a.len} {C(g.r)}" stroke-dashoffset={a.offset} />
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
								<a class="sta" class:focal={s.focal} href={hrefOf(s.href)} title={s.allCounts.map((c) => c.text).join(' · ')} data-focal={s.focal ? '' : undefined}>
									<span class="badge"><Chip role="env" theme={envTheme(s.tier)} label={s.tier} wide /></span>
									<span class="gw">
										{@render gauge(s.parts, 'big')}
										{#if s.mark}<span class="ctr"><StatusMark state={s.mark} label={s.counts[0]?.text} /></span>{/if}
									</span>
									<span class="words">
										<span class="t-ui tabular-nums" data-stage-counts>
											{#each s.counts as c, j (c.text)}{#if j}<span class="text-fg-subtle">{' · '}</span>{/if}<span class={j || s.mark === 'passed' ? 'text-fg-muted' : 'text-fg'}>{c.text}</span>{/each}
										</span>
										<span class="t-meta text-fg-subtle tabular-nums" data-stage-total>{appsWord(s.total)}</span>
									</span>
									{#if s.waves.length}
										<span class="sats" data-waves={s.waves.length}>
											{#each s.waves as w (w.wave)}
												<span class="sat" title="Wave {w.wave}: {w.word}" data-wave={w.wave}>
													{@render gauge(w.parts, 'small')}
													<span class="t-ui-sm text-fg-subtle tabular-nums">{w.wave}</span>
												</span>
											{/each}
										</span>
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

	.lw { container: stageline / inline-size; }
	/* four EQUAL tracks; the hairline runs through the gauges' centres (badge 20 + gap 12 + half the 64 gauge = y 64 inside the station) */
	.line { list-style: none; margin: 0; padding: 24px 16px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); position: relative; }
	.line::before { content: ''; position: absolute; left: 12.5%; right: 12.5%; top: calc(24px + 12px + 20px + 12px + 32px); height: 1px; background: var(--k-line); }
	.st { position: relative; min-width: 0; display: flex; justify-content: center; }
	.sta { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 12px 16px 16px; border-radius: 10px; color: var(--k-fg); min-width: 0; text-align: center; }
	.sta:hover { background: var(--k-hover); }
	.sta:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 2px; }
	.badge { display: inline-flex; height: 20px; align-items: center; }
	.gw { position: relative; width: 64px; height: 64px; border-radius: 999px; background: var(--k-surface); }
	.ctr { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
	/* the focal station: the film's halo round its gauge (a mark, not a fill) */
	.focal .gw { box-shadow: 0 0 0 6px var(--k-surface), 0 0 0 7px var(--k-danger-line), 0 0 0 12px color-mix(in oklch, var(--k-danger-tint) 70%, transparent); }
	.gauge { display: block; }
	.trk { stroke: var(--k-line); }
	.arc { stroke-linecap: butt; }
	.arc-healthy { stroke: var(--k-success-solid); opacity: 0.55; }
	.arc-moving { stroke: var(--k-active-solid); }
	.arc-held { stroke: var(--k-held-solid); }
	.arc-failing { stroke: var(--k-danger-solid); }
	.words { display: flex; flex-direction: column; align-items: center; gap: 2px; }
	/* Prod's waves: satellites at a third of the gauge's size, numbered, inside Prod's station */
	.sats { display: flex; align-items: flex-start; gap: 12px; padding-top: 8px; border-top: 1px solid var(--k-line-subtle); }
	.sat { display: flex; flex-direction: column; align-items: center; gap: 4px; }

	/* phone: a 2 x 2 of stations, no line */
	@container stageline (max-width: 599px) {
		.line { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 8px; padding: 12px 8px; }
		.line::before { display: none; }
		.sta { padding: 12px 8px; }
	}
</style>
