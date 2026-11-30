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
	import { UndoOutline, PlaySolid, ChevronRightOutline } from 'flowbite-svelte-icons';
	import Avatar from '$lib/components/Avatar.svelte';

	let { row = null, rest = null, dense = false, rich = false }: { row?: StrandRow | null; rest?: RestRow | null; /** the quiet flow (Changes' At rest): no mark / drawing tracks, the age auto-wide */ dense?: boolean; /** r5 ?opt=1 (default): a wide card adds the change's author (and its PR when the row carries one change) */ rich?: boolean } = $props();
	const href = $derived(row?.href ?? rest?.href ?? '#');
	/* r42 atoms (opt-in, /design/atoms): the progress pie + its words, and the landed change's lead bar */
	const AT = atoms();
	const pg = $derived(row && row.mark === 'checking' && AT.progress ? (AT.progress.get(href.split('/').filter(Boolean).slice(2, 4).join('/')) ?? null) : null);
	const name = $derived(row?.app ?? rest?.app ?? '');
	/* the env chip's own label form: "prod-us-east-2", a folded set "5 prod regions"; Chip splits it into the tinted tier + neutral place halves */
	const chip = $derived(!row ? '' : !row.place ? row.tier : /^\d+ regions?$/.test(row.place) ? row.place.replace(/ (regions?)$/, ` ${row.tier} $1`) : `${row.tier}-${row.place}`);
	/* r5: the change(s) the row moves; a quiet (At rest) row names the change its place runs */
	const chg = $derived(row?.change ?? null);
	const title = $derived(chg?.title ?? '');
	const many = $derived((chg?.n ?? 0) > 1 && (chg?.items.length ?? 0) > 1);
	const who = $derived(chg?.head ?? null);
	const where = $derived(row ? [row.tier, row.place].filter(Boolean).join(' ') : rest?.place ?? '');
	const label = $derived([title, `${name} in ${where}`].filter(Boolean).join(', '));
	let open = $state(false);
	const uid = $props.id();
</script>

<li class="lr tap-zone" class:q={!!rest} class:ha={!!row?.act} class:dn={dense} class:hl={!!rest && rest.lead !== undefined} class:rich class:open data-key={row?.key ?? rest?.key} {...dense ? {} : { "data-truth-kind": row ? "rollout" : "rest", "data-truth-app": name, "data-truth-href": href, "data-truth-group": row?.row.group ?? "rest", ...(row ? truthAttrs(row.row) : { "data-truth-state": "healthy" }) }}>
	<div class="lr-in">
		<span class="lr-mk">{#if row}<StatusMark state={row.mark} recovered={markRecoveredOf(row.row)} progress={pg?.fraction ?? null} />{/if}</span>
		<!-- r5: the CHANGE leads (Luka: "not clear that it's related to a change"); several changes say how many and open their list in place -->
		<div class="lr-ch" data-row-change>
			{#if row}
				<a {href} class="tap-link lr-tt" aria-label={label}>{title || name}</a>{#if rich && chg?.head?.pr && !many}<span class="lr-ref t-code-sm">{chg.head.ref}</span>{/if}
				{#if many}<button type="button" class="lr-n" aria-expanded={open} aria-controls="chg-{uid}" onclick={() => (open = !open)} data-change-count={chg?.n}>{chg?.n} changes<ChevronRightOutline class="lr-chev h-3 w-3" aria-hidden="true" /></button>{/if}
			{:else}
				<!-- AD r5 #1: a quiet row is a PLACE at rest; leading it with its running change printed one title up to 11 times in the group -->
				<a {href} class="tap-link lr-tt lr-app" class:rep={rest?.rep} aria-label="{name} {rest?.place ?? ''}">{name}</a>{#if rest?.place}<span class="lr-pl t-meta">{rest.place}</span>{/if}
			{/if}
		</div>
		{#if row}
			<div class="lr-id">
				<span class="lr-nm">{name}</span>
				<Chip role="env" theme={envTheme(row.tier)} label={chip} wide />
			</div>
		{/if}
		<span class="lr-dr">{#if row}<MiniPipeline nodes={row.nodes} neutral label="{name} steps" />{:else if rest?.nodes?.length}<MiniPipeline nodes={rest.nodes} neutral label="{name} steps" />{/if}</span>
		<p class="lr-sn" class:wrap={!!row?.row.alsoApproval}>
			{#if row}<span class="lr-ld" data-state-word><CauseText parts={row.lead} /></span>{#if row.check}<span class="lr-ck">{row.check}:</span>{/if}{#if pg?.words && !row.row.stillChecking}{" "}<span class="lr-left t-meta tabular-nums">{pg.words}</span>{" "}{/if}{row.detail ?? row.rest}{:else if rest}{#if rest.codeFirst && rest.code}<span class="lr-code first t-code-sm">{rest.code}</span>{/if}{rest.sentence}{#if !rest.codeFirst && rest.code}<span class="lr-code t-code-sm">{rest.code}</span>{/if}{/if}
		</p>
		{#if rest && rest.lead !== undefined}<span class="lr-ldw t-meta" title={rest.lead ? `${rest.lead.total} to prod` : undefined}>{#if rest.lead}<LeadBar hops={rest.lead.hops} origin={rest.lead.origin} scaleMs={rest.lead.scale} width={72} /><span class="lr-lead-t tabular-nums">{rest.lead.total}<span class="lr-tp">to prod</span></span>{/if}</span>{/if}
		{#if rich}<span class="lr-who t-meta" data-row-author>{#if who?.person}<Avatar name={who.person} src={who.src} size={16} /><span class="lr-whon">{who.person}</span>{#if many}<span class="lr-more"> +{(chg?.n ?? 1) - 1}</span>{/if}{/if}</span>{/if}
		{#if row?.act}
			{@const Icon = row.act.key === 'retry' ? PlaySolid : UndoOutline}
			<span class="lr-act" data-row-act={row.act.key}>
				{#if row.act.href}<a class="btn btn-secondary btn-sm" href={row.act.href} aria-label="{row.act.label} {name}"><Icon class="h-4 w-4" aria-hidden="true" />{row.act.label}</a>
				{:else}<button type="button" class="btn btn-secondary btn-sm" disabled title={row.act.title} aria-label="{row.act.label} {name}"><Icon class="h-4 w-4" aria-hidden="true" />{row.act.label}</button>{/if}
			</span>
		{/if}
		<span class="lr-age t-meta">{row?.age ?? rest?.age ?? ''}</span>
		{#if many && open}
			<ul class="lr-cl" id="chg-{uid}" data-change-list>
				{#each chg?.items ?? [] as c (c.key)}
					<li class="lr-c">
						<span class="lr-cr t-code-sm" class:sha={!c.pr}>{c.ref}</span>
						{#if c.href}<a class="lr-ct" href={c.href}>{c.title}</a>{:else}<span class="lr-ct">{c.title}</span>{/if}
						<span class="lr-cp t-meta">{#if c.person}<Avatar name={c.person} src={c.src} size={16} />{c.person}{/if}</span>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</li>

<style>
	/* r5 ROLLOUTS LANE (2026-11-30): the row is a CHANGE moving through a place. Areas, one x per column in every row of the card:
	     mk  the state mark          ch  the change (count disclosure + title)     id  app + env chip (the place)
	     dr  the step strand         sn  the state word + its detail             who the change's author (rich rows, wide cards)
	     age time in state           cl  the change list (open disclosure, under the title)
	   Wide card (> 880px): one line. Mid (601-880): the change on line 1, place / strand / state on line 2. Phone (<= 600): change, place + strand, state. */
	.lr { position: relative; padding: 0 16px; min-width: 0; }
	.lr:hover { background: var(--k-hover); }
	.lr-in { display: grid; grid-template-columns: 16px minmax(0, 1.4fr) minmax(14rem, 0.8fr) var(--lr-strand, 120px) minmax(0, 1.6fr) 2.5rem; grid-template-areas: 'mk ch id dr sn age' '. cl cl . . .'; column-gap: 16px; align-items: center; min-height: 48px; padding: 8px 0; border-top: 1px solid var(--k-line-subtle); box-sizing: border-box; }
	:global(.lr:first-child) .lr-in { border-top: 0; }
	.lr-mk { grid-area: mk; display: grid; place-items: center; width: 16px; }
	.lr-ch { grid-area: ch; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; column-gap: 8px; row-gap: 2px; }
	.lr-tt { font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: -0.004em; color: var(--k-fg); min-width: 0; overflow-wrap: anywhere; }
	.lr-tt:hover { text-decoration: underline; }
	.lr-app.rep { color: var(--k-fg-subtle); }
	.lr-ref { display: none; color: var(--k-fg-subtle); }
	/* the count of changes is a CONTROL (local view state): a quiet 20px chip-button, 44px reach */
	.lr-n { position: relative; display: inline-flex; align-items: center; gap: 2px; height: 20px; padding: 0 4px 0 6px; border: 1px solid var(--k-line); border-radius: 4px; background: transparent; color: var(--k-fg-muted); font-size: 12px; line-height: 16px; font-weight: 500; white-space: nowrap; cursor: pointer; font-variant-numeric: tabular-nums; }
	.lr-n:hover { background: var(--k-hover); color: var(--k-fg); }
	.lr-n::after { content: ''; position: absolute; inset: -13px -4px; }
	.lr-n :global(.lr-chev) { transition: transform 120ms ease; }
	.lr.open .lr-n :global(.lr-chev) { transform: rotate(90deg); }
	.lr-id { grid-area: id; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }
	.lr-nm { font-size: 14px; line-height: 20px; font-weight: 400; color: var(--k-fg-muted); min-width: 0; overflow-wrap: anywhere; }
	.lr-pl { color: var(--k-fg-subtle); white-space: nowrap; }
	.lr-dr { grid-area: dr; display: flex; align-items: center; justify-self: start; min-width: 0; }
	.lr-sn { grid-area: sn; font-size: 14px; line-height: 20px; color: var(--k-fg-muted); min-width: 0; margin: 0; overflow-wrap: anywhere; }
	/* "· also needs your approval" is the second ask of a held row: it wraps, never an ellipsis (the state column never truncates at any width) */
	.lr-sn.wrap { white-space: normal; overflow: visible; text-overflow: clip; }
	.lr-ld { font-weight: 500; color: var(--k-fg); margin-right: 8px; }
	/* a failing row's check, written as the banner writes it ("<check>: <message>"), between the state word and its message */
	.lr-ck { color: var(--k-fg); margin-right: 4px; }
	.lr-left { color: var(--k-fg-subtle); margin-right: 8px; margin-left: -2px; }
	.lr-age { grid-area: age; color: var(--k-fg-subtle); text-align: right; font-variant-numeric: tabular-nums; }
	.lr-who { grid-area: who; display: none; align-items: center; gap: 6px; min-width: 0; color: var(--k-fg-muted); white-space: nowrap; }
	.lr-whon { overflow-wrap: anywhere; white-space: normal; }
	.lr-more { color: var(--k-fg-subtle); }
	/* the open change list: under the title and the place (never across the state column), one line per change (ref · title · person), the refs and people each in one column */
	.lr-cl { grid-area: cl; list-style: none; margin: 6px 0 2px; padding: 0 0 0 12px; border-left: 1px solid var(--k-line); display: grid; grid-template-columns: auto minmax(0, max-content) auto; justify-content: start; column-gap: 16px; row-gap: 2px; }
	/* one grid for the whole list (subgrid): refs, titles and people each share one x */
	.lr-c { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; min-height: 28px; }
	.lr-cr { color: var(--k-fg-subtle); }
	.lr-ct { font-size: 13px; line-height: 18px; color: var(--k-fg-muted); min-width: 0; overflow-wrap: anywhere; position: relative; }
	a.lr-ct:hover { color: var(--k-fg); text-decoration: underline; }
	.lr-cp { display: inline-flex; align-items: center; gap: 6px; color: var(--k-fg-subtle); white-space: nowrap; }
	/* the landed change's lead bar (atoms, opt-in): under the state */
	.lr-ldw { grid-column: sn; grid-row: 2; display: flex; align-items: center; gap: 8px; }
	.lr-lead-t { color: var(--k-fg-muted); white-space: nowrap; }
	.lr-tp { display: none; margin-left: 0.3em; }
	/* quiet (At rest): 40px, no mark, no colour; the change it runs is muted, a repeated app name dims */
	.lr.q .lr-in { min-height: 40px; }
	.lr.q .lr-tt { font-weight: 500; color: var(--k-fg-muted); }
	.lr.q .lr-sn { color: var(--k-fg-subtle); }
	.lr-code { color: var(--k-fg-subtle); margin-left: 8px; }
	.lr-code.first { margin-left: 0; margin-right: 8px; }
	/* RICH rows (?opt=1, the default) on a BIG screen (card >= 1280px, viewport ~1575+; at the 1440 card the column made titles wrap, AD r5 #4 measured): the author of the change gets its own column before the age */
	@container (min-width: 1280px) {
		.lr.rich .lr-in { grid-template-columns: 16px minmax(0, 1.4fr) minmax(14rem, 0.8fr) var(--lr-strand, 120px) minmax(0, 1.6fr) minmax(8rem, 0.5fr) 2.5rem; grid-template-areas: 'mk ch id dr sn who age' '. cl cl . . . .'; }
		.lr.rich .lr-who { display: flex; }
		.lr.rich .lr-ref { display: inline; }
	}
	/* the one quiet action of a failing row. With a fine pointer it takes no width at rest: laid over the end of the state and the age on hover / focus
	   (opacity only: nothing moves). On touch it is always drawn, on its own line. */
	.lr-act { display: flex; justify-content: flex-end; position: relative; }
	.lr-act .btn { gap: 6px; position: relative; }
	.lr-act .btn::after { content: ''; position: absolute; inset: -6px -2px; }
	@media (hover: hover) and (pointer: fine) {
		.lr-act { opacity: 0; grid-row: 1; grid-column: sn-start / age-end; justify-self: end; padding-left: 24px; background: linear-gradient(90deg, transparent, var(--k-hover) 24px), linear-gradient(90deg, transparent, var(--k-surface) 24px); }
		.lr:hover .lr-act, .lr:focus-within .lr-act { opacity: 1; }
	}
	@media (hover: none), (pointer: coarse) {
		.lr-act { grid-column: ch-start / age-end; grid-row: 3; justify-self: end; padding-top: 4px; }
	}
	.lr.dn .lr-in { grid-template-columns: minmax(0, 1.5fr) minmax(120px, 200px) minmax(0, 1fr) auto; grid-template-areas: 'ch id sn age' 'cl cl cl cl'; }
	.lr.dn .lr-mk, .lr.dn .lr-dr { display: none; }
	/* MID (601-880px of card): the change takes line 1 (it never truncates), place · strand · state line 2 */
	@container (min-width: 601px) and (max-width: 880px) {
		.lr:not(.dn) .lr-in { grid-template-columns: 16px minmax(9rem, max-content) var(--lr-strand, 120px) minmax(0, 1fr) 2.5rem; grid-template-areas: 'mk ch ch ch age' '. id dr sn sn' '. cl cl cl cl'; row-gap: 4px; }
		.lr.q .lr-in { grid-template-areas: 'mk ch dr sn age'; grid-template-columns: 16px minmax(9rem, max-content) var(--lr-strand, 120px) minmax(0, 1fr) 2.5rem; }
		.lr:not(.dn) .lr-mk { align-self: start; padding-top: 2px; }
		@media (hover: hover) and (pointer: fine) { .lr-act { grid-row: 1; grid-column: ch-start / age-end; } }
		@media (hover: none), (pointer: coarse) { .lr-act { grid-row: 4; } }
	}
	@container (max-width: 600px) {
		.lr { padding: 0 12px; }
		.lr-in { grid-template-columns: 16px minmax(0, 1fr) auto auto; grid-template-areas: 'mk ch ch age' '. cl cl cl' '. id id dr' '. sn sn sn'; row-gap: 4px; column-gap: 12px; }
		.lr-mk { align-self: start; padding-top: 2px; }
		.lr-dr { justify-self: end; }
		.lr.q .lr-in { grid-template-areas: 'mk ch dr age' '. sn sn sn'; }
		.lr-cl { grid-template-columns: auto minmax(0, 1fr); }
		.lr-cp { grid-column: 2; }
		.lr.ha .lr-in { padding-bottom: 12px; }
		@media (hover: hover) and (pointer: fine) { .lr-act { grid-row: 1; grid-column: ch-start / age-end; height: 20px; align-items: center; } }
		@media (hover: none), (pointer: coarse) { .lr-act { grid-row: 5; grid-column: ch-start / age-end; } }
		.lr.q .lr-dr { justify-self: end; }
		.lr.dn .lr-in { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'ch age' 'id id' 'sn sn'; }
		.lr-tp { display: inline; }
	}
</style>
