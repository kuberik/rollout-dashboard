<svelte:options runes={true} />

<script lang="ts">
	/**
	 * APP LINE: one app as ONE line in a list (round 7, ?opt=f1|f2|f3; Luka 2026-12-03: "held things shouldn't be the same size / style as
	 * the things actually moving / failing"). Role: the quiet size between a card (AppTile `card` / `lead`) and the calm row (AppTile `row`):
	 *   held  mark · app · build → place · "Held by <cause>" · how long        (no strip, no box: a held app is not moving)
	 *   fail  app · check and what it says · how long · the strip · Roll back  (f2's other failing apps, f3's rows inside the Failing card)
	 * Hue lives only on the 8px mark (held) or the strip's place mark (fail); every word is neutral ink (FILM-BAR §5, no coloured text).
	 * The cells are direct children of the <li> so the parent list can line them up with `grid-template-columns: subgrid` (Apps.svelte),
	 * the at-rest list's own pattern. Why not AppTile: its sizes are boxed cards or the calm row (name · strip · build); neither has a
	 * cause or failure column. Borrows the at-rest row's 40px height and hairline, and HoldKindMark for the kind of hold.
	 */
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import PromotionLane from '$lib/components/PromotionLane.svelte';
	import CauseText from '$lib/components/CauseText.svelte';
	import HoldKindMark from '../HoldKindMark.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import { UndoOutline } from 'flowbite-svelte-icons';
	import type { Lane, LaneNode } from '$lib/view-models/promotion-lanes';
	import type { CardWord } from '../AppCard.svelte';
	import type { TileLine, TileFailure, TileAction } from './AppTile.svelte';
	import { toneSolid } from '$lib/view-models/state-tone';
	import { keyOfWord } from './apps-index';

	let {
		kind,
		app,
		href,
		word,
		line = null,
		failure = null,
		action = null,
		age = null,
		lane = null,
		hrefFor = undefined,
		recovered = undefined,
		rolledBack = undefined,
		showCheck = true
	}: {
		kind: 'held' | 'fail';
		app: string;
		href: string;
		word: CardWord;
		line?: TileLine | null;
		failure?: TileFailure | null;
		action?: TileAction | null;
		/** how long it has been in this state, compact ("2h") */
		age?: string | null;
		lane?: Lane | null;
		hrefFor?: (n: LaneNode) => string;
		recovered?: (n: LaneNode) => boolean;
		rolledBack?: (n: LaneNode) => boolean;
		/** (fail) false when every failing app fails the same check: the list's header names it once (AD r7 R7-AD-4) */
		showCheck?: boolean;
	} = $props();

	const rb = $derived(keyOfWord(word.word) === 'rolledBack');
	/* a rolled-back app is settled: its mark is the hollow ring (a shape, not a second hue); a hold is the filled mark */
	const solid = $derived(toneSolid(word.state));
	const failSolid = toneSolid('failed');
	const check = $derived(failure?.check ? (failure.check.startsWith(app + '-') ? failure.check.slice(app.length + 1) : failure.check) : null);
	const label = $derived(`${app}: ${word.word}`);
</script>

{#if kind === 'held'}
	<li class="apl apl-held tap-zone" data-app-card={app} data-app-word={word.word} data-apt-kind="held-line">
		<span class="apl-id">
			<span class="apl-mark-badge" aria-hidden="true" data-apl-mark={rb ? 'rolled-back' : word.state}><WaveMark mark={waveMark([{ state: rb ? 'rolledBack' : (word.state as 'held' | 'paused' | 'approval') }])} /></span>
			<AppGlyph name={app} size={20} />
			<a class="apl-name tap-link" {href} aria-label={label} data-app-link={app}>{app}</a>
		</span>
		<!-- AD r7 R7-AD-3: one shape for every held row, a rollback included: [struck build] build → place -->
		<span class="apl-move" data-apl-move>
			{#if line?.struck}<span class="apl-build apl-struck">{line.struck}</span>{/if}
			{#if line?.build}<span class="apl-build">{line.build}</span>{/if}
			{#if line?.where}<span class="apl-arrow" aria-hidden="true">→</span><span>{line.where}</span>{/if}
		</span>
		<!-- the cause always starts after one 14px kind slot (a window, a provider, a check; a rollback's undo), so every cause starts at one x -->
		<span class="apl-cause" data-apl-cause data-hold-kind={line?.causeKind ?? undefined}>
			<span class="apl-kind">{#if rb}<UndoOutline class="h-3.5 w-3.5" aria-hidden="true" />{:else if line?.causeKind}<HoldKindMark kind={line.causeKind} />{/if}</span>{word.word}{#if line?.cause?.length}{' '}<CauseText parts={line.cause} />{/if}
		</span>
		<span class="apl-age" data-apl-age>{age ?? ''}</span>
	</li>
{:else}
	<li class="apl apl-fail tap-zone" data-app-card={app} data-app-word={word.word} data-apt-kind="fail-line">
		<span class="apl-id">
			<!-- AD r7 R7-AD-1: the failing app's own mark, in the held mark's slot (a recovered failure is the hollow ring) -->
			<span class="apl-mark-badge" aria-hidden="true" data-apl-mark="failed"><WaveMark mark={waveMark([{ state: 'failed', recovered: !!word.recovered }])} /></span>
			<AppGlyph name={app} size={20} />
			<a class="apl-name tap-link" {href} aria-label={label} data-app-link={app}>{app}</a>
			{#if word.word !== 'Failing'}<span class="apl-word" data-app-card-word>{word.word}</span>{/if}
		</span>
		<span class="apl-msg" data-apt-failure>{failure?.message ?? ''}{#if age}<span class="apl-age-inline">{` · for ${age}`}</span>{/if}</span>
		<span class="apl-check" title={failure?.check ?? undefined}>{showCheck && check ? check : ''}</span>
		<span class="apl-age" data-apl-age>{age ? `for ${age}` : ''}</span>
		<span class="apl-strip" data-apt-strip>{#if lane && hrefFor}<PromotionLane {lane} {hrefFor} sites film {recovered} {rolledBack} />{/if}</span>
		<span class="apl-act">{#if action}<a href={action.href} class="btn btn-sm {action.primary ? 'btn-primary' : 'btn-secondary'}" data-action="rollback" data-primary={action.primary ? '' : undefined}><UndoOutline class="h-4 w-4" aria-hidden="true" />{action.label}</a>{/if}</span>
	</li>
{/if}

<style>
	.apl { list-style: none; min-width: 0; display: grid; align-items: center; column-gap: 24px; min-height: 40px; padding: 4px 16px; border-radius: 8px; font-size: 12px; line-height: 20px; color: var(--k-fg-muted); }
	.apl:hover { background: color-mix(in oklab, var(--k-subtle) 70%, transparent); }
	.apl-held { grid-template-columns: max-content max-content max-content minmax(0, 1fr); }
	.apl-fail { grid-template-columns: max-content max-content max-content max-content minmax(240px, 1fr) max-content; min-height: 56px; padding: 8px 16px; }
	.apl-id { display: flex; align-items: center; gap: 12px; min-width: 0; }
	.apl-name { font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); text-decoration: none; overflow-wrap: anywhere; }
	.apl-word { font-size: 12px; font-weight: 500; color: var(--k-fg-muted); }
	.apl-mark-badge { display: inline-flex; flex: none; width: 16px; height: 16px; }
	.apl-mark { flex: none; width: 8px; height: 8px; border-radius: 9999px; background: var(--apl-mark); }
	.apl-ring { background: transparent; box-shadow: inset 0 0 0 1.5px var(--apl-mark); }
	.apl-move { display: inline-flex; align-items: baseline; gap: 6px; white-space: nowrap; }
	.apl-build { font-family: var(--font-mono); font-size: 12px; color: var(--k-fg); font-variant-numeric: tabular-nums; }
	.apl-struck { color: var(--k-fg-subtle); text-decoration: line-through; }
	.apl-arrow { color: var(--k-fg-subtle); }
	.apl-cause { display: inline-flex; align-items: center; color: var(--k-fg); font-size: 13px; min-width: 0; }
	.apl-kind { display: inline-flex; align-items: center; width: 18px; flex: none; color: var(--k-fg-muted); }
	.apl-kind :global(.hkm) { margin-right: 0; }
	.apl-age { font-size: 12px; color: var(--k-fg-subtle); text-align: left; font-variant-numeric: tabular-nums; white-space: nowrap; }
		.apl-msg { color: var(--k-fg); font-size: 14px; }
	.apl-check { font-family: var(--font-mono); font-size: 12px; color: var(--k-fg-muted); white-space: nowrap; }
	.apl-age-inline { display: none; color: var(--k-fg-subtle); font-size: 12px; }
	.apl-strip { position: relative; z-index: 1; min-width: 0; }
	.apl-strip :global(.env-word), .apl-strip :global(.env-word-slot) { display: none; }
	/* ?opt=wavemark: the strip drops its words, so the node's count ("1 of 3") rides beside its one mark, as on a phone */
	.apl-strip :global(.env-count-phone) { display: inline-flex; }
	.apl-strip :global(.env-count-phone .env-word) { display: inline; }
	.apl-strip :global(.env-row) { justify-content: flex-start; --env-gap: 16px; column-gap: 16px; }
	.apl-strip :global(.env-cell--flow + .env-cell--flow::before) { display: block; background-color: var(--k-line-strong); }
	.apl-act { position: relative; z-index: 1; display: flex; justify-content: flex-end; }
	.apl-act .btn { gap: 8px; }
	@media (max-width: 639.98px) {
		.apl { padding: 8px 4px; row-gap: 4px; }
		/* phone: mark · app …… age / build → place / the cause (a 390 line holds only one of the two) */
		.apl-held { grid-template-columns: minmax(0, 1fr) auto; }
		.apl-held .apl-id { grid-column: 1; grid-row: 1; }
		.apl-held .apl-age { grid-column: 2; grid-row: 1; }
		.apl-held .apl-move { grid-column: 1 / -1; grid-row: 2; padding-left: 52px; }
		.apl-held .apl-cause { grid-column: 1 / -1; grid-row: 3; padding-left: 52px; }
		.apl-fail { grid-template-columns: minmax(0, 1fr) auto; row-gap: 8px; column-gap: 12px; }
		/* phone: mark · name · Roll back / what fails · for how long / the check / the strip on its own full row (never beside the button) */
		.apl-fail .apl-act { grid-column: 2; grid-row: 1; }
		.apl-fail .apl-msg { grid-column: 1 / -1; grid-row: 2; padding-left: 52px; }
		.apl-fail .apl-check { grid-column: 1 / -1; grid-row: 3; padding-left: 52px; white-space: normal; overflow-wrap: anywhere; }
		.apl-fail .apl-check:empty { display: none; }
		.apl-fail .apl-age { display: none; }
		.apl-fail .apl-strip { grid-column: 1 / -1; grid-row: 4; padding-left: 52px; }
		.apl-fail .apl-strip :global(.env-row) { justify-content: flex-start; }
		.apl-fail .apl-age-inline { display: inline; }
		.apl-fail .apl-strip { grid-column: 1 / -1; grid-row: 3; padding-left: 32px; }
		.apl-fail .apl-strip :global(.env-row) { justify-content: flex-start; }
		.apl-act .btn { min-height: 44px; }
		.apl-strip :global(.env-box--link) { position: relative; }
		.apl-strip :global(.env-box--link)::after { content: ''; position: absolute; inset: -9px -2px; z-index: 1; }
	}
</style>
