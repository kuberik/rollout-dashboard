<svelte:options runes={true} />

<script lang="ts">
	/**
	 * TIME TO PROD: one card, one drawing, for "how long from merge to first prod, and where the time went".
	 * ROLE: a RAIL card on both pages, after the live-state cards (R3-DES-8): on the change page under Pull request ( the grammar's "rail of small complete answers"; a look-back figure never outranks
	 * the live banner and History, R1-DES-7), and the app page's card under Builds (last change, or the median of N from three changes).
	 * WHY NEW: PipeMark draws order, not duration; the /changes attention bar draws a count; the 47px Card, the dot rows and the chip family
	 * have no bar-on-a-time-axis. REFERENCES: Card (47px header + rollup), RolloutGrid/PipeMark row height (32px), the film's 8px bar
	 * (radius 3), the env Chip (colour is the env name's, never the word's; Release is the same chip with no theme, the neutral line-strong shell, R4-DES-4), the held hatch (`--k-held-*`, a small mark, never text).
	 * ONE x for every row: a bar starts where the stage before it ended (the hand-off is the next stage's, R3-DES-5), so the bars tile merge ->
	 * first prod with no gap and the values add up to the rollup. No merge rail: the Release bar starts at x=0 (R3-DES-7). First prod is a tick
	 * with no track after it on both pages (R3-DES-6). Merge -> prod only, the same row set on the change and app pages (R2-DES-9):
 * review is the Pull request card's "merged 20h later", so the value column adds up to the rollup.
 * ONE label column for the component (R2-DES-8): the widest chip plus 12px (a subgrid), the plot takes the rest; on a card under 400px
 * (phone, change rail) a row is two lines, chip and value over a full-width track (R2-DES-7), so the bars keep their proportions.
	 * Every wait (a person or a rule) is the hatched tail of the stage it kept the build in: every row is a place, one label shape (a chip).
	 * Constant size: one row per stage, never per deploy. Every figure names what it counts in the rollup, one phrase everywhere
	 * (TTP_PHRASE "Merge → prod": the tick is the first prod region), only the qualifier after it changing ("last change", "median of N").
	 */
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { ClockOutline } from 'flowbite-svelte-icons';
	import { envTheme } from './rollout-view';
	import { fmtSpan, type TtpRow, type TtpVM } from '$lib/view-models/time-to-prod';

	let {
		vm,
		rollupKey,
		qualifier = null,
		rollupValue,
		trend = null,
		trendLabel = 'Per change',
		title = 'Time to prod',
		class: className = ''
	}: {
		vm: TtpVM;
		/** what the rollup counts: "merge → first prod", "median · 7 changes", "since merge" */
		rollupKey: string;
		/** whose figure it is, after the phrase: "last change", "median of 7". On a card narrower than 400px only the qualifier stays (the title
		 *  already says "Time to prod"), so the 47px header never wraps (R1-DES-10's rule, applied to this card). */
		qualifier?: string | null;
		rollupValue: string;
		/** per-change totals oldest first, with the median: a sparkline, not a list */
		trend?: { values: number[]; latest: number; median: number } | null;
		trendLabel?: string;
		title?: string;
		class?: string;
	} = $props();

	/* review (opened -> merged) is not a stage of merge -> prod: never a row here (R2-DES-9) */
	const rows = $derived(vm.rows.filter((r) => r.kind !== 'review'));
	const pct = (m: number) => `${(Math.min(Math.max(m, 0), vm.spanMs) / vm.spanMs) * 100}%`;
	const wpct = (m: number) => `${(Math.min(Math.max(m, 0), vm.spanMs) / vm.spanMs) * 100}%`;
	const waitWord = (r: TtpRow) => (r.waitKind === 'approval' ? 'approval' : 'held');
	const aria = (r: TtpRow) => (r.kind === 'prod' ? 'first prod reached' : `${r.label} ${fmtSpan(r.durMs)}${r.waitMs && r.kind === 'env' ? `, ${fmtSpan(r.waitMs)} of it ${r.waitKind === 'approval' ? 'waiting for approval' : 'held'}` : ''}`);
	/* the wait's note sits right of the bar; a bar that ends past 62% of the track carries it on its left, before the hatch */
	const noteLeft = (r: TtpRow) => (r.startMs + r.durMs) / vm.spanMs > 0.62;

	// the sparkline: viewBox 100x28, the median as a dashed line, the latest as the filled point
	const W = 100;
	const H = 28;
	const sp = $derived.by(() => {
		if (!trend) return null;
		const top = Math.max(trend.median, ...trend.values) * 1.1 || 1;
		const pts = trend.values.map((v, i) => [trend.values.length > 1 ? (i * W) / (trend.values.length - 1) : W / 2, H - (v / top) * H] as const);
		return { pts, d: pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(''), my: H - (trend.median / top) * H };
	});
</script>

<Card icon={ClockOutline} {title} padded={false} class="ttp-card {className}">
	{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle shrink-0 whitespace-nowrap" data-ttp-rollup><span class="ttp-rk">{#if qualifier}<span class="ttp-ph">{rollupKey}{" · "}</span><span class="ttp-q">{qualifier}</span>{:else}{rollupKey}{/if}</span> <b class="ttp-rv">{rollupValue}</b></span>{/snippet}
	<div class="ttp-body" data-ttp>
		<ol class="wf2" role="list">
			{#each rows as r (r.key)}
				<li class="wf2-r" data-k={r.key} data-kind={r.kind} aria-label={aria(r)}>
					<span class="wf2-l">
						{#if r.kind === 'release'}<Chip role="env" label={r.label} />
						{:else}<Chip role="env" theme={envTheme(r.tier ?? 'dev')} label={r.label} />{/if}
					</span>
					<span class="wf2-t">
						{#if r.kind === 'prod'}
							<span class="wf2-tick" style="left:{pct(r.startMs)}" aria-hidden="true"></span>
							<span class="wf2-pin" style="left:{pct(r.startMs)}" aria-hidden="true"></span>
						{:else}
							<span class="wf2-bar {r.waitMs > 0 ? 'split' : ''}" style="left:{pct(r.startMs)};width:{wpct(r.durMs)}" aria-hidden="true">
								{#if r.waitMs > 0}<span class="ttp-seg-move" style="flex-grow:{Math.max(r.durMs - r.waitMs, 1)}"></span><span class="ttp-seg-wait" style="flex-grow:{r.waitMs}"></span>{/if}
							</span>
						{/if}
						{#if r.kind === 'env' && r.waitMs > 0 && r.waitMs < r.durMs}
							{#if noteLeft(r)}<span class="wf2-note to-l" style="right:calc(100% - {pct(r.startMs)} + 8px)"><span class="ttp-sw sw-wait" aria-hidden="true"></span>{fmtSpan(r.waitMs)} {waitWord(r)}</span>
							{:else}<span class="wf2-note" style="left:calc({pct(r.startMs + r.durMs)} + 8px)"><span class="ttp-sw sw-wait" aria-hidden="true"></span>{fmtSpan(r.waitMs)} {waitWord(r)}</span>{/if}
						{/if}
					</span>
					<span class="wf2-d">
						{#if r.kind === 'prod'}<span class="wf2-dpin" aria-hidden="true"></span><span class="wf2-of">Reached</span>{:else}{fmtSpan(r.durMs)}{/if}
					</span>
				</li>
			{/each}
		</ol>
		{#if trend && sp}
			<div class="ttp-trend" data-ttp-trend>
				<span class="ttp-tl t-meta text-fg-subtle">{trendLabel}</span>
				<span class="ttp-spark" role="img" aria-label="merge to first prod per change, oldest first, latest {fmtSpan(trend.latest)}">
					<svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" aria-hidden="true">
						<line class="ttp-med" x1="0" x2={W} y1={sp.my} y2={sp.my} vector-effect="non-scaling-stroke" />
						<path class="ttp-line" d={sp.d} vector-effect="non-scaling-stroke" />
					</svg>
					{#each sp.pts as p, i (i)}<span class="ttp-pt" class:last={i === sp.pts.length - 1} style="left:{p[0]}%;top:{(p[1] / H) * 100}%"></span>{/each}
				</span>
				<span class="ttp-tv"><span class="t-meta text-fg-subtle">latest</span> <b class="ttp-d">{fmtSpan(trend.latest)}</b></span>
			</div>
		{/if}
	</div>
</Card>

<style>
	.ttp-body { padding: 16px; }
	.ttp-rk { color: var(--k-fg-subtle); font-weight: 400; }
	.ttp-rv { color: var(--k-fg); font-weight: 600; font-variant-numeric: tabular-nums; }
	@container (max-width: 399px) {
		.ttp-ph { display: none; }
		.ttp-q { display: inline-block; }
		.ttp-q::first-letter { text-transform: uppercase; }
	}
	.ttp-seg-move { background: var(--k-fg-subtle); height: 8px; flex-basis: 0; min-width: 2px; }
	.ttp-seg-wait, .ttp-wait, .sw-wait { background: repeating-linear-gradient(135deg, var(--k-held-solid) 0 2px, var(--k-held-tint) 2px 4.5px); }
	.ttp-seg-wait { height: 8px; flex-basis: 0; min-width: 2px; }
	.ttp-sw { flex: 0 0 auto; width: 10px; height: 6px; border-radius: 3px; }

	/* one label column for every row (subgrid): the widest chip, then 12px, then the plot, then the value */
	.wf2 { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: max-content minmax(0, 1fr) max-content; column-gap: 12px; }
	.wf2-r { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center; height: 32px; }
	.wf2-l { display: inline-flex; align-items: center; min-width: 0; }
	.wf2-t { position: relative; height: 32px; }
	.wf2-bar { position: absolute; top: 12px; height: 8px; border-radius: 3px; background: var(--k-fg-subtle); min-width: 4px; display: flex; overflow: hidden; }
	.wf2-bar.split { background: none; gap: 0; }
	/* first prod: a line through the row with a pin on it, the one moment of the card (R1-DES-8: a mark, not a hairline); the pin is the
	   env strip's round dot, so prod has one mark shape on the page (R2-DES-1) */
	.wf2-tick { position: absolute; top: 6px; width: 2px; height: 20px; margin-left: -1px; background: var(--k-fg); }
	.wf2-pin { position: absolute; top: 12px; width: 8px; height: 8px; margin-left: -4px; border-radius: 50%; background: var(--k-fg); box-shadow: 0 0 0 2px var(--k-surface); }
	.wf2-note.to-l { flex-direction: row-reverse; }
	.wf2-note { position: absolute; top: 8px; height: 16px; display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; }
	.wf2-d { justify-self: end; display: inline-flex; align-items: center; font-size: 12px; font-weight: 500; color: var(--k-fg); font-variant-numeric: tabular-nums; white-space: nowrap; }
	/* "Reached" is a state, not a figure of the sum: the subtle role */
	.wf2-of { color: var(--k-fg-subtle); font-weight: 400; }
	.wf2-dpin { display: none; width: 8px; height: 8px; margin-right: 6px; border-radius: 50%; background: var(--k-fg); }

	.ttp-trend { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 12px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--k-line); }
	.ttp-spark { position: relative; height: 28px; min-width: 0; }
	.ttp-spark svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
	.ttp-line { fill: none; stroke: var(--k-fg-subtle); stroke-width: 1.5; }
	.ttp-med { stroke: var(--k-line-strong); stroke-width: 1; stroke-dasharray: 3 3; }
	.ttp-pt { position: absolute; width: 5px; height: 5px; margin: -2.5px 0 0 -2.5px; border-radius: 50%; background: var(--k-surface); box-shadow: inset 0 0 0 1.5px var(--k-fg-subtle); }
	.ttp-pt.last { width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px; background: var(--k-fg); box-shadow: none; }
	.ttp-tv { white-space: nowrap; font-size: 12px; }
	.ttp-d { color: var(--k-fg); font-weight: 500; font-variant-numeric: tabular-nums; }

	/* the card's own width, not the viewport's: the change rail at 1440 is as narrow as a phone */
	.ttp-body { container-type: inline-size; }
	/* a wide card (the app page at 2560): the bars carry weight against the chips */
	@container (min-width: 900px) {
		.wf2-bar { top: 11px; height: 10px; }
		.ttp-seg-move, .ttp-seg-wait { height: 10px; }
	}
	/* under 400px (phone, the change rail): two lines a row, chip and value over a track as wide as the card (R2-DES-7) */
	@container (max-width: 399px) {
		.wf2 { display: flex; flex-direction: column; gap: 4px; }
		.wf2-r { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'l d' 't t'; height: auto; row-gap: 2px; }
		.wf2-l { grid-area: l; }
		.wf2-d { grid-area: d; }
		.wf2-t { grid-area: t; height: 20px; }
		.wf2-bar { top: 6px; }
		.wf2-tick { top: 0; }
		.wf2-pin { top: 6px; }
		.wf2-note { top: 2px; }
		/* the prod row is one line: no track holding a lone pin at the right edge (R4-DES-5); the pin sits before "Reached" */
		.wf2-r[data-kind='prod'] .wf2-t { display: none; }
		.wf2-r[data-kind='prod'] .wf2-dpin { display: inline-block; }
	}
</style>
