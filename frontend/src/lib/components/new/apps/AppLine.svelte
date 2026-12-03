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
		rolledBack = undefined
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
	} = $props();

	const rb = $derived(keyOfWord(word.word) === 'rolledBack');
	/* a rolled-back app is settled: its mark is the hollow ring (a shape, not a second hue); a hold is the filled mark */
	const solid = $derived(toneSolid(word.state));
	const check = $derived(failure?.check ? (failure.check.startsWith(app + '-') ? failure.check.slice(app.length + 1) : failure.check) : null);
	const label = $derived(`${app}: ${word.word}`);
</script>

{#if kind === 'held'}
	<li class="apl apl-held tap-zone" data-app-card={app} data-app-word={word.word} data-apt-kind="held-line">
		<span class="apl-id">
			<span class="apl-mark" class:apl-ring={rb} style="--apl-mark: {solid}" aria-hidden="true" data-apl-mark={rb ? 'rolled-back' : word.state}></span>
			<AppGlyph name={app} size={20} />
			<a class="apl-name tap-link" {href} aria-label={label} data-app-link={app}>{app}</a>
		</span>
		<span class="apl-move" data-apl-move>
			{#if line?.struck}<span class="apl-build apl-struck">{line.struck}</span><span class="apl-arrow" aria-hidden="true">→</span>{/if}
			{#if line?.build}<span class="apl-build">{line.build}</span>{/if}
			{#if line?.where}{#if line.struck}<span>in {line.where}</span>{:else}<span class="apl-arrow" aria-hidden="true">→</span><span>{line.where}</span>{/if}{/if}
		</span>
		<span class="apl-cause" data-apl-cause data-hold-kind={line?.causeKind ?? undefined}>
			{#if line?.causeKind}<HoldKindMark kind={line.causeKind} />{/if}{word.word}{#if line?.cause?.length}{' '}<CauseText parts={line.cause} />{/if}
		</span>
		<span class="apl-age" data-apl-age>{age ?? ''}</span>
	</li>
{:else}
	<li class="apl apl-fail tap-zone" data-app-card={app} data-app-word={word.word} data-apt-kind="fail-line">
		<span class="apl-id">
			<AppGlyph name={app} size={20} />
			<a class="apl-name tap-link" {href} aria-label={label} data-app-link={app}>{app}</a>
			{#if word.word !== 'Failing'}<span class="apl-word" data-app-card-word>{word.word}</span>{/if}
		</span>
		<span class="apl-evidence" data-apt-failure>
			{#if failure?.message}<span class="apl-msg">{failure.message}{#if age}<span class="apl-age-inline">{` · for ${age}`}</span>{/if}</span>{/if}
			{#if check}<span class="apl-check" title={failure?.check ?? undefined}>{check}</span>{/if}
		</span>
		<span class="apl-age" data-apl-age>{age ? `for ${age}` : ''}</span>
		<span class="apl-strip" data-apt-strip>{#if lane && hrefFor}<PromotionLane {lane} {hrefFor} sites film {recovered} {rolledBack} />{/if}</span>
		<span class="apl-act">{#if action}<a href={action.href} class="btn btn-sm {action.primary ? 'btn-primary' : 'btn-secondary'}" data-action="rollback" data-primary={action.primary ? '' : undefined}><UndoOutline class="h-4 w-4" aria-hidden="true" />{action.label}</a>{/if}</span>
	</li>
{/if}

<style>
	.apl { list-style: none; min-width: 0; display: grid; align-items: center; column-gap: 24px; min-height: 40px; padding: 4px 12px; border-radius: 8px; font-size: 13px; line-height: 20px; color: var(--k-fg-muted); }
	.apl:hover { background: color-mix(in oklab, var(--k-subtle) 70%, transparent); }
	.apl-held { grid-template-columns: max-content max-content minmax(0, 1fr) max-content; }
	.apl-fail { grid-template-columns: max-content minmax(0, max-content) max-content minmax(240px, 1fr) max-content; min-height: 56px; padding: 8px 12px; }
	.apl-id { display: flex; align-items: center; gap: 12px; min-width: 0; }
	.apl-name { font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); text-decoration: none; overflow-wrap: anywhere; }
	.apl-word { font-size: 12px; font-weight: 500; color: var(--k-fg-muted); }
	.apl-mark { flex: none; width: 8px; height: 8px; border-radius: 9999px; background: var(--apl-mark); }
	.apl-ring { background: transparent; box-shadow: inset 0 0 0 1.5px var(--apl-mark); }
	.apl-move { display: inline-flex; align-items: baseline; gap: 6px; white-space: nowrap; }
	.apl-build { font-family: var(--font-mono); font-size: 12px; color: var(--k-fg); font-variant-numeric: tabular-nums; }
	.apl-struck { color: var(--k-fg-subtle); text-decoration: line-through; }
	.apl-arrow { color: var(--k-fg-subtle); }
	.apl-cause { color: var(--k-fg); min-width: 0; }
	.apl-age { font-size: 12px; color: var(--k-fg-subtle); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
	.apl-evidence { display: flex; align-items: baseline; flex-wrap: wrap; column-gap: 12px; min-width: 0; }
	.apl-msg { color: var(--k-fg); font-size: 14px; }
	.apl-check { font-family: var(--font-mono); font-size: 12px; color: var(--k-fg-muted); overflow-wrap: anywhere; }
	.apl-age-inline { display: none; color: var(--k-fg-subtle); font-size: 12px; }
	.apl-strip { position: relative; z-index: 1; min-width: 0; }
	.apl-strip :global(.env-word), .apl-strip :global(.env-word-slot) { display: none; }
	.apl-strip :global(.env-row) { justify-content: flex-end; --env-gap: 16px; column-gap: 16px; }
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
		/* phone: name · Roll back / what fails · for how long, then the check / the strip on its own full row (never wrapped beside the button) */
		.apl-fail .apl-act { grid-column: 2; grid-row: 1; }
		.apl-fail .apl-evidence { grid-column: 1 / -1; grid-row: 2; padding-left: 32px; flex-direction: column; }
		.apl-fail .apl-age { display: none; }
		.apl-fail .apl-age-inline { display: inline; }
		.apl-fail .apl-strip { grid-column: 1 / -1; grid-row: 3; padding-left: 32px; }
		.apl-fail .apl-strip :global(.env-row) { justify-content: flex-start; }
		.apl-act .btn { min-height: 44px; }
		.apl-strip :global(.env-box--link) { position: relative; }
		.apl-strip :global(.env-box--link)::after { content: ''; position: absolute; inset: -9px -2px; z-index: 1; }
	}
</style>
