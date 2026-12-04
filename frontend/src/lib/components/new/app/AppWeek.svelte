<svelte:options runes={true} />

<script lang="ts">
	/**
	 * APP WEEK: the app page's "Last 7 days" as a picture, not a label/value table (Luka 2026-12-04 18:36: "app page should probably have
	 * some graph / visual instead of this thing"; he hates tables). Behind `?opt=film&stats=bars|strip|spark` (coordinator: three variants
	 * for Luka to pick; the default film card is unchanged until he does).
	 * ROLE: the app's week at a glance: how much shipped, what went wrong, how long a deploy takes to turn healthy.
	 *   bars  (a): seven daily bars (MiniBars' geometry: ActivityChart's barPath, slot * 0.5 capped, neutral fill), a failed share as a red
	 *              cap on that day's bar, a rollback as an amber tick above it; day initials under the bars.
	 *   strip (b): the week's deploys as ONE proportional strip (healthy neutral / failed red / rolled back amber: shares, never one segment
	 *              per deploy, so it keeps its size at 10 or 1,000 deploys) and a sparkline of each day's median time to healthy.
	 *   spark (c): deploys per day as a sparkline (red / amber points on days with a failure / rollback) and the median time to healthy as
	 *              a thin dashed trend line on its own scale.
	 * Every variant: no axes, no gridlines, no numbers on the chart, no big figures, no coloured text (hue only on marks), one sentence
	 * under it (weekSentence), and the day's facts on hover / focus / tap ("Tue · 6 deploys · 1 failed"). The chart and the sentence read
	 * the SAME day buckets (weekDays), so they cannot disagree. Lineage: home h3 MiniBars (bars), the film's pill strip (strip),
	 * DeliveryPulse's line (spark).
	 */
	import Card from '$lib/components/Card.svelte';
	import { ChartLineUpOutline } from 'flowbite-svelte-icons';
	import { barPath } from '$lib/components/charts/ActivityChart.svelte';
	import { barHeights } from '$lib/components/home/film/h3/pulse';
	import { TONE } from '$lib/view-models/state-tone';
	import { displayTimeZone } from '$lib/timezone.svelte';
	import { dayLine, weekSentence, type WeekDay } from './app-model';

	let { variant, week }: { variant: 'bars' | 'strip' | 'spark'; week: { days: WeekDay[]; deploys: number; failed: number; rolledBack: number; medianHealthyMs: number | null } } = $props();

	const H = 48;
	let width = $state(0);
	const W = $derived(Math.max(140, width));
	const n = $derived(week.days.length);
	const slot = $derived(W / n);
	const cx = (i: number) => slot * i + slot / 2;
	const wd = (d: WeekDay, style: 'short' | 'narrow') => new Date(d.startMs + 43_200_000).toLocaleDateString('en-US', { weekday: style, timeZone: displayTimeZone() });
	const lines = $derived(week.days.map((d) => dayLine(d, wd(d, 'short'))));
	const sentence = $derived(weekSentence(week));
	let hi = $state<number | null>(null);

	/* (a) bars */
	const barW = $derived(Math.max(4, Math.min(16, slot * 0.45)));
	const hs = $derived(barHeights(week.days.map((d) => d.deploys), H - 4));

	/* (b) strip: shares of the week (a non-zero share is at least 4px so a single failure stays visible) */
	const segs = $derived.by(() => {
		const t = week.deploys || 1;
		const rb = week.rolledBack, f = week.failed, ok = Math.max(0, week.deploys - f - rb);
		return [
			{ k: 'ok', n: ok, w: ok / t },
			{ k: 'failed', n: f, w: f / t },
			{ k: 'rolledBack', n: rb, w: rb / t }
		].filter((s) => s.n > 0);
	});
	const segTitle = $derived(segs.map((s) => `${s.n} ${s.k === 'ok' ? 'healthy' : s.k === 'failed' ? 'failed' : 'rolled back'}`).join(' · '));

	/* time to healthy per day, on its own scale (strip's sparkline, spark's dashed trend) */
	const tth = $derived(week.days.map((d) => d.medianHealthyMs));
	const tthAny = $derived(tth.some((v) => v !== null));
	const SH = 28;
	/* a line is scaled to its own range (min..max): a flat week draws a flat line through the middle, not one pinned to the top edge */
	const yOf = (vals: Array<number | null>, h: number, pad: number, fromZero = false) => {
		const xs = vals.filter((v): v is number => v !== null);
		const lo = fromZero ? 0 : Math.min(...xs), hi2 = Math.max(...xs);
		return (v: number) => (hi2 === lo ? h / 2 : pad + (h - 2 * pad) * (1 - (v - lo) / (hi2 - lo)));
	};
	const linePath = (vals: Array<number | null>, h: number, pad = 4, fromZero = false) => {
		if (!vals.some((v) => v !== null)) return '';
		const y = yOf(vals, h, pad, fromZero);
		let d = '', pen = false;
		vals.forEach((v, i) => {
			if (v === null) { pen = false; return; }
			d += `${pen ? 'L' : 'M'}${cx(i).toFixed(1)},${y(v).toFixed(1)}`;
			pen = true;
		});
		return d;
	};
	const pointY = (vals: Array<number | null>, i: number, h: number, pad = 4, fromZero = false) => {
		const v = vals[i];
		return v === null ? null : yOf(vals, h, pad, fromZero)(v);
	};
	const deploysV = $derived(week.days.map((d) => d.deploys as number | null));
</script>

{#snippet hits(h: number)}
	<!-- one hit column per day: hover, keyboard focus or a tap shows that day's line (the columns never move anything) -->
	<div class="wk-hits" style="height: {h}px">
		{#each week.days as d, i (d.startMs)}
			<button type="button" class="wk-hit" aria-label={lines[i]} aria-pressed={hi === i} data-week-day={i}
				onmouseenter={() => (hi = i)} onmouseleave={() => (hi = null)} onfocus={() => (hi = i)} onblur={() => (hi = null)} onclick={() => (hi = i)}></button>
		{/each}
	</div>
{/snippet}

{#snippet initials()}
	<div class="wk-days t-meta" aria-hidden="true">
		{#each week.days as d, i (d.startMs)}<span class:wk-today={i === n - 1} class:wk-on={hi === i}>{wd(d, 'short').slice(0, 2)}</span>{/each}
	</div>
{/snippet}

<Card icon={ChartLineUpOutline} title="Last 7 days" padded={false}>
	{#snippet rollup()}{/snippet}
	<div class="wk" data-app-week={variant}>
		{#if week.deploys > 0}
			<div class="wk-chart" bind:clientWidth={width}>
				{#if variant === 'bars'}
					<div class="wk-plot" style="height: {H}px">
						<svg width={W} height={H} viewBox="0 0 {W} {H}" class="block" aria-hidden="true">
							{#each hs as h, i (i)}
								{@const d = week.days[i]}
								{#if h === null}
									<!-- AD stats r1 B-a1: a day with no deploys still draws: a 2px neutral stub, so an empty day reads as 0, not as missing data -->
									<rect x={cx(i) - barW / 2} y={H - 2} width={barW} height="2" rx="1" class="wk-bar" data-week-zero={i} />
								{:else}
									{@const x = cx(i) - barW / 2}
									<path class="wk-bar" class:wk-bar-hi={hi === i} class:wk-bar-now={i === n - 1 && hi === null} d={barPath(x, H - h, barW, h, Math.min(3, barW / 2))} />
									{#if d.failed}
										{@const fh = Math.max(3, (h * d.failed) / d.deploys)}
										<path d={barPath(x, H - h, barW, Math.min(h, fh), Math.min(3, barW / 2))} fill={TONE.failed.solid} data-week-failed={i} />
									{/if}
									{#if d.rolledBack}<rect x={x} y={Math.max(0, H - h - 5)} width={barW} height="2" rx="1" fill={TONE.held.solid} data-week-rolledback={i} />{/if}
								{/if}
							{/each}
						</svg>
						{@render hits(H)}
					</div>
					{@render initials()}
				{:else if variant === 'strip'}
					{#if tthAny}
						<div class="wk-plot wk-plot-tth" style="height: {SH}px">
							<svg width={W} height={SH} viewBox="0 0 {W} {SH}" class="block" aria-hidden="true">
								<path d={linePath(tth, SH)} class="wk-line" />
								{#each tth as v, i (i)}{#if v !== null}<circle cx={cx(i)} cy={pointY(tth, i, SH)} r={hi === i ? 3 : 2} class="wk-pt" />{/if}{/each}
							</svg>
							{@render hits(SH)}
						</div>
						{@render initials()}
					{/if}
					<!-- AD stats r1 B-b1: the strip is the week's SHARES, not a timeline, so it sits apart from the day axis, under its own word -->
					<div class="wk-share">
						<span class="t-meta text-fg-subtle">Outcome</span>
						<div class="wk-strip" role="img" aria-label={segTitle} title={segTitle} data-week-strip>
							{#each segs as s (s.k)}<span class="wk-seg wk-seg-{s.k}" style="flex-grow: {s.w}{s.k === 'failed' ? `; background: ${TONE.failed.solid}` : s.k === 'rolledBack' ? `; background: ${TONE.held.solid}` : ''}" data-week-seg={s.k}></span>{/each}
						</div>
					</div>
				{:else}
					<div class="wk-plot" style="height: {H}px">
						<svg width={W} height={H} viewBox="0 0 {W} {H}" class="block" aria-hidden="true">
							{#if tthAny}<path d={linePath(tth, H, 8)} class="wk-trend" data-week-trend />{/if}
							<!-- AD stats r1 B-c1: deploy counts scale from zero, so a quieter day is not drawn as a crash -->
							<path d={linePath(deploysV, H, 4, true)} class="wk-line" />
							{#each week.days as d, i (d.startMs)}
								{@const y = pointY(deploysV, i, H, 4, true)}
								{#if y !== null}
									<!-- AD stats r1 B-c2: a rollback always draws (an amber ring round a failed point when the day has both) -->
									{#if d.failed && d.rolledBack}<circle cx={cx(i)} cy={y} r="5" fill="none" stroke={TONE.held.solid} stroke-width="1.5" data-week-rolledback={i} />{/if}
									{#if d.failed}<circle cx={cx(i)} cy={y} r="3" fill={TONE.failed.solid} data-week-failed={i} />
									{:else if d.rolledBack}<circle cx={cx(i)} cy={y} r="3" fill={TONE.held.solid} data-week-rolledback={i} />
									{:else}<circle cx={cx(i)} cy={y} r={hi === i ? 3 : 2} class="wk-pt" />{/if}
								{/if}
							{/each}
						</svg>
						{@render hits(H)}
					</div>
					{@render initials()}
				{/if}
			</div>
		{/if}
		<!-- the sentence and the hovered day's line share ONE grid cell (the taller one sets its height), so hovering swaps the words and
		     nothing on the page moves; no floating tooltip (the card clips overflow) -->
		<div class="wk-say t-body">
			<p class="text-fg-muted" class:wk-hide={hi !== null} data-week-sentence>{#each sentence.split(' · ') as f, fi (fi)}{#if fi}{' · '}{/if}<span class="wk-fact">{f}</span>{/each}{#if variant === 'spark' && tthAny}<span class="text-fg-subtle">{' · dashed: time to healthy'}</span>{/if}</p>
			<p class="wk-hide" aria-hidden="true">{#each lines.reduce((a, b) => (b.length > a.length ? b : a), '').split(' · ') as f, fi (fi)}{#if fi}{' · '}{/if}<span class="wk-fact">{f}</span>{/each}</p>
			<p class="text-fg" class:wk-hide={hi === null} aria-live="polite" data-week-tip>{#if hi !== null}{#each lines[hi].split(' · ') as f, fi (fi)}{#if fi}{' · '}{/if}<span class="wk-fact">{f}</span>{/each}{/if}</p>
		</div>
	</div>
</Card>

<style>
	.wk { display: grid; gap: 12px; padding: 16px; }
	.wk-chart { position: relative; display: grid; gap: 6px; min-width: 0; }
	.wk-plot { position: relative; }
	.wk-hits { position: absolute; inset: 0 0 auto 0; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; }
	.wk-hit { display: block; cursor: default; border-radius: 4px; background: transparent; padding: 0; border: 0; }
	.wk-hit:focus-visible { outline: 2px solid var(--k-line-strong); outline-offset: 0; }
	.wk-days { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; text-align: center; color: var(--k-fg-subtle); }
	.wk-today, .wk-on { color: var(--k-fg-muted); }
	/* neutral bars (MiniBars' fills): healthy spends no hue */
	.wk-bar { fill: color-mix(in oklab, var(--k-fg-subtle) 55%, var(--k-surface)); }
	.wk-bar-now { fill: color-mix(in oklab, var(--k-fg-subtle) 80%, var(--k-surface)); }
	.wk-bar-hi { fill: var(--k-fg-muted); }
	.wk-strip { display: flex; gap: 2px; height: 8px; border-radius: 4px; overflow: hidden; }
	/* AD stats r1 B-b3: true shares (flex-basis 0); a 2px floor only keeps a sliver drawable */
	.wk-seg { flex-basis: 0; min-width: 2px; }
	.wk-share { display: grid; grid-template-columns: max-content minmax(0, 1fr); align-items: center; column-gap: 12px; margin-top: 10px; }
	.wk-seg-ok { background: color-mix(in oklab, var(--k-fg-subtle) 55%, var(--k-surface)); }
	.wk-plot-tth { margin-top: 6px; }
	.wk-line { fill: none; stroke: var(--k-fg-subtle); stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round; }
	.wk-trend { fill: none; stroke: var(--k-fg-disabled); stroke-width: 1; stroke-dasharray: 3 3; }
	.wk-pt { fill: var(--k-fg-muted); }
	.wk-say { display: grid; }
	.wk-say > p { grid-area: 1 / 1; margin: 0; }
	.wk-hide { visibility: hidden; }
	/* AD stats r1 B-a2: a line breaks between facts, never inside one ("healthy in | 8m") */
	.wk-fact { white-space: nowrap; }
</style>
