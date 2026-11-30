<svelte:options runes={true} />

<script lang="ts">
	/**
	 * A STRAND ROW (r39 kit parts/row.js `row()` / `restRow()`): one rollout (or one healthy place) in the "All rollouts" list card.
	 *
	 * ROLE: the page's list row — mark · name + joined tier chip · step strand · sentence · age — columns at the same x in every row of
	 * a card. Reference: the r39 kit's `.lr` (ported from r35 rollouts-kit, signed on r38 Rollouts G). WHY NOT RolloutLine / RolloutRow:
	 * those carry a build track and an action slot and open in place; this row's whole body is ONE link and nothing in it is a second
	 * action (the actions live on the Attention cards above), so the strand can sit in a fixed 120px track instead of competing with a button.
	 * ACTIVE rows are 48px (mark + state hue + MiniPipeline `neutral`, the mark carries the hue), QUIET rows (At rest) are 40px: no mark, no
	 * chip colour, the name muted, a repeat of the previous app's name dimmed, the place as plain 12px text, the build in the code face.
	 * PHONE (< 600px of the card): name · age on line 1, the sentence on line 2, the strand on line 3 (every row keeps its strand; a dense row has none).
	 * SHIP LANE (2026-11-30, /rollouts without Attention cards): a failing row prints its check in the code face and may carry ONE quiet action
	 * (`row.act`: Roll back, or Retry once its checks recovered) as a small secondary button in its own track before the age. With a fine pointer it
	 * shows on row hover / focus only (opacity, so nothing moves); on touch it is always drawn, beside the strand on line 3. The sentence and the
	 * name never truncate (film rule: never cut a reason or a title); they wrap.
	 */
	import StatusMark from '$lib/components/StatusMark.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import MiniPipeline from './MiniPipeline.svelte';
	import { truthAttrs } from './data';
	import { envTheme, markRecoveredOf } from './rollout-view';
	import type { StrandRow, RestRow } from './rollouts-page';
	import { atoms } from '$lib/components/atoms/atoms-context';
	import CauseText from '$lib/components/CauseText.svelte';
	import LeadBar from '$lib/components/atoms/LeadBar.svelte';
	import { UndoOutline, PlaySolid } from 'flowbite-svelte-icons';

	let { row = null, rest = null, dense = false }: { row?: StrandRow | null; rest?: RestRow | null; /** the quiet flow (Changes' At rest): no mark / drawing tracks, the age auto-wide */ dense?: boolean } = $props();
	const href = $derived(row?.href ?? rest?.href ?? '#');
	/* r42 atoms (opt-in, /design/atoms): the progress pie + its words, and the landed change's lead bar */
	const AT = atoms();
	const pg = $derived(row && row.mark === 'checking' && AT.progress ? (AT.progress.get(href.split('/').filter(Boolean).slice(2, 4).join('/')) ?? null) : null);
	const name = $derived(row?.app ?? rest?.app ?? '');
	/* the env chip's own label form: "prod-us-east-2", a folded set "5 prod regions"; Chip splits it into the tinted tier + neutral place halves */
	const chip = $derived(!row ? '' : !row.place ? row.tier : /^\d+ regions?$/.test(row.place) ? row.place.replace(/ (regions?)$/, ` ${row.tier} $1`) : `${row.tier}-${row.place}`);
</script>

<li class="lr tap-zone" class:q={!!rest} class:ha={!!row?.act} class:dn={dense} class:hl={!!rest && rest.lead !== undefined} data-key={row?.key ?? rest?.key} {...dense ? {} : { "data-truth-kind": row ? "rollout" : "rest", "data-truth-app": name, "data-truth-href": href, "data-truth-group": row?.row.group ?? "rest", ...(row ? truthAttrs(row.row) : { "data-truth-state": "healthy" }) }}>
	<div class="lr-in">
		<span class="lr-mk">{#if row}<StatusMark state={row.mark} recovered={markRecoveredOf(row.row)} progress={pg?.fraction ?? null} />{/if}</span>
		<div class="lr-id">
			<a {href} class="tap-link lr-nm" class:rep={rest?.rep} aria-label={row ? `${name} in ${row.place ?? row.tier}` : `${name} ${rest?.place}`}>{name}</a>
			{#if row}<Chip role="env" theme={envTheme(row.tier)} label={chip} wide />
			{:else if rest?.place}<span class="lr-pl t-meta">{rest.place}</span>{/if}
		</div>
		<span class="lr-dr">{#if row}<MiniPipeline nodes={row.nodes} neutral label="{name} steps" />{:else if rest?.nodes?.length}<MiniPipeline nodes={rest.nodes} neutral label="{name} steps" />{/if}</span>
		<p class="lr-sn" class:wrap={!!row?.row.alsoApproval}>
			{#if row}<span class="lr-ld" data-state-word><CauseText parts={row.lead} /></span>{#if row.check}<span class="lr-ck">{row.check}:</span>{/if}{#if pg?.words && !row.row.stillChecking}{" "}<span class="lr-left t-meta tabular-nums">{pg.words}</span>{" "}{/if}{row.rest}{:else if rest}{#if rest.codeFirst && rest.code}<span class="lr-code first t-code-sm">{rest.code}</span>{/if}{rest.sentence}{#if !rest.codeFirst && rest.code}<span class="lr-code t-code-sm">{rest.code}</span>{/if}{/if}
		</p>
		{#if rest && rest.lead !== undefined}<span class="lr-ldw t-meta" title={rest.lead ? `${rest.lead.total} to prod` : undefined}>{#if rest.lead}<LeadBar hops={rest.lead.hops} origin={rest.lead.origin} scaleMs={rest.lead.scale} width={72} /><span class="lr-lead-t tabular-nums">{rest.lead.total}<span class="lr-tp">to prod</span></span>{/if}</span>{/if}
		{#if row?.act}
			{@const Icon = row.act.key === 'retry' ? PlaySolid : UndoOutline}
			<span class="lr-act" data-row-act={row.act.key}>
				{#if row.act.href}<a class="btn btn-secondary btn-sm" href={row.act.href} aria-label="{row.act.label} {name}"><Icon class="h-4 w-4" aria-hidden="true" />{row.act.label}</a>
				{:else}<button type="button" class="btn btn-secondary btn-sm" disabled title={row.act.title} aria-label="{row.act.label} {name}"><Icon class="h-4 w-4" aria-hidden="true" />{row.act.label}</button>{/if}
			</span>
		{/if}
		<span class="lr-age t-meta">{row?.age ?? rest?.age ?? ''}</span>
	</div>
</li>

<style>
	/* the landed change's lead bar: its own track, so the sentence keeps its room; "to prod" is spelt where the row is wide (and in the tooltip) */
	.lr-ldw { display: flex; align-items: center; gap: 8px; width: 9rem; }
	.lr-lead-t { color: var(--k-fg-muted); white-space: nowrap; }
	.lr-tp { display: none; margin-left: 0.3em; }
	.lr.dn.hl .lr-in { grid-template-columns: minmax(96px, 150px) minmax(0, 1fr) 9rem auto; }
	@media (min-width: 1700px) { .lr-tp { display: inline; } .lr-ldw { width: 12rem; } .lr.dn.hl .lr-in { grid-template-columns: minmax(96px, 200px) minmax(0, 1fr) 12rem auto; } }
	.lr-left { color: var(--k-fg-subtle); margin-right: 8px; margin-left: -2px; }
	.lr { position: relative; padding: 0 16px; min-width: 0; }
	.lr:hover { background: var(--k-hover); }
	.lr-in { display: grid; grid-template-columns: 16px minmax(13rem, 15rem) var(--lr-strand, 120px) minmax(0, 1fr) 2.5rem; column-gap: 16px; align-items: center; min-height: 48px; padding: 8px 0; border-top: 1px solid var(--k-line-subtle); box-sizing: border-box; }
	:global(.lr:first-child) .lr-in { border-top: 0; }
	.lr-mk { display: grid; place-items: center; width: 16px; }
	.lr-id { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }
	.lr-nm { font-size: 14px; line-height: 20px; font-weight: 600; letter-spacing: -0.004em; color: var(--k-fg); min-width: 0; max-width: 100%; overflow-wrap: anywhere; flex-shrink: 0; }
	.lr-nm:hover { text-decoration: underline; }
	.lr-pl { color: var(--k-fg-subtle); white-space: nowrap; }
	.lr-dr { display: flex; align-items: center; justify-self: start; min-width: 0; }
	.lr-sn { font-size: 14px; line-height: 20px; color: var(--k-fg-muted); min-width: 0; margin: 0; overflow-wrap: anywhere; }
	/* a failing row's check, written as the banner writes it ("<check>: <message>"), between the state word and its message */
	.lr-ck { color: var(--k-fg); margin-right: 4px; }
	/* the one quiet action of a failing row. With a fine pointer it takes no width at rest: it is laid over the end of the sentence and the age,
	   on the row's hover surface, and shows on row hover / focus (opacity only: nothing moves). On touch it is always drawn in its own track. */
	.lr-act { display: flex; justify-content: flex-end; position: relative; }
	.lr-act .btn { gap: 6px; position: relative; }
	/* a 44px hit area around the 32px button (the row is 48px+, so it never reaches a neighbour) */
	.lr-act .btn::after { content: ''; position: absolute; inset: -6px -2px; }
	@media (hover: hover) and (pointer: fine) {
		@container (min-width: 881px) {
			.lr.ha:not(.dn) .lr-mk { grid-column: 1; grid-row: 1; }
			.lr.ha:not(.dn) .lr-id { grid-column: 2; grid-row: 1; }
			.lr.ha:not(.dn) .lr-dr { grid-column: 3; grid-row: 1; }
			.lr.ha:not(.dn) .lr-sn { grid-column: 4; grid-row: 1; }
			.lr.ha:not(.dn) .lr-age { grid-column: 5; grid-row: 1; }
		}
		.lr-act { opacity: 0; grid-column: 4 / 6; grid-row: 1; justify-self: end; padding-left: 24px; background: linear-gradient(90deg, transparent, var(--k-hover) 24px), linear-gradient(90deg, transparent, var(--k-surface) 24px); }
		.lr:hover .lr-act, .lr:focus-within .lr-act { opacity: 1; }
		/* a narrow card with a mouse: laid over the strand and the age of line 1, so the row stays two lines */
		@container (max-width: 600px) {
			.lr.ha:not(.dn) .lr-in { padding-bottom: 8px; }
			.lr.ha:not(.dn) .lr-act { grid-column: 3 / 5; grid-row: 1; height: 20px; align-items: center; padding-left: 24px; background: linear-gradient(90deg, transparent, var(--k-hover) 24px), linear-gradient(90deg, transparent, var(--k-surface) 24px); }
		}
	}
	@media (hover: none), (pointer: coarse) {
		@container (min-width: 881px) { .lr.ha .lr-in { grid-template-columns: 16px minmax(13rem, 15rem) var(--lr-strand, 120px) minmax(0, 1fr) auto 2.5rem; } }
	}
	.lr-ld { font-weight: 500; color: var(--k-fg); margin-right: 8px; }
	.lr-age { color: var(--k-fg-subtle); text-align: right; font-variant-numeric: tabular-nums; }
	/* quiet (At rest): 40px, no mark, no colour; a repeated app name dims */
	.lr.q .lr-in { min-height: 40px; }
	.lr.q .lr-nm { font-weight: 500; color: var(--k-fg-muted); }
	.lr.q .lr-nm.rep { font-weight: 400; color: var(--k-fg-subtle); }
	.lr.q .lr-sn { color: var(--k-fg-subtle); }
	.lr-code { color: var(--k-fg-subtle); margin-left: 8px; }
	.lr-code.first { margin-left: 0; margin-right: 8px; }
	.lr.dn .lr-in { grid-template-columns: minmax(120px, 200px) minmax(0, 1fr) auto; }
	.lr.dn .lr-mk, .lr.dn .lr-dr { display: none; }
	/* the list card is the container: 2 columns of rows from 1700px of card, 3 from 3200 (the page's own grid, see Rollouts.svelte) */
	/* MID (601-880px of card: /rollouts next to its rail at 1440): an active row's sentence takes its own line under name and strand, so a hold's gate name is not
	   cut to 150px; a quiet row (one short sentence) and a dense row stay on one line */
	@container (min-width: 601px) and (max-width: 880px) {
		/* the strand keeps the quiet rows' track (col 3 of the one-line grid), so every row of the card has its strand at one x; the age stays far right */
		.lr:not(.q):not(.dn) .lr-in { grid-template-columns: 16px minmax(13rem, 15rem) var(--lr-strand, 120px) minmax(0, 1fr) 2.5rem; row-gap: 2px; }
		.lr:not(.q):not(.dn) .lr-mk { grid-row: 1 / 3; align-self: start; padding-top: 2px; }
		.lr:not(.q):not(.dn) .lr-id { grid-column: 2; grid-row: 1; }
		.lr:not(.q):not(.dn) .lr-dr { grid-column: 3; grid-row: 1; }
		.lr:not(.q):not(.dn) .lr-age { grid-column: 5; grid-row: 1; }
		.lr:not(.q):not(.dn) .lr-sn { grid-column: 2 / 6; grid-row: 2; }
		.lr:not(.q):not(.dn) .lr-sn.wrap { white-space: normal; overflow: visible; text-overflow: clip; }
		.lr.ha:not(.q):not(.dn) .lr-act { grid-column: 4 / 6; grid-row: 1; }
		@media (hover: none), (pointer: coarse) {
			.lr.ha:not(.q):not(.dn) .lr-in { grid-template-columns: 16px minmax(13rem, 15rem) var(--lr-strand, 120px) minmax(0, 1fr) auto 2.5rem; }
			.lr.ha:not(.q):not(.dn) .lr-act { grid-column: 5; grid-row: 1; background: none; }
			.lr.ha:not(.q):not(.dn) .lr-age { grid-column: 6; grid-row: 1; }
			.lr.ha:not(.q):not(.dn) .lr-sn { grid-column: 2 / 7; grid-row: 2; }
		}
	}
	@container (max-width: 600px) {
		.lr { padding: 0 12px; }
		/* the strand rides on line 1, right of the name, before the age (ship lane: a row is two lines, not three) */
		.lr-in { grid-template-columns: 16px minmax(0, 1fr) auto auto; row-gap: 4px; column-gap: 12px; }
		.lr-mk { grid-row: 1 / 3; align-self: start; padding-top: 2px; }
		.lr-id { grid-column: 2; grid-row: 1; }
		.lr-dr { grid-column: 3; grid-row: 1; }
		.lr-age { grid-column: 4; grid-row: 1; }
		.lr-sn { grid-column: 2 / 5; grid-row: 2; }
		/* "· also needs your approval" is the second ask of a held row; on a phone it wraps, never an ellipsis */
		.lr-sn.wrap { white-space: normal; overflow: visible; text-overflow: clip; }
		/* a failing row on the phone: its action takes line 3, right-aligned, always drawn on touch */
		.lr.ha .lr-in { padding-bottom: 12px; }
		.lr.ha .lr-act { grid-column: 2 / 5; grid-row: 3; justify-self: end; padding-left: 0; background: none; }
		.lr.dn .lr-in { grid-template-columns: minmax(0, 1fr) auto; }
		.lr.dn .lr-id { grid-column: 1; }
		.lr.dn .lr-age { grid-column: 2; }
		.lr.dn .lr-sn { grid-column: 1 / 3; }
		.lr.dn.hl .lr-in { grid-template-columns: minmax(0, 1fr) auto; }
		.lr.dn .lr-ldw { grid-column: 1 / 3; grid-row: 3; width: auto; }
		.lr.dn .lr-ldw:empty { display: none; }
		.lr-tp { display: inline; }
	}
</style>
