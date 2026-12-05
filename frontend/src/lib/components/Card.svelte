<svelte:options runes={true} />

<script lang="ts">
	import { HUE_INK } from '$lib/view-models/state-tone';
	import { smoothHeight } from '$lib/smooth-height';
	/**
	 * THE CARD. The product's one titled panel.
	 *
	 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────
	 *
	 * Six pages were rebuilt without it and every one was rejected. The
	 * measured diagnosis (`.agents-context/design/COMPOSITION-GRAMMAR.md`):
	 *
	 *   | page           | SVG icons in <main> | card radii | verdict                    |
	 *   | rollout detail | 115                 | 8px + 12px | "beautiful"                |
	 *   | /apps          | 4                   | 12px only  | rejected                   |
	 *   | /versions      | 0                   | 12px only  | "criminally underdesigned" |
	 *
	 * Every region on rollout detail is a card with a HEADER BAR. Every
	 * rejected page is a bordered box with a `t-label` caption floating above
	 * it, or no header at all. That difference is the whole diagnosis, and it
	 * had no component, so three pages were about to invent three of them.
	 *
	 * ── THE GEOMETRY IS MEASURED, NOT CHOSEN ────────────────────────────────
	 *
	 * Every number below was read off the running rollout-detail page
	 * (`/rollouts/prod/hello-world-prod/hello-world-app`, 1440, light) with
	 * `getComputedStyle`, not derived from taste:
	 *
	 *   border-radius   8px          ← `Deployment Pipeline`, `Health Checks`,
	 *                                  `Resources`, `Recent Events`, all four
	 *   header padding  12px 16px    ← measured 45px tall; this component
	 *                                  floors it at 47 so an iconless header
	 *                                  and a chip-bearing one are one height
	 *   header border   1px bottom   ← neutral border colour, not a shadow
	 *   title           14px / 600   ← NOT 16px. COMPOSITION-GRAMMAR.md says
	 *                                  16; the rendered page says 14/600 and
	 *                                  the page is the authority.
	 *   verdict         12px         ← `5/5 done`, `3/3 healthy`, `10/10 ready`
	 *   icon            16px (h-4)   ← every card header on the reference has
	 *                                  one. If a card has a title, it has an
	 *                                  icon.
	 *
	 * ⛔ 8px IS LEGAL. `DESIGN.md`'s "exactly two radii — 12px panels, 4px
	 * chips" rule literally forbade the shape the good page is built from and
	 * is superseded. 12px stays for the OUTERMOST panel, 4px stays for chips,
	 * 8px is the card.
	 *
	 * ── THE RIGHT-ALIGNED ROLLUP IS THE POINT ───────────────────────────────
	 *
	 * `3/3 healthy`, `10/10 ready`, `5/5 done`. It lets a reader take a card's
	 * ANSWER without reading a row of it, and it is the single most
	 * transferable thing on the reference page. A card with a header and no
	 * rollup is half the pattern. Pass `verdict` (a string) or the `rollup`
	 * snippet (chips, a link, a button) — never both.
	 *
	 * THE SHADOW IS NEAR-ZERO ON PURPOSE. Separation comes from the 1px border
	 * against the tinted page ground, exactly as on the reference. A card that
	 * needs `shadow-lg` to be visible is a card on the wrong ground.
	 */
	import type { Component, Snippet } from 'svelte';

	/**
	 * The verdict's ink. FOUR VALUES, all already in the closed budget — this
	 * component adds no colour.
	 *
	 *   neutral  gray   the count is a denominator, not a state
	 *   good     green  `green-700` / `green-400`, the product's ONE state
	 *                   green — the same value the reference prints
	 *                   `3/3 healthy` in (measured oklch(0.527 0.154 150.069))
	 *   adverse  red    `Failed` / `diverged` / `−N`'s red
	 *   active   blue   `Deploying`
	 *
	 * There is deliberately NO amber option. Amber is `stuck` and `stuck` is
	 * the alarm chip's, and a whole card header tinted amber would be a field
	 * at header scale outranking the one mark this product keeps loudest.
	 * A blocked card states its blocking fact in a BANNER (`AlertPanel`), not
	 * by staining its own header.
	 */
	type VerdictTone = 'neutral' | 'good' | 'adverse' | 'active' | 'held';

	/**
	 * ⭐ THE HEADER IS A DESTINATION WHEN THE CARD HAS ONE — `titleHref`.
	 *
	 * From the human, on `/environments`: *"it's also not clickable in places
	 * where you'd expect it to be. i think some other views have this problem
	 * too."* A 47px bar carrying an object's own name, above a body about that
	 * object, reads as a door. It was not one; the only door was a button in
	 * the footer.
	 *
	 * ⛔ NOT A CARD-WIDE `<a>`. The body holds links and buttons of its own,
	 * so wrapping the card nests interactive elements — invalid, and it
	 * doubles the tab stops on every row. The header is a `.tap-zone` and the
	 * title is the `.tap-link` inside it; see the block in `app.css` for the
	 * whole argument. One tab stop, no nesting, and the rollup chips beside it
	 * stay independently clickable because the zone raises them.
	 *
	 * DEFAULT `undefined` — every existing call site renders exactly as before.
	 */
	let {
		icon,
		title,
		titleSlot,
		titleTooltip = undefined,
		titleHref = undefined,
		id = undefined,
		verdict = null,
		verdictCompact = null,
		verdictTone = 'neutral',
		verdictTitle,
		rollup,
		iconClass = 'text-fg-subtle',
		padded = true,
		bodyClass = '',
		smooth = !bodyClass,
		class: className = '',
		dataTour = undefined,
		dataTourTitle = undefined,
		children
	}: {
		/**
		 * A `flowbite-svelte-icons` component, rendered at 16px.
		 *
		 * IT IS OPTIONAL IN THE TYPE AND MANDATORY IN PRACTICE. Icons are
		 * STRUCTURAL here, not decoration: the page the human calls beautiful
		 * carries 115 of them and the page called criminally underdesigned
		 * carries zero. If a card has a title, give it an icon.
		 */
		icon?: Component;
		title: string;
		/** Optional markup in place of the title text (an env Chip). `title` stays the accessible name. */
		titleSlot?: Snippet;
		/**
		 * ⭐ REVISIONS-2026-09-06, ITEM 10 — A `title` ATTRIBUTE FOR WHEN THE
		 * CALLER FOLDS ITS OWN HEADING TO A COUNT. `/revisions`' hero folds
		 * `Newest build · hello-api-app · hello-frontend-app` to `Newest build
		 * · 2 services` below 560px so the header stops wrapping to a second
		 * line at 390/640 — but the folded names must stay reachable
		 * somewhere, the same "fold in text, keep the full set in a `title`"
		 * idiom the ledger's own `.svc-line-caption` already uses. `undefined`
		 * is a no-op: every existing call site renders byte-identical.
		 */
		titleTooltip?: string;
		/** Makes the whole header bar go here. See the note above. */
		titleHref?: string;
		/** An anchor for in-page links (`/rollouts?state=held` → `#holding`); `undefined` emits no attribute. */
		id?: string;
		/** The rolled-up answer, right-aligned. `3/3 healthy`, `2 builds`. */
		verdict?: string | null;
		/**
		 * ⭐ PR-VIEW FIX PASS, ITEM 11 (2026-09-10). An OPTIONAL shorter
		 * spelling of `verdict`, shown INSTEAD of it below a 560px CARD
		 * width (this card's own `container-type: inline-size`, not the
		 * viewport — same subject `.card-cq`'s other container queries
		 * already measure against). `undefined` is a no-op: every existing
		 * call site keeps rendering `verdict` alone at every width,
		 * unconditionally `whitespace-nowrap`, byte-identical to before this
		 * prop existed.
		 *
		 * The defect this fixes: a `verdict` that is a variable-length
		 * clause LIST (`PipelineCard`'s "not built in hello-world-dev · not
		 * built in hello-world-staging · not built in hello-world-prod")
		 * measured 535px of content in a 341px card at 390 — `shrink-0` on
		 * a single `whitespace-nowrap` span means it never wraps and never
		 * shrinks, so it clipped mid-word with no ellipsis. Passing
		 * `verdictCompact` gives the CALLER (who alone knows the compact
		 * grammar — "1 of 3 live", "held in 2") a shorter string to show at
		 * that width instead of asking Card to invent one.
		 */
		verdictCompact?: string | null;
		verdictTone?: VerdictTone;
		verdictTitle?: string;
		/** The rollup as markup — chips, a count plus a link. Beats `verdict`. */
		rollup?: Snippet;
		/** Override the icon's ink when the icon itself carries the state. */
		iconClass?: string;
		/** `false` when the body is a `<ul>` of rows that own their padding. */
		padded?: boolean;
		bodyClass?: string;
		/**
		 * The body glides to a new height when live data changes what it
		 * holds, instead of snapping and jumping everything below the card
		 * (`$lib/smooth-height`). On by default for LIVE data only: a height
		 * change right after a click or key press (a fold, show more) snaps.
		 * Off where the caller lays the
		 * body out itself (`bodyClass`), since that needs the body to be the
		 * children's direct parent.
		 */
		smooth?: boolean;
		/** LAYOUT ONLY — margin, span, visibility. Never colour or radius. */
		class?: string;
		/** Read by the landing page's guided tour (kuberik.com) to find this card's
		 *  highlight region by a stable id instead of matching visible text. `undefined` emits no attribute. */
		dataTour?: string;
		/** Same tour mechanism as `dataTour`, but for the TITLE element specifically —
		 *  used when the tour needs to highlight just the header's title rather than the whole card. `undefined` emits no attribute. */
		dataTourTitle?: string;
		children: Snippet;
	} = $props();

	const VERDICT_TONE: Record<VerdictTone, string> = {
		neutral: 'text-fg-subtle !font-normal',
		good: HUE_INK.success,
		adverse: HUE_INK.danger,
		active: HUE_INK.active,
		// held — needs a person or another deploy; the product's orange, not red.
		held: HUE_INK.held
	};

	const Icon = $derived(icon);
</script>

<!--
	⚠️ `flex flex-col` IS A NO-OP EVERYWHERE EXCEPT A STRETCHED GRID CELL, and
	that is why it is safe to put on the shared card. A `<section>` whose height
	is `auto` lays a header and a body out identically as a block or as a flex
	column — neither child has a margin, so there is no collapsing to lose. What
	it buys is the ONE case that needed it: `/environments` puts these cards in a
	real CSS grid with `items-stretch`, and a card that fills its row needs its
	BODY to take the slack so the footer lands on the row's shared baseline
	instead of the content floating with a gap under it. `grow` on the body is
	the other half; with `flex-basis: auto` it never shrinks natural content.
-->
<section
	{id}
	data-tour={dataTour}
	class="card-cq flex flex-col overflow-hidden rounded-md border border-line bg-surface {className}"
>
	<header
		class="card-header flex min-h-[47px] shrink-0 items-center gap-2 border-b border-line px-4 py-3 {titleHref
			? 'tap-zone transition-colors hover:bg-hover'
			: ''}"
	>
		{#if Icon}
			<Icon class="h-4 w-4 shrink-0 {iconClass}" />
		{/if}
		<!-- ⭐ D-6 (2026-10-08, "system" lane): THE ROLLUP NOW WRAPS UNDER THE
		     TITLE, NOT UNDER THE ICON. Icon and (title + rollup) used to be
		     THREE siblings of one `flex-wrap` header row — icon, title-group,
		     rollup — so when the rollup had nowhere to share a line with the
		     title it dropped to the row's own next line, flush with the
		     header's padding edge: 26px left of the title text it answers
		     (icon 16px + the 10px gap after it). Measured at 1440 in the
		     rail and at 390 on every card: `26px` ("1098 vs 1124", "33 vs
		     59") on every wrapped rollup in the product, because the icon
		     was never part of the thing that wraps.
		     The icon is pulled out to its OWN flex item now, sized once and
		     never touched by the wrap decision. Title and rollup share a
		     SECOND flex item — this `.min-w-0 flex-1` row — so wrapping is
		     decided only between the two things that actually trade a line,
		     exactly as `justify-between`'s own note above already argues
		     for the icon-less case; nesting one level just moves the icon
		     outside that argument instead of inside it. When the rollup
		     drops, it drops to this row's own left edge — the same x as the
		     title — because that is where the title itself starts. -->
		<div class="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
			<!--
			⭐ THE TITLE IS THE LAST THING THAT SHRINKS, NOT THE FIRST — AND A
			ROLLUP THAT FITS STAYS ON THE TITLE'S LINE. (2026-09-02, narrowed at
			the design re-check: the `basis-full` fix below solved the
			truncation fight by forcing the title onto its OWN full-width line
			unconditionally, which also made every header with a rollup 65px at
			390 even when the two would happily share 47px — measured on
			`/apps/<name>`, `Promotion pipeline` (wraps, needed to) sitting above
			`Source` (didn't wrap, had no rollup at all at the time) as two
			different header heights in one column.)

			Dropped `basis-full`. A flex-wrap line's break is decided by each
			item's HYPOTHETICAL size — its resolved `flex-basis`, which for the
			unset `flex-basis: auto` this group now carries is its natural
			content width, not 0 — so the browser wraps the ROLLUP to a second
			line only when title + rollup genuinely do not both fit, and never
			shrinks the title to manufacture room on a shared line. That is the
			mechanism the truncation bug was missing: the group used to compute
			a zero hypothetical size (effectively `flex-1`-shaped), so nothing
			ever wrapped and the title was squeezed instead. `min-w-0` stays on
			both the group and the `h2` — it only lowers the shrink FLOOR.

			⛔ `sm:flex-nowrap` IS GONE. (F3, 2026-09-03, breakpoints pass) It
			forced title+rollup onto ONE line at every viewport ≥640 regardless
			of the CARD's own rendered width — and a card sitting in a two-up
			grid (`/versions/<rev>`) can be far narrower than the viewport
			suggests. Measured on the live page at 640: all four card titles
			truncated (`What each service calls it` 202→62px = `What …`); the
			rollup was winning a fight the header wasn't free to lose. Plain
			`flex-wrap`, unprefixed, is ALREADY the container query this needs —
			a flex line's wrap decision is made against the box's own computed
			width, not the viewport's, which is exactly the mechanism the
			comment above already relies on for the rollup. Removing the
			viewport override just lets it run at every width, not only below
			640.

			⛔ `truncate` ON THE TITLE IS GONE TOO. A title that cannot share a
			line with its rollup now WRAPS (this component's job is answering a
			question, not fitting a single line) — `break-words` so an
			identifier with no spaces (a mono revision, a service name) still
			wraps instead of overflowing the card. Truncation is what a narrow
			CARD used to do when the real defect was an unconditional shared
			line; the fix is not to have that fight at all.
		-->
			<h2
				data-tour={dataTourTitle}
				class="t-card-title min-w-0 break-words text-fg"
				title={titleTooltip}
			>
				{#if titleSlot}
					<span class="sr-only">{title}</span><span aria-hidden="true" class="inline-flex items-center">{@render titleSlot()}</span>
				{:else if titleHref}
					<a
						href={titleHref}
						class="tap-link hover:underline"
						>{title}</a
					>
				{:else}
					{title}
				{/if}
			</h2>
		<!--
			⭐ HARD-RIGHT AT EVERY WIDTH, NOW VIA `justify-between` ON THE
			HEADER ITSELF, NOT A CONTAINER-QUERIED `margin-left: auto` ON THE
			ROLLUP. (F13, 2026-09-03 re-check)

			THE DEFECT: the `margin-left: auto` version only fired past a
			640px CARD-width threshold (below, unchanged from the old `sm:`
			one). A card between roughly 594–710px sits either side of that
			line depending on its OWN title/rollup content, not on any number
			a reader could predict — measured live, a 593px card left `6 of 6
			places` 386px from the card's right edge, title-adjacent, while a
			711px card put it 17px from the edge. Same component, two
			placements, no visible reason. The threshold was trying to guess,
			from the CARD's width alone, whether THIS title and THIS rollup
			would actually share their line — a question their own content
			answers for free via `flex-wrap`, one paragraph down.

			THE FIX NEEDS NO THRESHOLD. `justify-content: space-between` on a
			`flex-wrap` row with exactly two children (the title group, the
			rollup) does the right thing in both cases through nothing but the
			flexbox spec's own single-item rule:

			  ON ONE LINE   both children present on the line → space-between
			                pushes them to the line's two ends: title flush
			                left, rollup flush right. HARD RIGHT, at every
			                width, the moment they fit together — no card-width
			                number involved at all.
			  WRAPPED       the rollup alone on its own line has nothing to
			                space itself between, and per the flexbox spec a
			                single item under `space-between` is treated as
			                `flex-start` — flush LEFT, directly under the
			                title, never floating right with the 155px empty
			                gutter the ORIGINAL `margin-left: auto` version (no
			                threshold at all) produced and that the container
			                query above was invented to prevent.

			So the container query is gone, not narrowed: `justify-between`
			is correct at every card width unconditionally, because the
			decision it needs (did the row actually wrap) is exactly the
			thing `flex-wrap` itself decides, and CSS already tells
			`space-between` what to do with either answer.
		-->
		{#if rollup}
			<!-- ⭐ `.card-header-rollup` — F6, DESIGN PASS 5. A card header whose
			     rollup is a `.nav-link` (`/`, `/apps`, `/envs/<name>`'s
			     `View all activity ›` / `Whole network ›`) measured 61px against
			     the product's 47px, 85px at 390: `.nav-link`'s own `padding: 8px 0`
			     + 14px/1.4 line-height resolves to 35.6px, 7.8px taller each side
			     than the title's 20px (`text-sm`) line box. A link in THIS slot is
			     a rollup, not a button, and app.css now sizes it at the rollup's
			     own scale — see the rule beside `.nav-link`. -->
			<div class="card-header-rollup flex shrink-0 items-center gap-2">
				{@render rollup()}
			</div>
		{:else if verdict}
			{#if verdictCompact}
				<!-- ⭐ ITEM 11: the FULL clause list truncates with an ellipsis
				     rather than clipping mid-word (`min-width: 0` lets it
				     actually shrink; `shrink-0` never did) above 560px, and is
				     replaced by the COMPACT form the caller supplied below it. -->
				<span
					class="t-ui-sm card-header-verdict card-header-verdict--full truncate {VERDICT_TONE[
						verdictTone
					]}"
					title={verdictTitle}>{verdict}</span
				>
				<span
					class="t-ui-sm card-header-verdict card-header-verdict--compact shrink-0 whitespace-nowrap {VERDICT_TONE[
						verdictTone
					]}"
					title={verdictTitle}>{verdictCompact}</span
				>
			{:else}
				<span
					class="t-ui-sm card-header-verdict shrink-0 whitespace-nowrap {VERDICT_TONE[verdictTone]}"
					title={verdictTitle}>{verdict}</span
				>
			{/if}
		{/if}
		</div>
	</header>
	{#if smooth}
		<div class="grow" use:smoothHeight>
			<div class={padded ? 'p-4' : undefined}>
				{@render children()}
			</div>
		</div>
	{:else}
		<div class="grow {padded ? `p-4 ${bodyClass}` : bodyClass}">
			{@render children()}
		</div>
	{/if}
</section>

<style>
	/*
	 * ⭐ F3: THE CARD IS ITS OWN QUERY SUBJECT, NOT THE VIEWPORT. (2026-09-03,
	 * breakpoints pass) Every reusable card sits in layouts of very different
	 * widths — a full-bleed rail card, one of two on `/versions/<rev>`, one
	 * of three in a grid — so a rule keyed to the VIEWPORT is a rule keyed to
	 * the wrong box. `container-type: inline-size` here is the same
	 * mechanism `/apps/<name>`'s own container-query notes already use.
	 *
	 * ⛔ STILL NEEDED EVEN THOUGH THE ROLLUP'S OWN CONTAINER QUERY IS GONE
	 * (F13, 2026-09-03) — `ResourcesCard.svelte`'s own `.rc-type-tag` /
	 * `.rc-pods-word` container query targets THIS `.card-cq` as its nearest
	 * container-type ancestor; removing it here would silently break that
	 * unrelated rule two files away.
	 */
	.card-cq {
		container-type: inline-size;
	}

	/*
	 * ⭐ PR-VIEW FIX PASS, ITEM 11 (2026-09-10). Only reached when the
	 * caller passed `verdictCompact` — the plain single-`verdict` path
	 * above never renders these classes at all, so every other Card caller
	 * is unaffected. `--full` needs `min-width: 0` to be ALLOWED to shrink
	 * below its content size (a flex item defaults to `min-width: auto`,
	 * which is what let it overflow uncapped in the first place); `truncate`
	 * (markup utility class) then has room to actually clip it WITH an
	 * ellipsis instead of a bare overflow cut. `--compact` is hidden until
	 * the card itself narrows past 560px, matching the title-fold threshold
	 * already established two paragraphs up.
	 */
	/* ⛔ 47px AT EVERY WIDTH, EVEN AS A TAP ZONE. app.css's phone-width
	   `.tap-zone { min-height: 32px }` is unlayered, so it beat the
	   `min-h-[47px]` utility on a `titleHref` header: measured 45px on every
	   /environments card at 360/390. This scoped rule outranks it. */
	header.card-header {
		min-height: 47px;
	}
	.card-header-verdict--full {
		min-width: 0;
	}
	.card-header-verdict--compact {
		display: none;
	}
	@container (max-width: 559.98px) {
		.card-header-verdict--full {
			display: none;
		}
		.card-header-verdict--compact {
			display: inline;
		}
	}
</style>
