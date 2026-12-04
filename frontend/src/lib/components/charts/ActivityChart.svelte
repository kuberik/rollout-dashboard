<svelte:options runes={true} />

<script lang="ts" module>
	import type { DeployBucket } from '$lib/view-models/deploy-bars';
	/** A bucket of the shared grid plus how many of its deploys failed / rolled back (both are subsets of `count`). */
	export type ActivityBucket = DeployBucket & { failed: number; rolledBack: number };

	/** The rounded-top bar: a rect whose two top corners are `r` (0 = square). */
	export function barPath(x: number, y: number, w: number, h: number, r: number): string {
		const rr = Math.max(0, Math.min(r, w / 2, h));
		return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
	}

	/** Bottom to top: ok (neutral ink), rolled back (amber), failed (red). The topmost non-empty segment carries the rounded cap. */
	export function segments(b: ActivityBucket): { tone: 'ok' | 'rolledBack' | 'failed'; n: number }[] {
		const failed = Math.min(b.failed, b.count);
		const rolled = Math.min(b.rolledBack, b.count - failed);
		return [
			{ tone: 'ok' as const, n: b.count - failed - rolled },
			{ tone: 'rolledBack' as const, n: rolled },
			{ tone: 'failed' as const, n: failed }
		].filter((s) => s.n > 0);
	}
</script>

<script lang="ts">
	/**
	 * ACTIVITY CHART: /activity's deploys-over-time chart, drawn in the product's language.
	 *
	 * ROLE: "how often did we ship, and where did it go wrong", in one glance. NEW BY DESIGN because the shared `DeployBars` (History, Home) is
	 * deliberately one neutral fill with boxed marker pills, a draw Luka rejected on this page ("could have much more fitting design to the rest of the
	 * dashboard"). Borrows its proportions from Home's film language: thin rounded-top bars in neutral ink, 12px muted axis text (t-meta), hairlines,
	 * and the state colours only where the state is (red = failed, amber = rolled back, the same inks as the feed's marks).
	 *
	 * Failures and rollbacks are SEGMENTS inside their bar (no marker pills); everything else reads in a hover/focus tooltip. The previous window is a
	 * very faint ghost bar behind. A hairline marks the average. The canvas scales with the viewport (taller and wider on a big screen, never a fixed box).
	 * Keyboard: the bar group is ONE tab stop (roving), arrows move, Enter/Space selects when the caller listens.
	 */
	import { axisTicks, gridlineValues, scaleCeiling, averageCount, previousText } from '$lib/view-models/deploy-bars';
	import { formatClockTime } from '$lib/display-time';

	let {
		buckets,
		previous = null,
		previousLabel = 'the period before',
		observedFromMs = null,
		startMs = undefined,
		endMs = undefined,
		selected = null,
		onBucketClick = undefined,
		ariaLabel,
		plotMax = 300,
		yLabels = true,
		tickCount = undefined
	}: {
		buckets: ActivityBucket[];
		previous?: DeployBucket[] | null;
		previousLabel?: string;
		observedFromMs?: number | null;
		startMs?: number;
		endMs?: number;
		selected?: { startMs: number; endMs: number } | null;
		onBucketClick?: (b: DeployBucket) => void;
		ariaLabel: string;
		/** the tallest the plot grows (Home caps it so a second-tier chart never outweighs the Spotlight); /activity keeps 300 */
		plotMax?: number;
		/** the gridline value labels; Home drops them (the avg line and the rollup carry the scale); /activity keeps them */
		yLabels?: boolean;
		/** ADDITIVE (Home h3c r4, density): how many "Nd ago" ticks before "Now"; Home passes 1 (the window's two ends), /activity keeps its width rule */
		tickCount?: number;
	} = $props();

	let width = $state(0);
	const W = $derived(Math.max(240, width));
	const PLOT_H = $derived(Math.round(Math.min(plotMax, Math.max(Math.min(120, plotMax), W * 0.13))));
	const PAD_T = 12;
	const PAD_L = $derived(yLabels ? 30 : 4);
	const PAD_R = 4;
	const AXIS_H = 24;
	const plotW = $derived(W - PAD_L - PAD_R);

	const s0 = $derived(startMs ?? buckets[0]?.startMs ?? 0);
	const s1 = $derived(endMs ?? buckets.at(-1)?.endMs ?? 1);
	const scale = $derived(scaleCeiling([...buckets.map((b) => b.count), ...(previous ?? []).map((b) => b.count)]));
	const grid = $derived(gridlineValues(scale.ceiling));
	const top = $derived(grid.at(-1) || 1);
	const y = (v: number) => PAD_T + PLOT_H - (Math.min(v, top) / top) * PLOT_H;
	const slot = $derived(plotW / Math.max(1, buckets.length));
	const barW = $derived(Math.max(2, Math.min(22, slot * 0.5)));
	const avg = $derived(averageCount(buckets, observedFromMs));
	const ticks = $derived(axisTicks(s0, s1, tickCount ?? (W < 640 ? 3 : buckets.length > 20 ? 6 : 4)));
	const xOfMs = (ms: number) => PAD_L + ((ms - s0) / (s1 - s0 || 1)) * plotW;

	let hover = $state<number | null>(null);
	let focusIdx = $state<number | null>(null);
	const lastNonEmpty = $derived(Math.max(0, buckets.findLastIndex((b) => b.count > 0)));
	const active = $derived(hover ?? focusIdx);
	let hitEl = $state<HTMLDivElement | null>(null);
	const isSel = (b: DeployBucket) => !!selected && selected.startMs === b.startMs && selected.endMs === b.endMs;

	function label(b: DeployBucket): string {
		const span = b.endMs - b.startMs;
		if (span >= 20 * 3_600_000) return new Date(b.startMs).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
		return `${formatClockTime(b.startMs)}–${formatClockTime(b.endMs)}`;
	}
	function keyNav(e: KeyboardEvent, i: number) {
		const n = buckets.length;
		const to = e.key === 'ArrowRight' ? Math.min(n - 1, i + 1) : e.key === 'ArrowLeft' ? Math.max(0, i - 1) : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
		if (to == null) return;
		e.preventDefault();
		focusIdx = to;
		(hitEl?.children[to] as HTMLElement | undefined)?.focus();
	}
	const tipLeft = $derived(active == null ? 0 : Math.min(Math.max(PAD_L + slot * active + slot / 2, 90), W - 90));
</script>

<!-- a drawing with its own geometry (bars on a time axis): opts out of the layout test's column rules, and scales with the viewport instead -->
<div class="ac relative" data-layout="canvas" data-activity-chart bind:clientWidth={width}>
	<svg width={W} height={PAD_T + PLOT_H + AXIS_H} viewBox="0 0 {W} {PAD_T + PLOT_H + AXIS_H}" class="block overflow-visible" role="img" aria-label={ariaLabel}>
		{#each grid as v (v)}
			{#if yLabels || v === 0}<line class={v === 0 ? 'ac-base' : 'ac-grid'} x1={PAD_L} x2={W - PAD_R} y1={y(v)} y2={y(v)} />{/if}
			{#if yLabels && (v > 0 || grid.length < 3)}<text class="ac-axis" x={PAD_L - 6} y={y(v) + 4} text-anchor="end">{v}</text>{/if}
		{/each}

		{#each buckets as b, i (b.startMs)}
			{@const cx = PAD_L + slot * i + slot / 2}
			{@const ghost = previous?.[i]?.count ?? 0}
			{#if isSel(b)}
				<rect class="ac-sel" x={cx - slot / 2 + 1} y={PAD_T} width={Math.max(2, slot - 2)} height={PLOT_H} rx="4" />
			{/if}
			{#if ghost > 0}
				<path class="ac-ghost" d={barPath(cx - barW / 2, y(ghost), barW, PAD_T + PLOT_H - y(ghost), 3)} />
			{/if}
			{#if b.count > 0}
				{@const segs = segments(b)}
				{@const total = Math.max(2, PAD_T + PLOT_H - y(b.count))}
				{@const unit = total / b.count}
				{#each segs as s, k (s.tone)}
					{@const below = segs.slice(0, k).reduce((n, q) => n + q.n, 0)}
					{@const h = k === segs.length - 1 ? total - below * unit : s.n * unit}
					{@const y0 = PAD_T + PLOT_H - below * unit - h}
					<path
						class="ac-bar ac-{s.tone}"
						data-seg={s.tone}
						d={barPath(cx - barW / 2, y0, barW, Math.max(1, h), k === segs.length - 1 ? Math.min(3, barW / 2) : 0)}
					/>
				{/each}
				{#if b.count > top}<text class="ac-axis ac-clip" x={cx} y={PAD_T - 2} text-anchor="middle">{b.count}</text>{/if}
			{/if}
		{/each}

		{#if avg > 0}
			<line class="ac-avg" x1={PAD_L} x2={W - PAD_R} y1={y(avg)} y2={y(avg)} />
			<text class="ac-axis ac-avg-label" x={PAD_L + 6} y={y(avg) - 4} text-anchor="start">avg {avg < 10 ? avg.toFixed(1) : Math.round(avg)}</text>
		{/if}

		{#each ticks as t, i (t.ms)}
			<text class="ac-axis" x={xOfMs(t.ms)} y={PAD_T + PLOT_H + 17} text-anchor={i === 0 ? 'start' : 'middle'}>{t.label}</text>
		{/each}
		<text class="ac-axis" x={W - PAD_R} y={PAD_T + PLOT_H + 17} text-anchor="end">Now</text>
	</svg>

	<div class="absolute flex" style="left: {PAD_L}px; top: {PAD_T}px; width: {plotW}px; height: {PLOT_H}px" role="group" aria-label="{ariaLabel}. Use the arrow keys to read each bucket." bind:this={hitEl}>
		{#each buckets as b, i (b.startMs)}
			<button
				type="button"
				class="ac-hit"
				tabindex={(focusIdx ?? lastNonEmpty) === i ? 0 : -1}
				aria-label="{label(b)}: {b.count} deploy{b.count === 1 ? '' : 's'}{b.failed ? `, ${b.failed} failed` : ''}{b.rolledBack ? `, ${b.rolledBack} rolled back` : ''}"
				aria-pressed={onBucketClick ? isSel(b) : undefined}
				style="width: {slot}px"
				onmouseenter={() => (hover = i)}
				onmouseleave={() => (hover = hover === i ? null : hover)}
				onfocus={() => (focusIdx = i)}
				onblur={() => (focusIdx = focusIdx === i ? null : focusIdx)}
				onkeydown={(e) => keyNav(e, i)}
				onclick={() => onBucketClick?.(b)}
			></button>
		{/each}
	</div>

	{#if active != null && buckets[active]}
		{@const b = buckets[active]}
		<div class="ac-tip" role="status" data-chart-tip style="left: {tipLeft}px; top: {y(b.count) - 8}px">
			<div class="t-meta text-fg-subtle">{label(b)}</div>
			<div class="t-ui-sm text-fg">{b.count} deploy{b.count === 1 ? '' : 's'}</div>
			{#if b.failed > 0}<div class="t-meta text-fg">{b.failed} failed</div>{/if}
			{#if b.rolledBack > 0}<div class="t-meta text-fg">{b.rolledBack} rolled back</div>{/if}
			{#if previous}<div class="t-meta text-fg-subtle">{previousText(previous[active]?.count ?? 0, previousLabel)}</div>{/if}
		</div>
	{/if}
</div>

<style>
	.ac-axis {
		font-family: var(--font-sans);
		font-size: 12px;
		fill: var(--k-fg-subtle);
	}
	.ac-avg-label {
		paint-order: stroke;
		stroke: var(--k-surface);
		stroke-width: 3px;
	}
	.ac-grid {
		stroke: var(--k-line-subtle);
	}
	.ac-base {
		stroke: var(--k-line);
	}
	.ac-avg {
		stroke: var(--k-line-strong);
		stroke-width: 1;
	}
	.ac-ok {
		fill: color-mix(in oklab, var(--k-fg-subtle) 65%, var(--k-surface));
	}
	.ac-failed {
		fill: var(--k-danger-solid);
	}
	.ac-rolledBack {
		fill: var(--k-warning-solid);
	}
	.ac-ghost {
		fill: color-mix(in oklab, var(--k-fg-subtle) 14%, transparent);
	}
	.ac-sel {
		fill: var(--k-selected);
	}
	.ac-clip {
		fill: var(--k-fg-muted);
	}
	.ac-hit {
		height: 100%;
		background: transparent;
		border: 0;
		padding: 0;
		cursor: pointer;
		flex: none;
	}
	.ac-hit:focus-visible {
		outline: 2px solid var(--k-focus);
		outline-offset: -2px;
		border-radius: 4px;
	}
	.ac-tip {
		position: absolute;
		z-index: 5;
		transform: translate(-50%, -100%);
		pointer-events: none;
		white-space: nowrap;
		background: var(--k-overlay);
		border: 1px solid var(--k-line);
		border-radius: 6px;
		box-shadow: var(--k-shadow-overlay);
		padding: 6px 10px;
	}
</style>
