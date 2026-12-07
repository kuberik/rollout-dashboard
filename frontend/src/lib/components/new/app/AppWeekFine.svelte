<svelte:options runes={true} />

<script lang="ts">
	/**
	 * APP WEEK, FINE: the app page's "Last 7 days" as a finer chart with a quiet y-axis (Luka 2026-12-04 22:36: "sparkline or bars but
	 * probably finer grained and i want y axis and overall to look better"). Behind `?opt=film&stats=bars2|spark2`.
	 * ROLE: how busy the app's week was and where it went wrong, in 6-hour windows (28 slots), above the one sentence.
	 *   bars2:  one neutral bar per window; a red cap for the window's failed share, an amber tick above it for a rollback.
	 *   spark2 (SWITCHED OFF 2026-12-05: Luka picked bars2; nothing passes it, kept for comparison): one neutral line through the windows with a soft neutral area under it; red points for failures, amber for rollbacks.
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
	import { dateFormat } from '$lib/display-time';
	import { niceTicks, windowLine, weekSentence, type WeekWindow } from './app-model';

	let { variant, windows, week }: { variant: 'bars2' | 'spark2'; windows: WeekWindow[]; week: { deploys: number; failed: number; rolledBack: number; medianHealthyMs: number | null } } = $props();

	const PH = 128; // plot height
	const TOP = 6; // room above the top tick for a rollback tick / point
	const AX = 28; // y-axis label gutter
	let width = $state(0);
	const W = $derived(Math.max(200, width));
	const PW = $derived(W - AX);
	const n = $derived(windows.length);
	const perDay = $derived(Math.max(1, Math.round(n / 7)));
	/* AD stats r2 nit: a 4px gap between days so each day's group reads as one */
	const DG = 4;
	const slot = $derived((PW - DG * (Math.ceil(n / perDay) - 1)) / n);
	const cx = (i: number) => AX + slot * i + DG * Math.floor(i / perDay) + slot / 2;
	const max = $derived(Math.max(0, ...windows.map((w) => w.deploys)));
	const ticks = $derived(niceTicks(max));
	const top = $derived(ticks[ticks.length - 1]);
	const y = (v: number) => TOP + (PH - TOP) * (1 - v / top);
	const fmt = (ms: number, o: Intl.DateTimeFormatOptions) => dateFormat('en-GB', { ...o, timeZone: displayTimeZone() }).format(ms);
	/* Luka 2026-12-05 21:08 ("a bit weird how time is displayed on hover"): the window reads like a sentence: "Thu 4 Dec, 06:00–12:00",
	   24-hour clock in the display zone (Local / UTC setting), the last window ending at "midnight", no zone suffix */
	const hm = (ms: number) => fmt(ms, { hour: '2-digit', minute: '2-digit', hour12: false });
	const lines = $derived(windows.map((w) => windowLine(w, `${fmt(w.startMs, { weekday: 'short' })} ${fmt(w.startMs, { day: 'numeric', month: 'short' })}`, hm(w.startMs), hm(w.endMs) === '00:00' ? 'midnight' : hm(w.endMs))));
	const days = $derived(Array.from({ length: Math.ceil(n / perDay) }, (_, d) => ({ i: d * perDay, label: fmt(windows[d * perDay].startMs, { weekday: 'short' }) })));
	const sentence = $derived(weekSentence(week));
	const longest = $derived(lines.reduce((a, b) => (b.length > a.length ? b : a), sentence));
	/* AD stats r2 B-b4: what is shown = the mouse's window, else the keyboard's, else the one a tap pinned; a second tap or a tap outside
	   the chart unpins, so the week sentence always comes back */
	let hov = $state<number | null>(null);
	let kb = $state<number | null>(null);
	let pinned = $state<number | null>(null);
	const hi = $derived(hov ?? kb ?? pinned);
	let chartEl = $state<HTMLElement | null>(null);
	const outside = (e: PointerEvent) => { if (pinned !== null && chartEl && !chartEl.contains(e.target as Node)) pinned = null; };

	/* bars2 */
	const barW = $derived(Math.max(3, Math.min(12, slot * 0.6)));
	/* spark2: the line through the windows that have begun */
	const past = $derived(windows.map((w, i) => ({ w, i })).filter((x) => !x.w.future));
	const linePath = $derived(past.map((x, k) => `${k ? 'L' : 'M'}${cx(x.i).toFixed(1)},${y(x.w.deploys).toFixed(1)}`).join(''));
	const areaPath = $derived(past.length ? `${linePath}L${cx(past[past.length - 1].i).toFixed(1)},${PH}L${cx(past[0].i).toFixed(1)},${PH}Z` : '');
	const facts = (s: string) => s.split(' · ');
</script>

<svelte:document onpointerdown={outside} />

<Card icon={ChartLineUpOutline} title="Last 7 days" padded={false}>
	{#snippet rollup()}{/snippet}
	<div class="wf" data-app-week={variant}>
		{#if week.deploys > 0}
			<div class="wf-chart" bind:clientWidth={width} bind:this={chartEl}>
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
								<!-- AD stats r2 B-b1: a rollback is a 6px amber dot 4px above its bar (reads at 1x in both themes) -->
								{#if w.rolledBack}<circle cx={cx(i)} cy={PH - h - 7} r="3" fill={TONE.held.solid} data-week-rolledback={i} />{/if}
							{/if}
						{/each}
					{:else}
						<path d={areaPath} class="wf-area" />
						<path d={linePath} class="wf-line" />
						{#each past as x (x.i)}
							<!-- AD stats r2 B-s2: failures and rollbacks sit on the base line under their window (a rug), never on the count's height,
							     so a red point cannot read as "6 failed" -->
							{#if x.w.failed}<circle cx={cx(x.i) - (x.w.rolledBack ? 4 : 0)} cy={PH} r="3" fill={TONE.failed.solid} data-week-failed={x.i} />{/if}
							{#if x.w.rolledBack}<circle cx={cx(x.i) + (x.w.failed ? 4 : 0)} cy={PH} r="3" fill={TONE.held.solid} data-week-rolledback={x.i} />{/if}
							{#if hi === x.i}<circle cx={cx(x.i)} cy={y(x.w.deploys)} r="3" class="wf-pt" />{/if}
						{/each}
					{/if}
					{#if hi !== null}<line x1={cx(hi)} x2={cx(hi)} y1={TOP} y2={PH} class="wf-cursor" />{/if}
					<!-- day names under each day's group of windows -->
					{#each days as d (d.i)}
						<text x={(cx(d.i) + cx(Math.min(n - 1, d.i + perDay - 1))) / 2} y={PH + 15} text-anchor="middle" class="wf-day" class:wf-day-on={hi !== null && hi >= d.i && hi < d.i + perDay}>{d.label}</text>
					{/each}
				</svg>
				<!-- one hit column per window: hover, keyboard focus or a tap shows its line in the caption cell -->
				<div class="wf-hits" style="height: {PH}px">
					{#each windows as w, i (w.startMs)}
						<!-- AD stats r2 B-b2: a window that has not happened yet has no hit target and no line -->
						{#if !w.future}
							<button type="button" class="wf-hit" style="left: {cx(i) - slot / 2}px; width: {slot}px" aria-label={lines[i]} aria-pressed={pinned === i} data-week-slot={i}
								onpointerenter={(e) => { if (e.pointerType === 'mouse') hov = i; }} onpointerleave={() => (hov = null)}
								onfocus={(e) => { if ((e.currentTarget as HTMLElement).matches(':focus-visible')) kb = i; }} onblur={() => (kb = null)}
								onclick={() => (pinned = pinned === i ? null : i)}></button>
						{/if}
					{/each}
				</div>
			</div>
		{/if}
		<!-- the sentence and the hovered window's line share ONE grid cell (an invisible copy of the longest line holds its height), so
		     hovering swaps the words and nothing moves; a line breaks between facts, never inside one, and each "·" travels
		     with the fact after it (no loose dot at a line end) -->
		<div class="wf-say t-body">
			<p class="wf-hide" aria-hidden="true">{#each facts(longest) as f, fi (fi)}{#if fi}{' '}{/if}<span class="wf-fact">{fi ? '· ' : ''}{f}</span>{/each}</p>
			<p class="text-fg-muted" class:wf-hide={hi !== null} data-week-sentence>{#each facts(sentence) as f, fi (fi)}{#if fi}{' '}{/if}<span class="wf-fact">{fi ? '· ' : ''}{f}</span>{/each}</p>
			<p class="text-fg" class:wf-hide={hi === null} aria-live="polite" data-week-tip>{#if hi !== null}{#each facts(lines[hi]) as f, fi (fi)}{#if fi}{' '}{/if}<span class="wf-fact">{fi ? '· ' : ''}{f}</span>{/each}{/if}</p>
		</div>
	</div>
</Card>

<style>
	.wf { display: grid; gap: 12px; padding: 16px; }
	.wf-chart { position: relative; min-width: 0; }
	.wf-hits { position: absolute; top: 0; left: 0; right: 0; }
	.wf-hit { position: absolute; top: 0; bottom: 0; display: block; padding: 0; border: 0; background: transparent; cursor: default; border-radius: 2px; }
	.wf-hit:focus-visible { outline: none; box-shadow: inset 0 0 0 2px var(--k-line-strong); }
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
