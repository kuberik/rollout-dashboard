<svelte:options runes={true} />

<script lang="ts">
	/**
	 * APP WEEK, FINE: the app page's "Last 7 days" as a finer chart with a quiet y-axis (Luka 2026-12-04 22:36: "sparkline or bars but
	 * probably finer grained and i want y axis and overall to look better"). Behind `?opt=film&stats=bars2|spark2`.
	 * ROLE: how busy the app's week was and where it went wrong, in 6-hour windows (28 slots), above the one sentence.
	 *   bars2:  one neutral bar per window; a red cap for the window's failed share, an amber tick above it for a rollback.
	 *   spark2: one neutral line through the windows with a soft neutral area under it; red points for failures, amber for rollbacks.
	 * Both: a light y-axis (0, a round middle, a round top: 11px muted labels, a faint hairline at those ticks only, nothing else), the
	 * day's short name under each day's group of four windows, ~128px of plot, hover / focus / tap a window to swap the sentence for that
	 * window's line ("Thu 12:00–18:00 · 3 deploys · 1 failed") in the same grid cell, so nothing moves. Content <= 14px, neutral ink, hue
	 * only on the failure / rollback marks; the card is one size at 10 or 1,000 deploys. Lineage: AppWeek (the r1 bars / spark takes) with
	 * ActivityChart's barPath and MiniBars' fills; the y-axis ticks are the film chart's hairline grammar, not a chart library's frame.
	 */
	import Card from '$lib/components/Card.svelte';
	import { ChartLineUpOutline } from 'flowbite-svelte-icons';
	import { barPath } from '$lib/components/charts/ActivityChart.svelte';
	import { TONE } from '$lib/view-models/state-tone';
	import { displayTimeZone } from '$lib/timezone.svelte';
	import { niceTicks, windowLine, weekSentence, type WeekWindow } from './app-model';

	let { variant, windows, week }: { variant: 'bars2' | 'spark2'; windows: WeekWindow[]; week: { deploys: number; failed: number; rolledBack: number; medianHealthyMs: number | null } } = $props();

	const PH = 128; // plot height
	const TOP = 6; // room above the top tick for a rollback tick / point
	const AX = 28; // y-axis label gutter
	let width = $state(0);
	const W = $derived(Math.max(200, width));
	const PW = $derived(W - AX);
	const n = $derived(windows.length);
	const slot = $derived(PW / n);
	const cx = (i: number) => AX + slot * i + slot / 2;
	const max = $derived(Math.max(0, ...windows.map((w) => w.deploys)));
	const ticks = $derived(niceTicks(max));
	const top = $derived(ticks[ticks.length - 1]);
	const y = (v: number) => TOP + (PH - TOP) * (1 - v / top);
	const fmt = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleString('en-GB', { ...o, timeZone: displayTimeZone() });
	const lines = $derived(windows.map((w) => windowLine(w, fmt(w.startMs, { weekday: 'short' }), fmt(w.startMs, { hour: '2-digit', minute: '2-digit', hour12: false }), fmt(w.endMs, { hour: '2-digit', minute: '2-digit', hour12: false }).replace(/^00:00$/, '24:00'))));
	const perDay = $derived(Math.max(1, Math.round(n / 7)));
	const days = $derived(Array.from({ length: Math.ceil(n / perDay) }, (_, d) => ({ i: d * perDay, label: fmt(windows[d * perDay].startMs, { weekday: 'short' }) })));
	const sentence = $derived(weekSentence(week));
	const longest = $derived(lines.reduce((a, b) => (b.length > a.length ? b : a), sentence));
	let hi = $state<number | null>(null);

	/* bars2 */
	const barW = $derived(Math.max(3, Math.min(12, slot * 0.6)));
	/* spark2: the line through the windows that have begun */
	const past = $derived(windows.map((w, i) => ({ w, i })).filter((x) => !x.w.future));
	const linePath = $derived(past.map((x, k) => `${k ? 'L' : 'M'}${cx(x.i).toFixed(1)},${y(x.w.deploys).toFixed(1)}`).join(''));
	const areaPath = $derived(past.length ? `${linePath}L${cx(past[past.length - 1].i).toFixed(1)},${PH}L${cx(past[0].i).toFixed(1)},${PH}Z` : '');
	const facts = (s: string) => s.split(' · ');
</script>

<Card icon={ChartLineUpOutline} title="Last 7 days" padded={false}>
	{#snippet rollup()}{/snippet}
	<div class="wf" data-app-week={variant}>
		{#if week.deploys > 0}
			<div class="wf-chart" bind:clientWidth={width}>
				<svg width={W} height={PH + 20} viewBox="0 0 {W} {PH + 20}" class="block" aria-hidden="true">
					<!-- the y-axis: hairlines at the ticks only, labels right-aligned in the gutter -->
					{#each ticks as t (t)}
						<line x1={AX} x2={W} y1={y(t)} y2={y(t)} class="wf-grid" class:wf-base={t === 0} />
						<text x={AX - 8} y={y(t)} dy="0.35em" text-anchor="end" class="wf-tick">{t}</text>
					{/each}
					{#if variant === 'bars2'}
						{#each windows as w, i (w.startMs)}
							{#if w.deploys > 0}
								{@const h = Math.max(2, PH - y(w.deploys))}
								{@const x = cx(i) - barW / 2}
								<path class="wf-bar" class:wf-bar-hi={hi === i} d={barPath(x, PH - h, barW, h, Math.min(2, barW / 2))} />
								{#if w.failed}<path d={barPath(x, PH - h, barW, Math.min(h, Math.max(3, (h * w.failed) / w.deploys)), Math.min(2, barW / 2))} fill={TONE.failed.solid} data-week-failed={i} />{/if}
								{#if w.rolledBack}<rect x={x} y={PH - h - 5} width={barW} height="2" rx="1" fill={TONE.held.solid} data-week-rolledback={i} />{/if}
							{/if}
						{/each}
					{:else}
						<path d={areaPath} class="wf-area" />
						<path d={linePath} class="wf-line" />
						{#each past as x (x.i)}
							{@const py = y(x.w.deploys)}
							{#if x.w.failed && x.w.rolledBack}<circle cx={cx(x.i)} cy={py} r="5.5" fill="none" stroke={TONE.held.solid} stroke-width="1.5" data-week-rolledback={x.i} />{/if}
							{#if x.w.failed}<circle cx={cx(x.i)} cy={py} r="3.5" fill={TONE.failed.solid} data-week-failed={x.i} />
							{:else if x.w.rolledBack}<circle cx={cx(x.i)} cy={py} r="3.5" fill={TONE.held.solid} data-week-rolledback={x.i} />
							{:else if hi === x.i}<circle cx={cx(x.i)} cy={py} r="3" class="wf-pt" />{/if}
						{/each}
					{/if}
					{#if hi !== null}<line x1={cx(hi)} x2={cx(hi)} y1={TOP} y2={PH} class="wf-cursor" />{/if}
					<!-- day names under each day's group of windows -->
					{#each days as d (d.i)}
						<text x={AX + slot * d.i + (slot * perDay) / 2} y={PH + 15} text-anchor="middle" class="wf-day" class:wf-day-on={hi !== null && hi >= d.i && hi < d.i + perDay}>{d.label}</text>
					{/each}
				</svg>
				<!-- one hit column per window: hover, keyboard focus or a tap shows its line in the caption cell -->
				<div class="wf-hits" style="left: {AX}px; height: {PH}px">
					{#each windows as w, i (w.startMs)}
						<button type="button" class="wf-hit" aria-label={lines[i]} aria-pressed={hi === i} disabled={w.future} data-week-slot={i}
							onmouseenter={() => (hi = w.future ? null : i)} onmouseleave={() => (hi = null)} onfocus={() => (hi = i)} onblur={() => (hi = null)} onclick={() => (hi = i)}></button>
					{/each}
				</div>
			</div>
		{/if}
		<!-- the sentence and the hovered window's line share ONE grid cell (an invisible copy of the longest line holds its height), so
		     hovering swaps the words and nothing moves; a line breaks between facts, never inside one -->
		<div class="wf-say t-body">
			<p class="wf-hide" aria-hidden="true">{#each facts(longest) as f, fi (fi)}{#if fi}{' · '}{/if}<span class="wf-fact">{f}</span>{/each}</p>
			<p class="text-fg-muted" class:wf-hide={hi !== null} data-week-sentence>{#each facts(sentence) as f, fi (fi)}{#if fi}{' · '}{/if}<span class="wf-fact">{f}</span>{/each}</p>
			<p class="text-fg" class:wf-hide={hi === null} aria-live="polite" data-week-tip>{#if hi !== null}{#each facts(lines[hi]) as f, fi (fi)}{#if fi}{' · '}{/if}<span class="wf-fact">{f}</span>{/each}{/if}</p>
		</div>
	</div>
</Card>

<style>
	.wf { display: grid; gap: 12px; padding: 16px; }
	.wf-chart { position: relative; min-width: 0; }
	.wf-hits { position: absolute; top: 0; right: 0; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; }
	.wf-hit { display: block; padding: 0; border: 0; background: transparent; cursor: default; border-radius: 2px; }
	.wf-hit:focus-visible { outline: 2px solid var(--k-line-strong); outline-offset: -1px; }
	.wf-grid { stroke: var(--k-line-subtle); stroke-width: 1; shape-rendering: crispEdges; }
	.wf-base { stroke: var(--k-line); }
	.wf-tick { font-size: 11px; fill: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	.wf-day { font-size: 11px; fill: var(--k-fg-subtle); }
	.wf-day-on { fill: var(--k-fg-muted); }
	.wf-bar { fill: color-mix(in oklab, var(--k-fg-subtle) 55%, var(--k-surface)); }
	.wf-bar-hi { fill: var(--k-fg-muted); }
	.wf-area { fill: color-mix(in oklab, var(--k-fg-subtle) 14%, transparent); }
	.wf-line { fill: none; stroke: var(--k-fg-subtle); stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round; }
	.wf-pt { fill: var(--k-fg-muted); }
	.wf-cursor { stroke: var(--k-line-strong); stroke-width: 1; stroke-dasharray: 2 2; }
	.wf-say { display: grid; }
	.wf-say > p { grid-area: 1 / 1; margin: 0; }
	.wf-hide { visibility: hidden; }
	.wf-fact { white-space: nowrap; }
</style>
