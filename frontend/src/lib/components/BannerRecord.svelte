<svelte:options runes={true} />

<!--
	BANNER v2 DETAILS, OPENED.

	Role: the record behind a banner's Details. It lives inside `Banner` and nowhere else.
	Luka 2026-12-04 18:34 on the first take ("they're basically just creating mini tables in details … i hate tables. dull dull dull"):
	a failure and a rollback are DRAWN, never listed as label: value rows.
	  · a failing check is one rich line: its state mark, its human name, since when, and the measurement as a slim threshold bar
	    (the budget a tick, the value's fill running past it) labelled inline "8.9% · budget 1%"; worst first, at most 3;
	  · a rollback is one sequence: [4.46.0] deployed → ● check failed → rolled back automatically to [4.45.0] · 12m;
	  · the provider's own words sit in a quiet excerpt card; anything else is a short sentence;
	  · one link out at the foot.
	Held and refused keep their label/value facts (coordinator: Held is the reference, unchanged).
	Why nothing existing fits: `FactList` is a card record; `FailureDetails` a section list. Reference: the film's inner boxes, its
	version chips and arrows (film4.js rollback line), the product's 8px state mark. Neutral ink; hue only on the marks and the bar.
-->
<script lang="ts">
	import type { BannerRecord, RecordCheck, RecordState } from '$lib/view-models/banner-record';
	import Chip from './Chip.svelte';
	import { TONE } from '$lib/view-models/state-tone';
	import { getRolloutEnvironmentTheme } from '$lib/environment-theme';
	import { ArrowRightOutline } from 'flowbite-svelte-icons';

	let { record }: { record: BannerRecord } = $props();

	const checks = $derived((record.checks ?? []).slice(0, 3));
	const facts = $derived(record.facts ?? []);
	const notes = $derived(record.notes ?? []);
	const seq = $derived(record.sequence ?? null);
	const MARK: Record<RecordState, string> = { failing: TONE.failed.solid, warning: TONE.stuck.solid, recovered: TONE.done.solid, pending: TONE.notreached.solid, passing: TONE.done.solid };
	const TIER_ENV: Record<string, string> = { prod: 'production' };
	const envTheme = (tier: string) => getRolloutEnvironmentTheme(null, TIER_ENV[tier] ?? tier);
	/* the bar's geometry is true (AD r7): the track spans max(value, budget), so the fill and the budget tick sit at their real proportions
	   (1840 against 500: the tick at 27%, the fill the whole track) */
	const span = (c: RecordCheck) => Math.max(1, c.figure?.ratio ?? 0);
	const fill = (c: RecordCheck) => Math.max(0.04, (c.figure?.ratio ?? 0) / span(c));
	const tick = (c: RecordCheck) => 1 / span(c);
	const breach = (c: RecordCheck) => !!c.figure && (c.figure.bad === 'above' ? c.figure.ratio > 1 : c.figure.ratio < 1);
</script>

{#snippet mark(state: RecordState)}
	<span class="br-mark" style:background={MARK[state]} aria-hidden="true"></span>
{/snippet}

<div class="br" data-banner-record>
	{#if seq}
		<!-- the rollback, drawn: what was deployed, what failed, where it went back to, when -->
		<p class="br-seq" data-record-sequence>
			<span class="br-step"><span class="br-chip br-chip--old">{seq.from}</span><span class="br-w">deployed</span></span>
			{#if seq.check}<span class="br-step"><ArrowRightOutline class="br-arrow" aria-hidden="true" />{@render mark('failing')}<span class="br-name">{seq.check}</span><span class="br-w">failed</span></span>{/if}
			<span class="br-step"><ArrowRightOutline class="br-arrow" aria-hidden="true" /><span class="br-w">rolled back to</span><span class="br-chip">{seq.to}</span>{#if seq.at}<span class="br-at">· {seq.at}</span>{/if}</span>
		</p>
	{/if}
	{#each checks as c (c.key)}
		<!-- one failing check, one line: mark · name · since, then the measurement drawn against its budget -->
		<div class="br-check" data-record-check={c.state}>
			<span class="br-seg">{@render mark(c.state)}<span class="br-name">{c.name}</span>{#if c.since}<span class="br-at">{c.since}</span>{/if}</span>
			{#if c.figure}
				<span class="br-meter">
					<span class="br-bar" role="img" aria-label="{c.figure.value}, budget {c.figure.limit}">
						<span class="br-bar-fill" style:width="{fill(c) * 100}%" style:background={breach(c) ? MARK[c.state] : 'var(--k-fg-subtle)'}></span>
						<span class="br-bar-tick" style:left="{tick(c) * 100}%"></span>
					</span>
					<span class="br-fig"><span class="br-strong">{c.figure.value}</span> <span class="br-w">· budget {c.figure.limit}</span></span>
				</span>
			{:else if c.message}
				<span class="br-msg">{c.message}</span>
			{/if}
		</div>
	{/each}
	{#if record.excerpt}
		<p class="br-excerpt" data-record-excerpt>{record.excerpt}</p>
	{/if}
	{#each notes as n (n)}
		<p class="br-note">{n}</p>
	{/each}
	{#if facts.length}
		<div class="br-box">
			{#each facts as f (f.label)}
				<div class="br-row">
					<span class="br-label">{f.label}</span>
					<span class="br-val" class:br-mono={f.mono}>{#if f.env}<Chip role="env" theme={envTheme(f.value)} label={f.value} wide />{:else}{f.value}{/if}</span>
				</div>
			{/each}
		</div>
	{/if}
	{#if record.link}
		<div class="br-foot"><a class="nav-link br-link" href={record.link.href}>{record.link.label}<span aria-hidden="true">›</span></a></div>
	{/if}
</div>

<style>
	.br {
		display: flex;
		flex-direction: column;
		gap: 10px;
		font: 400 13px/20px var(--font-sans);
		color: var(--k-fg);
	}
	.br-w,
	.br-msg,
	.br-note {
		color: var(--k-fg-muted);
	}
	.br-at {
		color: var(--k-fg-subtle);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.br-name {
		font-weight: 500;
		color: var(--k-fg);
		overflow-wrap: anywhere;
	}
	.br-strong {
		font-weight: 500;
		color: var(--k-fg);
		font-variant-numeric: tabular-nums;
	}
	.br-mark {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 9999px;
		align-self: flex-start;
		margin-top: 6px; /* centred on the FIRST line of a name that wraps */
	}
	.br-seg {
		display: inline-flex;
		align-items: baseline;
		gap: 8px;
		min-width: 0;
		flex-wrap: nowrap; /* the mark never orphans: a long name wraps inside itself (AD r7) */
	}
	.br-step {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}
	/* the rollback sequence: one line of chips, words and arrows (wraps in reading order on a phone) */
	.br-seq {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		column-gap: 8px;
		row-gap: 6px;
		margin: 0;
	}
	.br-seq :global(.br-arrow) {
		width: 14px;
		height: 14px;
		flex: none;
		color: var(--k-fg-subtle);
	}
	/* the film's version chip: mono 12, boxed, surface fill */
	.br-chip {
		display: inline-flex;
		align-items: center;
		min-height: 20px;
		padding: 1px 6px;
		border-radius: 4px;
		border: 1px solid var(--k-line);
		background: var(--k-surface);
		font: 400 12px/16px var(--font-mono);
		color: var(--k-fg);
	}
	.br-chip--old {
		color: var(--k-fg-muted);
		text-decoration: line-through;
		text-decoration-color: color-mix(in oklab, var(--k-fg-muted) 60%, transparent);
	}
	/* a failing check: the line, then its meter beside it (under it on a phone) */
	.br-check {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		column-gap: 24px;
		row-gap: 6px;
	}
	.br-meter {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}
	.br-bar {
		position: relative;
		flex: none;
		width: 96px;
		height: 6px;
		border-radius: 9999px;
		background: var(--k-line);
	}
	.br-bar-fill {
		position: absolute;
		inset: 0 auto 0 0;
		border-radius: 9999px;
	}
	.br-bar-tick {
		position: absolute;
		top: -3px;
		width: 2px;
		height: 12px;
		margin-left: -1px;
		border-radius: 1px;
		background: var(--k-fg-muted);
	}
	/* the provider's own words: a quiet excerpt card (the film's inner box, a log line's type) */
	.br-excerpt {
		margin: 0;
		padding: 8px 12px;
		border: 1px solid var(--k-line);
		border-radius: 8px;
		background: var(--k-surface);
		font: 400 12px/18px var(--font-mono);
		color: var(--k-fg-muted);
		overflow-wrap: anywhere;
	}
	.br-note {
		margin: 0;
	}
	/* held / refused: the label/value record they keep */
	.br-box {
		border: 1px solid var(--k-line);
		border-radius: 8px;
		background: var(--k-surface);
		overflow: hidden;
		display: grid;
		grid-template-columns: minmax(0, max-content) minmax(0, 1fr);
	}
	.br-row {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: baseline;
		column-gap: 16px;
		padding: 8px 12px;
	}
	.br-row + .br-row {
		border-top: 1px solid var(--k-line-subtle, var(--k-line));
	}
	.br-label {
		font-size: 12px;
		color: var(--k-fg-muted);
	}
	.br-val {
		color: var(--k-fg);
		overflow-wrap: anywhere;
	}
	.br-mono {
		font: 400 13px/20px var(--font-mono);
	}
	.br-foot {
		display: flex;
		margin-top: -4px;
	}
	.br-link {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
		min-height: 32px;
	}
	@container (max-width: 639px) {
		.br-link {
			min-height: 44px;
		}
		/* the meter: the bar on its own full-width line, the label one line under it (AD r7) */
		.br-meter {
			padding-left: 16px;
			flex-basis: 100%;
			flex-direction: column;
			align-items: stretch;
			gap: 6px;
		}
		.br-bar {
			width: 100%;
		}
		.br-fig {
			white-space: nowrap;
		}
		/* the rollback as steps: one per line, each later one starting with its arrow (AD r7: no dangling arrows) */
		.br-seq {
			flex-direction: column;
			align-items: flex-start;
			row-gap: 6px;
		}
		.br-row {
			grid-template-columns: minmax(0, 1fr);
			grid-column: 1 / -1;
		}
		.br-box {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
