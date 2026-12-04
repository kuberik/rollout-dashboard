<script lang="ts">
	/**
	 * r34 builds-lag (B) — ONE PLACE inside the Sounding ledger (AppBuilds): the line that stands under the build the place runs.
	 * ROLE: where this app runs and in what state. It is no longer a card of its own (the old "Places" card repeated the build, the
	 * age and the currency that Builds said again; the merge is explained in AppBuilds). WHY NOT RolloutRow: its second line is one
	 * free-text cause; here the state word, the hold and the time sit in aligned tracks (owner §7). Everything else is RolloutRow's:
	 * mark rule, env chip (a link to the place's tab), the Slipway pipeline opened under the row, truth attributes.
	 * Slots >= 560 container: mark 16 | chip 168 | state word 168 | note 1fr | time in state 64 (container >= 640, the 1440 main column) | Approve btn-xs | chevron.
	 * Phone (owner §5): mark | chip + state word (wrap, never clipped) | chevron: build, age, title and the rest sit on the build row above.
	 * A list holding a region chip uses one stacked form for every row below a 480px container (see `.pl-mid` below): one list, one row form.
	 * The build row owns the lag; `note` only exists when this place's own tab disagrees with the stop (placeNote).
	 */
	import ApproveButton from '../ApproveButton.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import HeldGlyph from '$lib/components/HeldGlyph.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { ChevronDownOutline, CheckOutline } from 'flowbite-svelte-icons';
	import Slipway from '../Slipway.svelte';
	import { ago, approvalTarget, deployedBuild, truthAttrs, type TRow, type HomeState, type PlaceHold } from '../data';
	import { placeStateWithPin } from '$lib/view-models/pin-hold';
	import { markOf, markRecoveredOf, envTheme, tabEnv, actionHref } from '../rollout-view';
	import { placeAge, placeWord, waveClause, type PlaceWait } from './app-model';
	import { ledgerPlace } from './ledger-word';

	let { film = false, row, place, pinned = false, note = null, noReleases = null, wait = null, approve = null, open = false, nested = false, toggle = null, hs = 'incident', slipAction = null }: { row: TRow; place: PlaceHold; pinned?: boolean; note?: string | null; /** this place's Rollout has no releases: its own word, printed beside the state (never counted as on the newest) */ noReleases?: string | null; /** a healthy place its rollout order has not reached: "Waiting for ap-southeast-2" + "to deploy 4.46.0-46" (app-model placeWait) */ wait?: PlaceWait | null; /** the Approve this place owns (>= 640 only; the phone's lives in the banner) */ approve?: TRow['action']; open?: boolean; nested?: boolean; toggle?: (() => void) | null; hs?: HomeState; slipAction?: TRow['action']; /** ?opt=film: every row is one line (FILM-BAR §2): the wait keeps "Waiting for <place>", its build fact is the build row above */ film?: boolean } = $props();

	const age = $derived(placeAge(row, hs));
	const word = $derived(placeWord(place, pinned, !!row.needsYou, !!row.failure?.recovered));
	const label = $derived(tabEnv(row) === 'production' ? 'prod' : tabEnv(row));
	/** change-strip r1: the wave itself is drawn ONCE, by the page's environment strip (PromotionLane `sites`); a row keeps only the wait's own fact ("to deploy 4.45.0-45"). */
	const waveFact = $derived(wait && !pinned && !film ? wait.fact : null);
	const adverse = $derived(row.group === 'failed' || row.group === 'approval');
	/** ?opt=film AD r3 B1: an approval hold is ONE word in the ledger, the state vocabulary's compact form ("Waiting"); its mark (the person glyph,
	 *  amber when the viewer can approve) says it is an approval, the Holding line names it and carries the Approve */
	const shownWord = $derived(film ? ledgerPlace(row, place, pinned, wait).word : word); /* r5: ledger-word.ts is the one source; the app page's strip prints the same word */
</script>

<li class="min-w-0" {...truthAttrs(row)} data-truth-state={placeStateWithPin(row.state, pinned)} data-truth-kind="rollout" data-truth-group={row.group} data-truth-app={row.app} data-truth-href={row.href} data-open={open ? '' : undefined}>
	<div class="pl tap-zone px-4 transition-colors hover:bg-hover" class:film data-place-row>
		<span class="pl-mark flex h-5 items-center">{#if pinned}<HeldGlyph size={16} class="text-fg-muted" title="Held by the pin" />{:else if row.group === 'rest'}<span class="flex h-5 w-4 items-center justify-center"><span class="pl-ok rounded-full" data-place-healthy></span></span>{:else if markOf(row) === 'held'}<HeldGlyph size={16} class="text-fg-muted" title="Held" />{:else}<StatusMark state={markOf(row)} recovered={markRecoveredOf(row)} tone={markOf(row) === 'approval' && !row.needsYou ? 'neutral' : undefined} yours={markOf(row) === 'approval' && !!row.needsYou} />{/if}</span>
		<span class="pl-mid">
			<a href={row.href} class="tap-link pl-chip flex min-w-0 items-center" aria-label="{row.app} in {label}"><Chip role="env" theme={envTheme(row.tier)} {label} wide /></a>
			<span class="pl-word t-ui-sm min-w-0 text-fg" class:font-medium={adverse} title={age ? `${word} · ${age}` : undefined} data-place-word>{#if wait && !pinned && film && row.group !== 'rest'}<span title="Waiting for {wait.on}">Waiting</span>{:else if wait && !pinned && !(film && row.group === 'rest')}Waiting for <span class="whitespace-nowrap">{wait.on}</span>{:else if noReleases}<span class="whitespace-nowrap">{word}{' '}<span class="t-meta text-fg-subtle" data-place-no-releases>· {noReleases}</span></span>{:else}{shownWord}{/if}{#if waveFact}{' '}<span class="t-meta text-fg-subtle {wait && !pinned ? 'whitespace-nowrap' : ''}" data-place-wave>{wait && !pinned ? waveFact : waveClause(waveFact)}</span>{/if}</span>
			<span class="pl-note t-meta min-w-0 truncate text-fg-subtle" data-place-currency={note ? '' : undefined}>{note ?? ''}</span>
		</span>
		<span class="pl-age t-meta tabular-nums text-fg-subtle" data-place-age>{age}</span>
		<span class="pl-act">{#if approve}<ApproveButton target={approvalTarget(row, hs)} fallbackHref={actionHref(approve)} icon class="btn btn-secondary btn-xs gap-2 max-sm:hidden" />{/if}</span>
		{#if toggle}<button type="button" class="pl-tog relative z-[1] flex h-7 w-7 items-center justify-center rounded-md text-fg-subtle hover:bg-hover hover:text-fg max-sm:h-11" aria-expanded={open} aria-label="{open ? 'Hide' : 'Show'} the deployment pipeline of {row.app} in {label}" onclick={toggle}><ChevronDownOutline class="h-4 w-4 transition-transform {open ? 'rotate-180' : ''}" aria-hidden="true" /></button>{:else}<span class="pl-tog"></span>{/if}
	</div>
	{#if open}<!-- r2 apps fix 8: the opened pipeline HANGS as an inset panel (the Slipway's bounded nested card, 16px in from the ledger's edges and level with the place's text), a surface step below its row, never a full-width card header glued to the ledger -->
		<div class="relative z-[1] bg-subtle"><div class="py-3 pr-4 pl-12"><Slipway {row} {hs} nested compact action={slipAction} /></div></div>{/if}
</li>

<style>
	/* overview-film (builds lane, 2026-11-29): the place line as the landing film draws it (film5 buildsPanel): a small filled mark (healthy is
	   the product's green, 5px), the env chip, the state word in fg. Mark x 52 / chip x 68 / word x 360 from the card's edge (phone 40 / 54 /
	   right-aligned). The time in state left the row (it is the word's tooltip and the place's own tab says it). */
	.pl-ok { width: 5px; height: 5px; background: var(--k-success-solid); }
	/* phone: mark | chip | state word (right-aligned, wraps, never clipped) | chevron, one line. 44px row pitch (landing thread ruling 2026-11-29:
	   tap safety wins on phones): every row owns a 44px target, no overlap. The >= 560 container form keeps the film's 32px density. */
	.pl { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto auto; column-gap: 6px; align-items: center; min-height: 44px; padding-block: 2px; padding-left: 32px; padding-right: 14px; }
	.pl-mid { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; column-gap: 12px; row-gap: 2px; min-width: 0; }
	.pl-word { white-space: normal; overflow: visible; text-overflow: clip; text-align: right; }
	/* ?opt=film (AD r1, 390): every row one line; the word never wraps (the chip track gives way first) */
	.pl.film .pl-word { white-space: nowrap; }
	/* the note exists only where the place's tab disagrees with its build row: a phone reads it on its own line under the state word */
	.pl-note { grid-column: 1 / -1; white-space: normal; text-align: right; }
	.pl-note:empty { display: none; }
	.pl-mark { grid-column: 1; } .pl-mid { grid-column: 2; } .pl-act { grid-column: 3; display: flex; justify-content: flex-end; } .pl-tog { grid-column: 4; justify-self: end; margin-block: 0; margin-right: -6px; } /* 44px tall on phones (max-sm:h-11) inside the 44px row: it never reaches into the next row */
	/* ship lane "apps" (2026-11-30, rail retired): time in state is the ledger's right track from a 760px card (the page's one line of
	   latest activity, and what anchors a full-width row); a phone keeps it in the word's tooltip */
	.pl-age { display: none; }
	.pl-tog:empty { display: none; }
	@container (min-width: 560px) {
		.pl { grid-template-columns: 16px minmax(0, 1fr) auto auto; column-gap: 8px; padding-block: 2px; min-height: 32px; padding-left: 44px; padding-right: 16px; }
		.pl-mid { grid-template-columns: 168px minmax(200px, max-content) minmax(0, 1fr); column-gap: 8px; }
		.pl-word { text-align: left; }
		.pl-note { display: block; grid-column: auto; white-space: nowrap; text-align: left; }
		.pl-note:empty { display: block; }
		.pl-tog { margin-block: 0; margin-right: -6px; }
	}
	/* the film's word column: x 360 from the card's edge (chip track 284) where the main column is wide enough */
	/* ship lane "apps": with the rail gone the card is the full column, so the state word takes the card's midpoint (50cqw: the mark at 44,
	   the chip track from 68) — its own track past the build titles (x 150), never one that crosses them — and time in state the right edge.
	   The chevron follows the build row's rule: it shows on hover, focus and while open. */
	/* r5 sidebars: 640, not 760, so the 3fr ledger beside the side column at 1440 (677px) keeps time in state */
	@container (min-width: 640px) {
		.pl { grid-template-columns: 16px minmax(0, 1fr) 72px auto 28px; }
		.pl-mid { grid-template-columns: max(284px, calc(50cqw - 76px)) minmax(200px, max-content) minmax(0, 1fr); }
		.pl-age { display: block; grid-column: 3; text-align: right; white-space: nowrap; }
		.pl-act { grid-column: 4; } .pl-tog { grid-column: 5; }
		.pl-tog { opacity: 0; transition: opacity 120ms; }
		.pl:hover .pl-tog, .pl-tog:focus-visible, .pl-tog[aria-expanded='true'] { opacity: 1; }
		.pl.film .pl-tog { grid-column: 5; }
	}
	/* ?opt=film round 3 (builds layout): ONE right edge. mark | chip | (Approve) | state word, right-aligned | 28px slot, 8px apart, on every
	   row at every width; the slot holds the pipeline toggle (shown at rest on a phone, on hover/focus/open from 640) or stays empty. Time in
	   state (FILM-BAR §8) and the note never draw on a film row. Phone rows are one 44px line; >= 560 they are the film's 32px. */
	.pl.film { grid-template-columns: 16px minmax(0, 1fr) auto auto 28px; column-gap: 8px; min-height: 44px; padding-block: 0; padding-left: 32px; padding-right: 16px; }
	.pl.film .pl-mid { display: contents; }
	.pl.film > * { grid-row: 1; }
	.pl.film .pl-chip { grid-column: 2; justify-self: start; max-width: 100%; overflow: hidden; }
	.pl.film .pl-act { grid-column: 3; }
	.pl.film .pl-act:empty { display: none; }
	.pl.film .pl-word { grid-column: 4; text-align: right; white-space: nowrap; }
	.pl.film .pl-note, .pl.film .pl-age { display: none; }
	.pl.film .pl-tog { grid-column: 5; justify-self: center; margin: 0; }
	/* ?opt=film AD r3 (390): a phone place row has no pipeline toggle (its chip opens the place's rollout, which draws the pipeline): the word ends at
	   the card's right padding, the same x as the build rows' chevrons, and "PROD ap-southeast-2 · Waiting for approval" fits unclipped */
	@container (max-width: 559.98px) {
		/* AD r3 phone B1: the place name never truncates; the state word gives way first (it wraps, right-aligned) */
		.pl.film { grid-template-columns: 16px max-content auto minmax(0, 1fr); }
		.pl.film .pl-word { white-space: normal; }
		.pl.film .pl-tog { display: none; }
		.pl.film .pl-chip { overflow: visible; }
	}
	/* ?opt=film AD r4 (2560 gap): from a 560px card the state word sits on the film's own track (film5 buildsPanel: word x 360 from the
	   card's edge), left-aligned right after the chip track, never right-aligned across the card. The track grows with the card
	   (30cqw, 360 → 480px) so a 2560 ledger reads chip → word in one glance (the r3 right edge left a ~1,200px band between them).
	   Columns: mark 16 (x 44) | chip track (to x 352-472) | word | Approve | 1fr | 28px slot. */
	@container (min-width: 560px) {
		.pl.film { min-height: 32px; padding-left: 44px; grid-template-columns: 16px calc(clamp(360px, 30cqw, 480px) - 76px) auto auto minmax(0, 1fr) 28px; }
		.pl.film .pl-word { grid-column: 3; text-align: left; }
		.pl.film .pl-act { grid-column: 4; }
		.pl.film .pl-tog { grid-column: 6; }
	}
	@container (min-width: 640px) {
		.pl.film .pl-tog { opacity: 0; }
		.pl.film:hover .pl-tog, .pl.film .pl-tog:focus-visible, .pl.film .pl-tog[aria-expanded='true'] { opacity: 1; }
	}
</style>
