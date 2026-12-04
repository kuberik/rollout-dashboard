<svelte:options runes={true} />

<!--
	BANNER v2 DETAILS, OPENED (Luka 2026-12-04 14:28: "details section that is expanded could be styled / designed way better").

	Role: the record behind a banner's Details: the checks behind the statement, a few label/value facts and one way out. It is the
	banner's inner panel, so it lives inside `Banner` and nowhere else. Why nothing existing fits: `FactList` is the 10px uppercase
	card record and `FailureDetails` is a page-section list; neither is an inset panel inside a tinted field. Reference: the film's
	inner row boxes (a surface box, radius 8, hairline rows) and the Gates tab's record rows (label column, value column).

	Two takes behind `?details=a|b` (coordinator 2026-12-04):
	  a  RECORD: one inset box, hairline rows. A check row: mark · human name · "8.9% · budget 1%" (or the provider's line) · since.
	     Facts below as label | value rows. The way out at the foot.
	  b  GAUGE: each check is its own small box with a tiny threshold bar (value against its budget, the budget a tick) beside the
	     figure; facts as one quiet label/value line; the way out at the foot.
	Neutral ink everywhere; hue only on the 8px mark and the bar's fill (FILM-BAR §5a).
-->
<script lang="ts">
	import type { BannerRecord, RecordCheck, RecordState } from '$lib/view-models/banner-record';
	import Chip from './Chip.svelte';
	import { TONE } from '$lib/view-models/state-tone';
	import { getRolloutEnvironmentTheme } from '$lib/environment-theme';

	/* `named`: the names the collapsed facts row already prints; such a check's row shows its result under a label, not its name again (AD r5: each fact once) */
	/* `phoneHidden`: of those, the names the phone's facts row drops (a long check name): on the phone the record names them itself (AD r6: exactly once at every width) */
	let { record, variant = 'a', named = [], phoneHidden = [] }: { record: BannerRecord; variant?: 'a' | 'b'; named?: string[]; phoneHidden?: string[] } = $props();
	const once = (c: RecordCheck) => named.includes(c.name);

	const checks = $derived(record.checks ?? []);
	const facts = $derived(record.facts ?? []);
	/* the solids come from the one state table (state-tone.ts); a recovered CHECK is passing again, so it takes the done green */
	const MARK: Record<RecordState, string> = { failing: TONE.failed.solid, warning: TONE.stuck.solid, recovered: TONE.done.solid, pending: TONE.notreached.solid, passing: TONE.done.solid };
	const TIER_ENV: Record<string, string> = { prod: 'production' };
	const envTheme = (tier: string) => getRolloutEnvironmentTheme(null, TIER_ENV[tier] ?? tier);
	/* the bar: the budget sits at 2/3 of the track, so a value up to 1.5x the budget fits and a breach reads as running past the tick */
	const TICK = 2 / 3;
	const fill = (c: RecordCheck) => Math.max(0.04, Math.min(1, (c.figure?.ratio ?? 0) * TICK));
</script>

{#snippet mark(state: RecordState)}
	<span class="br-mark" style:background={MARK[state]} aria-hidden="true"></span>
{/snippet}

{#snippet factValue(f: { value: string; mono?: boolean; env?: boolean })}
	{#if f.env}<Chip role="env" theme={envTheme(f.value)} label={f.value} wide />{:else}<span class="br-val" class:br-mono={f.mono}>{f.value}</span>{/if}
{/snippet}

{#snippet foot()}
	{#if record.link}
		<div class="br-foot"><a class="nav-link br-link" href={record.link.href}>{record.link.label}<span aria-hidden="true">›</span></a></div>
	{/if}
{/snippet}

{#if variant === 'b'}
	<div class="br br--b" data-banner-record="b">
		{#each checks as c (c.key)}
			<div class="br-gauge" data-record-check={c.state}>
				<div class="br-gl1">
					{@render mark(c.state)}
					{#if once(c)}<span class="br-word">{c.figure ? 'Measured' : 'Result'}</span>{:else}<span class="br-name">{c.name}</span>{/if}
					{#if c.since}<span class="br-since">{c.since}</span>{/if}
				</div>
				<div class="br-gl2">
					{#if c.figure}
						<span class="br-bar" role="img" aria-label="{c.figure.value}, budget {c.figure.limit}">
							<span class="br-bar-fill" style:width="{fill(c) * 100}%" style:background={MARK[c.state]}></span>
							<span class="br-bar-tick" style:left="{TICK * 100}%"></span>
						</span>
						<span class="br-fig"><span class="br-strong">{c.figure.value}</span> <span class="br-muted">· budget {c.figure.limit}</span></span>
					{:else if c.message}
						<span class="br-msg">{c.message}</span>
					{/if}
				</div>
			</div>
		{/each}
		{#if facts.length}
			<dl class="br-inline">
				{#each facts as f (f.label)}
					<div class="br-pair"><dt>{f.label}</dt><dd>{@render factValue(f)}</dd></div>
				{/each}
			</dl>
		{/if}
		{@render foot()}
	</div>
{:else}
	<div class="br br--a" data-banner-record="a">
		<div class="br-box" class:br-box--checks={checks.length > 0}>
			{#each checks as c (c.key)}
				<div class="br-row br-row--check" data-record-check={c.state}>
					<span class="br-c1">{@render mark(c.state)}{#if once(c)}<span class="br-label br-label--check" class:br-desk={phoneHidden.includes(c.name)}>{c.figure ? 'Measured' : 'Result'}</span>{#if phoneHidden.includes(c.name)}<span class="br-name br-phone">{c.name}</span>{/if}{:else}<span class="br-name">{c.name}</span>{/if}</span>
					<span class="br-c2">
						<!-- one value colour per list (AD r6): a labelled result is a value (fg); muted only for name-then-result rows -->
						{#if c.figure}<span class="br-strong">{c.figure.value}</span> <span class="br-muted">· budget {c.figure.limit}</span>{:else if c.message}<span class={once(c) ? 'br-val' : 'br-msg'}>{c.message}</span>{:else}<span class="br-muted">{c.word}</span>{/if}
					</span>
					<span class="br-c3">{c.since ?? ''}</span>
				</div>
			{/each}
			{#each facts as f (f.label)}
				<div class="br-row br-row--fact">
					<span class="br-c1 br-label">{f.label}</span>
					<span class="br-c2 br-c2--span">{@render factValue(f)}</span>
				</div>
			{/each}
		</div>
		{@render foot()}
	</div>
{/if}

<style>
	.br {
		display: flex;
		flex-direction: column;
		gap: 8px;
		font: 400 13px/20px var(--font-sans);
		color: var(--k-fg);
	}
	/* a: the film's inner box: a surface inset in the tinted field, radius 8, hairline rows */
	.br-box {
		border: 1px solid var(--k-line);
		border-radius: 8px;
		background: var(--k-surface);
		overflow: hidden;
		display: grid;
		grid-template-columns: minmax(0, max-content) minmax(0, 1fr) auto;
	}
	.br-row {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: baseline;
		column-gap: 16px;
		padding: 8px 12px;
		min-height: 36px;
	}
	.br-row + .br-row {
		border-top: 1px solid var(--k-line-subtle, var(--k-line));
	}
	.br-c1 {
		display: inline-flex;
		align-items: baseline;
		gap: 8px;
		min-width: 0;
	}
	.br-c2 {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.br-c2--span {
		grid-column: 2 / -1;
	}
	.br-c3 {
		color: var(--k-fg-subtle);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		text-align: right;
	}
	.br-mark {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 9999px;
		transform: translateY(-1px);
	}
	.br-name {
		font-weight: 500;
		color: var(--k-fg);
		overflow-wrap: anywhere;
	}
	.br-label {
		font-size: 12px;
		color: var(--k-fg-muted);
	}
	/* with check rows, a fact's label starts on the check names' text (past the 8px mark + 8 gap); without, no empty gutter */
	.br-box--checks .br-row--fact .br-label {
		padding-left: 16px;
	}
	.br-label--check {
		padding-left: 0;
	}
	.br-phone {
		display: none;
	}
	.br-strong {
		font-weight: 500;
		color: var(--k-fg);
		font-variant-numeric: tabular-nums;
	}
	.br-muted,
	.br-msg {
		color: var(--k-fg-muted);
	}
	.br-val {
		color: var(--k-fg);
		overflow-wrap: anywhere;
	}
	.br-mono {
		font: 400 13px/20px var(--font-mono);
	}
	/* the way out sits on the record's text edge, close under the box (AD r5: not stranded at the far right) */
	.br-foot {
		display: flex;
		margin-top: -4px;
		padding-left: 12px;
	}
	.br-link {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
		min-height: 32px;
	}
	/* b: each check its own small box; a 72px bar with the budget as a tick */
	.br--b {
		gap: 8px;
	}
	.br-gauge {
		border: 1px solid var(--k-line);
		border-radius: 8px;
		background: var(--k-surface);
		padding: 8px 12px;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.br-gl1 {
		display: flex;
		align-items: baseline;
		gap: 8px;
		min-width: 0;
	}
	.br-gl1 .br-name {
		flex: 0 1 auto;
		min-width: 0;
	}
	.br-word {
		font-size: 12px;
		color: var(--k-fg-muted);
	}
	.br-since {
		margin-left: auto;
		color: var(--k-fg-subtle);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.br-gl2 {
		display: flex;
		align-items: center;
		gap: 12px;
		padding-left: 16px;
		min-width: 0;
	}
	.br-bar {
		position: relative;
		flex: none;
		width: 72px;
		height: 6px;
		border-radius: 9999px;
		background: var(--k-line);
		overflow: visible;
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
	.br-fig,
	.br-msg {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.br-inline {
		display: flex;
		flex-wrap: wrap;
		column-gap: 20px;
		row-gap: 4px;
		margin: 0;
		padding: 0 2px;
	}
	.br-pair {
		display: inline-flex;
		align-items: baseline;
		gap: 8px;
		min-width: 0;
	}
	.br-pair dt {
		font-size: 12px;
		color: var(--k-fg-muted);
	}
	.br-pair dd {
		margin: 0;
		min-width: 0;
	}
	/* phone: one column per row; the since moves under the name's line end */
	@container (max-width: 639px) {
		.br-link {
			min-height: 44px;
		}
		.br-desk {
			display: none;
		}
		.br-phone {
			display: inline;
		}
		.br-box {
			grid-template-columns: minmax(0, 1fr) auto;
		}
		.br-row--check .br-c2 {
			grid-column: 1 / -1;
			grid-row: 2;
			padding-left: 16px;
		}
		.br-row--fact {
			grid-template-columns: minmax(0, 1fr);
			row-gap: 0;
		}
		.br-row--fact .br-c2--span {
			grid-column: 1 / -1;
		}
		.br-box--checks .br-row--fact .br-c2--span {
			padding-left: 16px;
		}
		.br-row--fact .br-label {
			grid-column: 1 / -1;
		}
	}
</style>
