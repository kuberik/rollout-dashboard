<svelte:options runes={true} />

<script lang="ts">
	/**
	 * TIME TO PROD: one card, one drawing, for "how long from merge to first prod, and where the time went".
	 * ROLE: a RAIL card on the change page (under Pull request: the grammar's "rail of small complete answers"; a look-back figure never outranks
	 * the live banner and History, R1-DES-7), and the app page's card under Builds (last change, or the median of N from three changes).
	 * WHY NEW: PipeMark draws order, not duration; the /changes attention bar draws a count; the 47px Card, the dot rows and the chip family
	 * have no bar-on-a-time-axis. REFERENCES: Card (47px header + rollup), RolloutGrid/PipeMark row height (32px), the film's 8px bar
	 * (radius 3), the env Chip (colour is the env name's, never the word's), the held hatch (`--k-held-*`, a small mark, never text).
	 * ONE x for every row: a bar starts where its stage started. Review is left of the merge line and not to scale (days against hours).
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

	const pct = (m: number) => `${(Math.min(Math.max(m, 0), vm.spanMs) / vm.spanMs) * 100}%`;
	const wpct = (m: number) => `${(Math.min(Math.max(m, 0), vm.spanMs) / vm.spanMs) * 100}%`;
	const waitWord = (r: TtpRow) => (r.waitKind === 'approval' ? 'approval' : 'held');
	const aria = (r: TtpRow) => (r.kind === 'prod' ? `first prod${r.regions ? `, ${r.regions.done} of ${r.regions.of} regions` : ''}` : `${r.label} ${fmtSpan(r.durMs)}${r.waitMs && r.kind === 'env' ? `, ${fmtSpan(r.waitMs)} of it ${r.waitKind === 'approval' ? 'waiting for approval' : 'held'}` : ''}`);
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
			{#each vm.rows as r (r.key)}
				<li class="wf2-r" data-k={r.key} aria-label={aria(r)}>
					<span class="wf2-l">
						{#if r.kind === 'review' || r.kind === 'release'}<Chip role="count" label={r.label} />
						{:else}<Chip role="env" theme={envTheme(r.tier ?? 'dev')} label={r.label} />{/if}
					</span>
					<span class="wf2-t">
						<span class="wf2-merge" aria-hidden="true"></span>
						{#if r.kind === 'review'}
							<span class="wf2-rev" aria-hidden="true"><span class="wf2-revbar"></span><span class="ttp-break"></span></span>
						{:else if r.kind === 'prod'}
							{#if r.durMs > 0}<span class="wf2-bar wf2-tail" style="left:{pct(r.startMs)};width:{wpct(r.durMs)}" aria-hidden="true"></span>{/if}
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
						{#if r.kind === 'prod'}
							{#if r.regions}<span class="wf2-regions" role="img" aria-label="{r.regions.done} of {r.regions.of} prod regions">{#each Array.from({ length: Math.min(r.regions.of, 8) }, (_, i) => i) as i (i)}<span class:on={i < r.regions.done}></span>{/each}</span><span class="wf2-of">{r.regions.done}/{r.regions.of}</span>
							{:else}<span class="wf2-of">Reached</span>{/if}
						{:else}{fmtSpan(r.durMs)}{/if}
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
	.ttp-break { flex: 0 0 8px; height: 12px; position: relative; }
	.ttp-break::before, .ttp-break::after { content: ''; position: absolute; top: 0; width: 1.5px; height: 12px; background: var(--k-fg-subtle); transform: skewX(-20deg); }
	.ttp-break::before { left: 1px; }
	.ttp-break::after { left: 5px; }
	.ttp-seg-move { background: var(--k-fg-subtle); height: 8px; flex-basis: 0; min-width: 2px; }
	.ttp-seg-wait, .ttp-wait, .sw-wait { background: repeating-linear-gradient(135deg, var(--k-held-solid) 0 2px, var(--k-held-tint) 2px 4.5px); }
	.ttp-seg-wait { height: 8px; flex-basis: 0; min-width: 2px; }
	.ttp-sw { flex: 0 0 auto; width: 10px; height: 6px; border-radius: 2px; }

	.wf2 { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
	.wf2-r { display: grid; grid-template-columns: 112px 1fr 76px; align-items: center; column-gap: 12px; height: 32px; }
	.wf2-l { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; min-width: 0; }
	.wf2-t { position: relative; height: 32px; margin-left: 40px; }
	.wf2-merge { position: absolute; left: -5px; top: 0; bottom: 0; width: 1px; background: var(--k-line); }
	.wf2-r:first-child .wf2-merge { top: 8px; }
	.wf2-r:last-child .wf2-merge { bottom: 8px; }
	.wf2-bar { position: absolute; top: 12px; height: 8px; border-radius: 3px; background: var(--k-fg-subtle); min-width: 4px; display: flex; overflow: hidden; }
	.wf2-bar.split { background: none; gap: 0; }
	.wf2-tail { background: none; border: 1px dashed var(--k-line-strong); box-sizing: border-box; }
	/* first prod: a line through the row with a pin on it, the one moment of the card (R1-DES-8: a mark, not a hairline) */
	.wf2-tick { position: absolute; top: 6px; width: 2px; height: 20px; margin-left: -1px; border-radius: 1px; background: var(--k-fg); }
	.wf2-pin { position: absolute; top: 12px; width: 8px; height: 8px; margin-left: -4px; border-radius: 50%; background: var(--k-fg); box-shadow: 0 0 0 2px var(--k-surface); }
	.wf2-rev { position: absolute; left: -40px; top: 12px; width: 32px; height: 8px; display: flex; align-items: center; gap: 2px; }
	.wf2-revbar { flex: 1; height: 8px; border-radius: 3px; background: var(--k-line-strong); }
	.wf2-rev .ttp-break { flex: 0 0 8px; margin-top: -2px; }
	.wf2-note.to-l { flex-direction: row-reverse; }
	.wf2-note { position: absolute; top: 8px; height: 16px; display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; }
	.wf2-d { justify-self: end; display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 500; color: var(--k-fg); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.wf2-regions { display: inline-flex; gap: 2px; }
	.wf2-regions span { width: 6px; height: 6px; border-radius: 2px; background: var(--k-line-strong); }
	.wf2-regions span.on { background: var(--k-success-solid); }
	.wf2-of { color: var(--k-fg-muted); }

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
	@container (max-width: 520px) {
		.wf2-r { grid-template-columns: 84px 1fr 64px; column-gap: 8px; }
		.wf2-t { margin-left: 28px; }
		.wf2-rev { left: -28px; width: 22px; }
		.wf2-rev .ttp-break { flex-basis: 6px; }
	}
</style>
