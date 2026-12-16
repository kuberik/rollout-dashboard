<svelte:options runes={true} />

<script lang="ts">
	/**
	 * TIME TO PROD: one card, one drawing, for "how long from ready to merge to healthy in the first prod region, and where the time went"
	 * (owner 2026-12-16: the metric is READY -> PROD, TTP_PHRASE; TTP_COUNTS says what it counts, on the rollup's tooltip and the list's name).
	 * ROLE: a RAIL card on both pages, after the live-state cards (R3-DES-8): on the change page under Pull request, on the app page under
	 * Builds (last change, or the median of N from three changes). Home draws only its one line (EnvPulse).
	 * WHY NEW: PipeMark draws order, not duration; the /changes attention bar draws a count; the 47px Card, the dot rows and the chip family
	 * have no bar-on-a-time-axis. REFERENCES: Card (47px header + rollup), RolloutGrid/PipeMark row height (32px), the film's 8px bar
	 * (radius 3), the env Chip (colour is the env name's, never the word's; Merge and Release are the same chip with no theme, R4-DES-4).
	 * ONE x for every row: a bar starts where the stage before it ended, so the bars tile ready -> healthy in prod with no gap and the values
	 * add up to the rollup. Prod is a bar like every stage (first prod deploy -> first healthy there), never a tick.
	 * WAITS are the hatched tail of the stage they kept the build in. A hold still active names its kind on the amber hatch (`--k-held-*`:
	 * "approval", "held"); a past wait's cause is not recorded, so it is the neutral hatch and the neutral word "waiting". Colour only on the
	 * small marks (hatch, swatch), never on text. ONE label column (R2-DES-8): the widest chip plus 12px (a subgrid), the plot takes the
	 * rest; under 400px a row is two lines, chip and value over a full-width track (R2-DES-7). Constant size: one row per stage, never per
	 * deploy. One phrase everywhere, only the qualifier after it changing ("last change", "median of N").
	 */
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { ClockOutline } from 'flowbite-svelte-icons';
	import { envTheme } from './rollout-view';
	import { fmtSpan, READY_ARIA, READY_WORD, TTP_COUNTS, type TtpRow, type TtpVM } from '$lib/view-models/time-to-prod';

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
		/** what the rollup counts: TTP_PHRASE, or "Since ready" while prod is not reached */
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

	const rows = $derived(vm.rows);
	const pct = (m: number) => `${(Math.min(Math.max(m, 0), vm.spanMs) / vm.spanMs) * 100}%`;
	const WAIT_WORD = { approval: 'approval', held: 'held', wait: 'waiting' } as const;
	const waitWord = (r: TtpRow) => WAIT_WORD[r.waitKind ?? 'wait'];
	const WAIT_ARIA = { approval: 'waiting for approval', held: 'held by a rule', wait: 'waiting to move on' } as const;
	const aria = (r: TtpRow) => {
		const parts = [r.label + ' ' + fmtSpan(r.durMs) + (r.open ? ' so far' : '')];
		if (r.waitMs) parts.push(fmtSpan(r.waitMs) + ' of it ' + WAIT_ARIA[r.waitKind ?? 'wait']);
		if (r.kind === 'merge' && vm.readySource) parts.push('ready ' + READY_ARIA[vm.readySource]);
		return parts.join(', ');
	};
	/* the row's note: a wait (swatch + duration + word) or, on Merge, where "ready" came from */
	const note = (r: TtpRow): { text: string; wait: boolean } | null =>
		r.waitMs > 0 && r.waitMs < r.durMs ? { text: `${fmtSpan(r.waitMs)} ${waitWord(r)}`, wait: true } : r.kind === 'merge' && vm.readySource ? { text: READY_WORD[vm.readySource], wait: false } : null;
	/* the row's note goes where the track has room for it: right of the bar, else left of it, else (a bar spanning most of the track) in
	   the value cell before the duration, never over the chips */
	const ROOM = 0.3;
	const noteSide = (r: TtpRow): 'r' | 'l' | 'd' => (1 - (r.startMs + r.durMs) / vm.spanMs >= ROOM ? 'r' : r.startMs / vm.spanMs >= ROOM ? 'l' : 'd');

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
	{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle shrink-0 whitespace-nowrap" data-ttp-rollup title={TTP_COUNTS}><span class="ttp-rk">{#if qualifier}<span class="ttp-ph">{rollupKey}{" · "}</span><span class="ttp-q">{qualifier}</span>{:else}{rollupKey}{/if}</span> <b class="ttp-rv">{rollupValue}</b></span>{/snippet}
	<div class="ttp-body" data-ttp>
		<ol class="wf2" role="list" aria-label="Time to prod stages: {TTP_COUNTS.toLowerCase()}">
			{#each rows as r (r.key)}
				{@const n = note(r)}
				<li class="wf2-r" data-k={r.key} data-kind={r.kind} data-open={r.open ? '' : undefined} aria-label={aria(r)}>
					<span class="wf2-l">
						{#if r.kind === 'merge' || r.kind === 'release'}<Chip role="env" label={r.label} />
						{:else}<Chip role="env" theme={envTheme(r.tier ?? 'dev')} label={r.label} />{/if}
					</span>
					<span class="wf2-t">
						<span class="wf2-bar {r.waitMs > 0 ? 'split' : ''}" style="left:{pct(r.startMs)};width:{pct(r.durMs)}" aria-hidden="true">
							{#if r.waitMs > 0}<span class="ttp-seg-move" style="flex-grow:{Math.max(r.durMs - r.waitMs, 0)}"></span><span class="ttp-seg-wait" class:neutral={r.waitKind === 'wait'} style="flex-grow:{r.waitMs}"></span>{/if}
						</span>
						{#if n && noteSide(r) !== 'd'}
							{#if noteSide(r) === 'l'}<span class="wf2-note to-l" style="right:calc(100% - {pct(r.startMs)} + 8px)">{#if n.wait}<span class="ttp-sw sw-wait" class:neutral={r.waitKind === 'wait'} aria-hidden="true"></span>{/if}{n.text}</span>
							{:else}<span class="wf2-note" style="left:calc({pct(r.startMs + r.durMs)} + 8px)">{#if n.wait}<span class="ttp-sw sw-wait" class:neutral={r.waitKind === 'wait'} aria-hidden="true"></span>{/if}{n.text}</span>{/if}
						{/if}
					</span>
					<span class="wf2-d">{#if n && noteSide(r) === 'd'}<span class="wf2-dn">{#if n.wait}<span class="ttp-sw sw-wait" class:neutral={r.waitKind === 'wait'} aria-hidden="true"></span>{/if}{n.text}</span>{/if}{fmtSpan(r.durMs)}</span>
				</li>
			{/each}
		</ol>
		{#if trend && sp}
			<div class="ttp-trend" data-ttp-trend>
				<span class="ttp-tl t-meta text-fg-subtle">{trendLabel}</span>
				<span class="ttp-spark" role="img" aria-label="ready to healthy in prod per change, oldest first, latest {fmtSpan(trend.latest)}">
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
	/* a hold still active (approval, a rule): the product's held hatch; a past wait of unrecorded cause: the same hatch in neutral ink */
	.ttp-seg-wait, .sw-wait { background: repeating-linear-gradient(135deg, var(--k-held-solid) 0 2px, var(--k-held-tint) 2px 4.5px); }
	.ttp-seg-wait.neutral, .sw-wait.neutral { background: repeating-linear-gradient(135deg, var(--k-fg-subtle) 0 2px, var(--k-line-subtle) 2px 4.5px); }
	.ttp-seg-wait { height: 8px; flex-basis: 0; min-width: 2px; }
	.ttp-sw { flex: 0 0 auto; width: 10px; height: 6px; border-radius: 3px; }

	/* one label column for every row (subgrid): the widest chip, then 12px, then the plot, then the value */
	.wf2 { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: max-content minmax(0, 1fr) max-content; column-gap: 12px; }
	.wf2-r { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center; height: 32px; }
	.wf2-l { display: inline-flex; align-items: center; min-width: 0; }
	.wf2-t { position: relative; height: 32px; }
	.wf2-bar { position: absolute; top: 12px; height: 8px; border-radius: 3px; background: var(--k-fg-subtle); min-width: 4px; display: flex; overflow: hidden; }
	.wf2-bar.split { background: none; gap: 0; }
	.wf2-note.to-l { flex-direction: row-reverse; }
	/* a note with no room on the track: before the duration, the note's own subtle ink */
	.wf2-dn { display: inline-flex; align-items: center; gap: 4px; margin-right: 8px; font-weight: 400; color: var(--k-fg-subtle); }
	.wf2-note { position: absolute; top: 8px; height: 16px; display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; }
	.wf2-d { justify-self: end; display: inline-flex; align-items: center; font-size: 12px; font-weight: 500; color: var(--k-fg); font-variant-numeric: tabular-nums; white-space: nowrap; }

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
		.wf2-note { top: 2px; }
	}
</style>
