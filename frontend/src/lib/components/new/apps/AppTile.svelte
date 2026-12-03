<svelte:options runes={true} />

<script lang="ts" module>
	/** the one content line a card carries: the build moving and where to (mono build, arrow, place), then what holds it */
	export type TileLine = { build?: string | null; where?: string | null; cause?: readonly CausePart[] | null; struck?: string | null; /** r5: the kind of thing that holds (apps-index `holdKindIndex`), drawn as its GateRecord mark before the cause */ causeKind?: HoldKind | null };
	/** a failing app's evidence: the check that fails (an id, mono), its message, and when the failure began */
	export type TileFailure = { check: string | null; message: string | null; since: string | null; /** the change that brought the failing build (the lead card draws it) */ change?: { build: string | null; title: string | null; ref: string | null; who: string | null } | null };
	export type TileAction = { href: string; label: string; primary: boolean };
	import type { CausePart } from '$lib/view-models/gate-label';
	import type { HoldKind } from './apps-index';
</script>

<script lang="ts">
	/**
	 * APP TILE — one app on the Apps index, at the weight its state earns (ship lane "apps-v2", 2026-11-30; owner on v1: "too dense …
	 * doesn't look like a premium interface … too bland": 23 equal cards with a divider and a repeated strip, so nothing led).
	 * Role: the index's ONE app object, in five sizes, so a failing app, a held app and a calm app are the same thing at different weight:
	 *   lead     a failing app: 21/600 name, 16/500 state word, the failing check and its age, the strip, Roll back (the page's one primary on
	 *            the most urgent app, quiet elsewhere)
	 *   card     a held / moving app: 16/600 name, the word, ONE content line ("4.46.0 → production · Held by payments-svc"), the strip
	 *   row      a calm app in the quiet list: 40px, no box: badge, name, the strip, the build it runs
	 *   tile     (?opt=1) a calm app as a compact one-line tile in a denser grid
	 *   preview  (?opt=2) a project card: the strip drawn on a quiet canvas above the name, as a project grid shows its preview
	 * The strip is the product's own (PromotionLane `sites film` → EnvRow): the film's pills, the small dot per site, the word only on the
	 * place that is doing something; a multi-site pill opens EnvSitePicker. The card is not one link (it holds the strip's links and the
	 * button): the name's link stretches over the card and the strip and the button sit above it.
	 * Why not AppCard: AppCard is one link with its own mark strip and a hairline; it cannot hold a button or the pill strip's pickers.
	 * Borrows EnvTile's 21/600 name (the environments index) and the film's pill strip. Nothing animates on first paint.
	 */
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import PromotionLane from '$lib/components/PromotionLane.svelte';
	import CauseText from '$lib/components/CauseText.svelte';
	import { UndoOutline } from 'flowbite-svelte-icons';
	import HoldKindMark from '../HoldKindMark.svelte';
	import type { Lane, LaneNode } from '$lib/view-models/promotion-lanes';
	import type { CardWord } from '../AppCard.svelte';
	import { toneInk, toneSolid } from '$lib/view-models/state-tone';
	import { formatTimeAgoCompact } from '$lib/utils';

	let {
		kind,
		app,
		href,
		word,
		lane,
		hrefFor,
		recovered,
		rolledBack,
		line = null,
		failure = null,
		action = null,
		build = null,
		ago = null,
		wide = false,
		hero = false,
		tone = 'base',
		mark = false,
		showWord = true
	}: {
		kind: 'lead' | 'card' | 'row' | 'tile' | 'preview';
		app: string;
		href: string;
		word: CardWord;
		lane: Lane;
		hrefFor: (n: LaneNode) => string;
		recovered: (n: LaneNode) => boolean;
		rolledBack: (n: LaneNode) => boolean;
		line?: TileLine | null;
		failure?: TileFailure | null;
		action?: TileAction | null;
		/** the build a calm app runs (row, tile, preview) */
		build?: string | null;
		/** when the app last changed (preview) */
		ago?: string | null;
		/** (preview) a failing app's card takes two tracks where the grid has them */
		wide?: boolean;
		/** (lead) the most urgent failing app: the page's one lead object (two tracks, the danger surface) */
		hero?: boolean;
		/** round 6 colour options (?opt=c1|c2|c3, apps-index ORDER_OPTS): base = today; c1 marks only (no tinted area, neutral edges);
		 *  c2 state hairline (failing cards keep a danger hairline, no fill); c3 one lit object (only the lead keeps its danger surface).
		 *  In every option the hold's cause is neutral ink: the state word already carries the hue (say it once) */
		tone?: 'base' | 'c1' | 'c2' | 'c3' | 'f';
		/** round 7 (?opt=f1|f2|f3, Luka 2026-12-03 "i'm more not liking the colored text"): the state word is NEUTRAL ink and a small filled
		 *  mark before it carries the hue (the film's mark + word). `word: false` drops the word where the section title already says it (Failing). */
		mark?: boolean;
		showWord?: boolean;
	} = $props();

	const calm = $derived(word.state === 'behind' || word.state === 'newest' || word.state === 'none');
	const ink = $derived(tone === 'f' ? 'text-fg-muted' : word.state === 'failed' && word.recovered ? toneInk('recovered') : calm ? 'text-fg-muted' : toneInk(word.state));
	/** round 7: the word's mark, in the state's solid (a recovered failure is the hollow ring: it was a failure, it is not one now) */
	const markSolid = $derived(toneSolid(word.state === 'failed' && word.recovered ? 'recovered' : word.state));
	const markHollow = $derived(word.state === 'failed' && !!word.recovered);
	const since = $derived(failure?.since ? formatTimeAgoCompact(failure.since) : null);
	const label = $derived(`${app}: ${word.word}`);
	/** AD r6 R6-DES-7: an app that never released has no deploy, so c3's "most recent deploy" age is not printed for it (its rows sink below the dated ones) */
	const calmNone = $derived(word.state === 'none');
</script>

{#snippet wmark()}{#if mark}{#if word.state === 'paused'}<!-- AD r7 R7-AD-2: Paused is not Held: its own shape, the pause bars --><span class="apt-mark-pause" style="--apt-mark: {markSolid}" aria-hidden="true" data-apt-mark="paused"><i></i><i></i></span>{:else}<span class="apt-mark" class:apt-mark-ring={markHollow} style="--apt-mark: {markSolid}" aria-hidden="true" data-apt-mark={word.state}></span>{/if}{/if}{/snippet}

{#snippet fmark()}{#if tone === 'f' && word.state === 'failed'}<!-- AD r7 R7-AD-1: a failing app's own mark before its glyph, the held rows' mark slot --><span class="apt-mark" class:apt-mark-ring={markHollow} style="--apt-mark: {markSolid}" aria-hidden="true" data-apt-mark="failed"></span>{/if}{/snippet}

{#snippet strip()}
	<div class="apt-strip" data-apt-strip><PromotionLane {lane} {hrefFor} sites film {recovered} {rolledBack} /></div>
{/snippet}

{#snippet name(cls: string)}
	<a class="apt-link tap-link {cls}" {href} aria-label={label} data-app-link={app}>{app}</a>
{/snippet}

{#snippet theLine()}
	{#if line && (line.build || line.cause?.length)}
		<p class="apt-line" data-apt-line>
			{#if line.build}
				<span class="apt-move">
					{#if line.struck}<span class="apt-build apt-struck">{line.struck}</span><span class="apt-arrow" aria-hidden="true">→</span>{/if}
					<span class="apt-build">{line.build}</span>{#if line.where}{#if line.struck}<span class="apt-where">in {line.where}</span>{:else}<span class="apt-arrow" aria-hidden="true">→</span><span class="apt-where">{line.where}</span>{/if}{/if}
				</span>
			{/if}
			{#if line.cause?.length}
				<span class="apt-cause {tone === 'base' ? ink : ''}" data-apt-cause data-hold-kind={line.causeKind ?? undefined}>
					{#if line.causeKind}<HoldKindMark kind={line.causeKind} />{/if}<CauseText parts={line.cause} />
				</span>
			{/if}
		</p>
	{/if}
{/snippet}

{#if kind === 'row'}
	<li class="apt apt-row tap-zone" data-app-card={app} data-app-word={word.word} data-apt-kind="row">
		<span class="apt-id"><AppGlyph name={app} size={20} />{@render name('apt-name-row')}</span>
		{@render strip()}
		<!-- c3 orders the calm list by most recent deploy: the row shows that key, or the order reads as random -->
		<span class="apt-run" data-apt-build>{build ?? ''}{#if tone === 'c3' && ago && !calmNone}<span class="apt-ago" data-apt-ago>{' · '}{ago}</span>{/if}</span>
	</li>
{:else if kind === 'tile'}
	<li class="apt apt-box apt-tile tap-zone" data-app-card={app} data-app-word={word.word} data-apt-kind="tile">
		<span class="apt-id"><AppGlyph name={app} size={20} />{@render name('apt-name-row')}</span>
		{@render strip()}
	</li>
{:else if kind === 'preview'}
	<li class="apt apt-box apt-preview tap-zone" class:apt-wide={wide} class:apt-preview-hot={word.state === 'failed'} data-app-card={app} data-app-word={word.word} data-apt-kind="preview">
		<div class="apt-canvas">
			{@render strip()}
			{#if failure}<p class="apt-fail-mini"><span class="apt-check" title={failure.check ?? undefined}>{failure.check?.startsWith(app + '-') ? failure.check.slice(app.length + 1) : (failure.check ?? '')}</span>{#if failure.message}<span class="text-fg-muted">{failure.message}</span>{/if}</p>{:else}{@render theLine()}{/if}
		</div>
		<div class="apt-foot">
			<span class="apt-id"><AppGlyph name={app} size={24} />{@render name('apt-name-card')}</span>
			<span class="apt-word {ink}" data-app-card-word>{word.word}</span>
		</div>
		<div class="apt-meta">
			{#if build}<span class="apt-run" data-apt-build>runs {build}</span>{/if}
			{#if since}<span>for {since}</span>{:else if ago}<span>{ago}</span>{/if}
			{#if action}<a href={action.href} class="btn btn-sm {action.primary ? 'btn-primary' : 'btn-secondary'} apt-act" data-action="rollback" data-primary={action.primary ? '' : undefined}><UndoOutline class="h-4 w-4" aria-hidden="true" />{action.label}</a>{/if}
		</div>
	</li>
{:else if hero && failure}
	<!-- AD r5 A1: the lead failing app is ONE full-width row: who and why on the left, its strip on the right on the same band, the change and
	     the page's one primary Roll back underneath (was: a two-row card whose strip floated on ~260px of dotted ground) -->
	<li class="apt apt-box apt-lead apt-hero tap-zone apt-hot apt-tone-{tone}" data-app-card={app} data-app-word={word.word} data-apt-kind="lead">
		<div class="apt-hero-main">
			<div class="apt-hero-facts">
				<span class="apt-id">{@render fmark()}<AppGlyph name={app} size={32} />{@render name('apt-name-lead')}{#if showWord}<span class="apt-word apt-word-lead {ink}" data-app-card-word>{@render wmark()}{word.word}</span>{/if}</span>
				<p class="apt-fail" data-apt-failure style="flex-direction: column-reverse">
					{#if failure.check}<span class="apt-check" title={failure.check}>{failure.check.startsWith(app + '-') ? failure.check.slice(app.length + 1) : failure.check}</span>{/if}
					{#if failure.message || since}<span class="apt-msg">{failure.message ?? ''}{#if since}<span class="apt-since">{failure.message ? ' · ' : ''}for {since}</span>{/if}</span>{/if}
				</p>
			</div>
			{@render strip()}
		</div>
		{#if failure.change?.title || action}
			<div class="apt-hero-foot">
				{#if failure.change?.title}
					<p class="apt-change" data-apt-change>
						{#if failure.change.build}<span class="apt-build">{failure.change.build}</span>{/if}
						<span class="apt-change-title">{failure.change.title}</span>
						{#if failure.change.ref}<span class="apt-ref">{failure.change.ref}</span>{/if}
						{#if failure.change.who}<span class="apt-who"><Avatar name={failure.change.who} size={16} />{failure.change.who}</span>{/if}
					</p>
				{/if}
				{#if action}<a href={action.href} class="btn btn-sm {action.primary ? 'btn-primary' : 'btn-secondary'} apt-act" data-action="rollback" data-primary={action.primary ? '' : undefined}><UndoOutline class="h-4 w-4" aria-hidden="true" />{action.label}</a>{/if}
			</div>
		{/if}
	</li>
{:else}
	<li class="apt apt-box apt-{kind} tap-zone apt-tone-{tone}" class:apt-hero={hero} class:apt-hot={word.state === 'failed' && !word.recovered} data-app-card={app} data-app-word={word.word} data-apt-kind={kind}>
		<div class="apt-head">
			<span class="apt-id">{@render fmark()}<AppGlyph name={app} size={kind === 'lead' && tone !== 'f' ? 32 : 24} />{@render name(kind === 'lead' && tone !== 'f' ? 'apt-name-lead' : 'apt-name-card')}</span>
			{#if showWord}<span class="apt-word {ink}" class:apt-word-lead={kind === 'lead'} data-app-card-word>{@render wmark()}{word.word}</span>{/if}
		</div>
		{#if kind === 'lead' && failure}
			<p class="apt-fail" data-apt-failure style="flex-direction: column-reverse">
				{#if failure.check}<span class="apt-check" title={failure.check}>{failure.check.startsWith(app + '-') ? failure.check.slice(app.length + 1) : failure.check}</span>{/if}
				{#if failure.message || since}<span class="apt-msg">{failure.message ?? ''}{#if since}<span class="apt-since">{failure.message ? ' · ' : ''}for {since}</span>{/if}</span>{/if}
			</p>
		{:else}
			{@render theLine()}
		{/if}
			<div class="apt-bottom">
				{@render strip()}
				{#if action}<a href={action.href} class="btn btn-sm {action.primary ? 'btn-primary' : 'btn-secondary'} apt-act" data-action="rollback" data-primary={action.primary ? '' : undefined}><UndoOutline class="h-4 w-4" aria-hidden="true" />{action.label}</a>{/if}
			</div>
	</li>
{/if}

<style>
	.apt { list-style: none; min-width: 0; }
	/* the name is the tile's one .tap-link (app.css .tap-zone: its ::after covers the tile, the strip's pills and the button stay raised) */
	.apt-link { color: var(--k-fg); text-decoration: none; min-width: 0; overflow-wrap: break-word; }
	.apt-strip { position: relative; z-index: 1; flex: 1 1 280px; }
	.apt-strip { min-width: 0; }
	/* the tile's state column carries the ONE word; the strip keeps its marks (say each fact once) */
	.apt-strip :global(.env-word), .apt-strip :global(.env-word-slot) { display: none; }
	.apt-row .apt-strip, .apt-canvas .apt-strip { flex: none; width: 100%; }

	/* the boxed sizes: no inner divider, a softer edge, more room */
	.apt-box {
		display: flex;
		flex-direction: column;
		border: 1px solid color-mix(in oklab, var(--k-line) 72%, transparent);
		border-radius: 8px;
		background: var(--k-surface);
		transition: border-color 160ms ease, box-shadow 160ms ease;
	}
	:global(.dark) .apt-box { border-color: color-mix(in oklab, var(--k-line) 80%, transparent); }
	.apt-box:hover { border-color: var(--k-line-strong); box-shadow: 0 1px 2px color-mix(in oklab, var(--k-fg) 6%, transparent); }
	.apt-id { display: flex; align-items: center; gap: 12px; min-width: 0; }
	.apt-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-width: 0; }
	.apt-name-lead { font-size: 21px; line-height: 28px; font-weight: 600; letter-spacing: -0.01em; }
	.apt-name-card { font-size: 16px; line-height: 24px; font-weight: 600; }
	.apt-name-row { font-size: 14px; line-height: 20px; font-weight: 500; }
	.apt-word { flex: none; font-size: 13px; line-height: 20px; font-weight: 500; }
	.apt-word-lead { font-size: 16px; line-height: 24px; }
	.apt-since { color: var(--k-fg-subtle); font-weight: 400; font-variant-numeric: tabular-nums; }

	.apt-lead { padding: 24px; gap: 16px; }
	.apt-card { padding: 20px; gap: 12px; }
	.apt-bottom { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-top: auto; padding-top: 4px; }
	.apt-fail { display: flex; flex-direction: column; row-gap: 2px; margin: 0; min-width: 0; }
	.apt-check { font-family: var(--font-mono); font-size: 12px; line-height: 20px; color: var(--k-fg); overflow-wrap: anywhere; }
	.apt-msg { font-size: 14px; line-height: 20px; color: var(--k-fg-muted); }
	.apt-line { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 12px; row-gap: 2px; margin: 0; font-size: 14px; line-height: 20px; min-width: 0; }
	.apt-move { display: inline-flex; align-items: baseline; gap: 6px; flex-wrap: wrap; min-width: 0; color: var(--k-fg-muted); }
	.apt-build { font-family: var(--font-mono); font-size: 13px; color: var(--k-fg); font-variant-numeric: tabular-nums; }
	.apt-struck { color: var(--k-fg-subtle); text-decoration: line-through; }
	.apt-arrow { color: var(--k-fg-subtle); }
	.apt-cause { font-weight: 500; }
	.apt-act { flex: none; gap: 8px; }

	/* the quiet list: one 40px row per app, no box, hairlines between rows */
	.apt-row {
		display: grid;
		grid-template-columns: minmax(180px, 2fr) minmax(0, 4fr) minmax(96px, max-content);
		align-items: center;
		column-gap: 24px;
		min-height: 40px;
		padding: 4px 12px;
		border-radius: 8px;
	}
	/* prod is the last pill of every strip, so the strips end on one right edge beside the build: prod reads down one column */
	@media (min-width: 640px) { .apt-row .apt-strip :global(.env-row) { justify-content: flex-end; } }
	.apt-row:hover { background: color-mix(in oklab, var(--k-subtle) 70%, transparent); }
	.apt-run { font-family: var(--font-mono); font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); text-align: right; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
	@media (max-width: 639.98px) {
		/* AD r5 X1: 44px touch targets on the phone: Roll back is 44 tall; a strip pill's link reaches 44 (its 28px box keeps its size) */
		.apt-act { min-height: 44px; }
		.apt-strip :global(.env-box--link) { position: relative; }
		.apt-strip :global(.env-box--link)::after { content: ''; position: absolute; inset: -9px -2px; z-index: 1; }
		.apt-row { grid-template-columns: minmax(0, 1fr) auto; row-gap: 6px; padding: 8px 4px; }
		.apt-row .apt-strip { grid-column: 1 / -1; grid-row: 2; }
		.apt-lead { padding: 20px; }
		.apt-card { padding: 16px; }
	}

	/* opt1: the calm app as a one-line tile */
	.apt-tile { flex-direction: row; align-items: center; gap: 12px; padding: 0 16px; min-height: 52px; }
	.apt-tile .apt-id { flex: 0 1 auto; }
	.apt-tile .apt-strip :global(.env-row) { justify-content: flex-end; }

	/* opt2: a project card, the strip on a quiet canvas above the name */
	.apt-preview { overflow: hidden; }
	/* a calm app's canvas holds only its strip: a short band, not an empty field */
	.apt-canvas:not(:has(p)) { min-height: 76px; padding: 16px 20px; }
	.apt-canvas {
		display: flex; flex-direction: column; justify-content: center; gap: 12px;
		min-height: 120px; padding: 20px;
		background-color: var(--k-ground);
		background-image: radial-gradient(color-mix(in oklab, var(--k-fg) 9%, transparent) 1px, transparent 1px);
		background-size: 16px 16px;
		border-bottom: 1px solid color-mix(in oklab, var(--k-line) 60%, transparent);
	}
	.apt-preview-hot .apt-canvas { background-color: color-mix(in oklab, var(--k-danger-solid, #e5484d) 5%, var(--k-ground)); }
	.apt-fail-mini { display: flex; flex-wrap: wrap; column-gap: 8px; margin: 0; font-size: 13px; line-height: 20px; }
	.apt-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 20px 4px; }
	.apt-meta { display: flex; align-items: center; gap: 12px; padding: 0 20px 16px 56px; min-height: 36px; font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); }
	.apt-meta .apt-run { text-align: left; }
	.apt-meta .apt-act { margin-left: auto; }
	/* the film strip everywhere: the hairline joins between pills at every card width, and the pill that is doing something is raised
	   (surface + strong edge, film5.js `f4-here`) while a calm pill sits on its fill */
	.apt-strip :global(.env-row) { --env-gap: 16px; column-gap: 16px; }
	.apt-strip :global(.env-cell--flow + .env-cell--flow::before) { display: block; background-color: var(--k-line-strong); }
	.apt-strip :global(.env-box:has(svg[data-kinds*='failed'], svg[data-kinds*='held'], svg[data-kinds*='deploying'], svg[data-kinds*='checking'], svg[data-kinds*='stuck'])) {
		background-color: var(--k-surface);
		border-color: var(--k-line-strong);
		box-shadow: 0 1px 2px color-mix(in oklab, var(--k-fg) 8%, transparent);
	}
	.apt-strip :global(.env-box:has(svg[data-kinds*='failed'], svg[data-kinds*='held'], svg[data-kinds*='deploying'], svg[data-kinds*='checking'], svg[data-kinds*='stuck']) .env-name) { color: var(--k-fg); }
	/* a failing card's edge carries its state; the most urgent one is the page's lead object, on the danger surface */
	.apt-hot { border-color: color-mix(in oklab, var(--k-danger-solid) 30%, var(--k-line)); }
	.apt-hero { background: color-mix(in oklab, var(--k-danger-solid) 4%, var(--k-surface)); border-color: color-mix(in oklab, var(--k-danger-solid) 45%, var(--k-line)); padding: 28px; gap: 20px; }
	.apt-hero .apt-name-lead { font-size: 24px; line-height: 32px; }
	.apt-hero .apt-msg { font-size: 16px; line-height: 24px; color: var(--k-fg); }
	.apt-hero .apt-word-lead { font-size: 16px; }
	:global(.dark) .apt-hero { background: color-mix(in oklab, var(--k-danger-solid) 8%, var(--k-surface)); }
	/* the hero's facts sit at its top, the change that brought the failing build and the strip at its foot: air between, not a gap after */
	/* AD r5 A1: the hero is one band: facts left, strip right (vertically centred on the facts), the change + Roll back foot below a hairline */
	.apt-hero-main { display: flex; align-items: center; justify-content: space-between; gap: 16px 32px; flex-wrap: wrap; min-width: 0; }
	.apt-hero-facts { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
	/* the strip is size-contained (no intrinsic width): it gets a basis, and draws from the right edge */
	.apt-hero-main .apt-strip { flex: 0 1 26rem; }
	.apt-hero-main .apt-strip :global(.env-row) { justify-content: flex-end; }
	@media (max-width: 639.98px) { .apt-hero-main .apt-strip { flex-basis: 100%; } .apt-hero-main .apt-strip :global(.env-row) { justify-content: flex-start; } }
	.apt-hero .apt-id { flex-wrap: wrap; row-gap: 4px; }
	.apt-hero .apt-id .apt-word { margin-left: 4px; }
	.apt-hero-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px 16px; flex-wrap: wrap; padding-top: 16px; border-top: 1px solid color-mix(in oklab, var(--k-danger-solid) 18%, transparent); }
	.apt-hero-foot .apt-act { margin-left: auto; }
	.apt-change { display: flex; flex-wrap: wrap; align-items: center; column-gap: 12px; row-gap: 4px; margin: 0; min-width: 0; font-size: 14px; line-height: 20px; }
	.apt-change-title { color: var(--k-fg); font-weight: 500; }
	.apt-ref { font-family: var(--font-mono); font-size: 12px; color: var(--k-fg-subtle); }
	/* round 6 colour options (see `tone`) */
	.apt-tone-c1.apt-hot, .apt-tone-c3.apt-hot:not(.apt-hero) { border-color: color-mix(in oklab, var(--k-line) 72%, transparent); }
	:global(.dark) .apt-tone-c1.apt-hot, :global(.dark) .apt-tone-c3.apt-hot:not(.apt-hero) { border-color: color-mix(in oklab, var(--k-line) 80%, transparent); }
	.apt-tone-c1.apt-hero, .apt-tone-c2.apt-hero, :global(.dark) .apt-tone-c1.apt-hero, :global(.dark) .apt-tone-c2.apt-hero { background: var(--k-surface); }
	.apt-tone-c1 .apt-hero-foot, .apt-tone-c2 .apt-hero-foot { border-top-color: color-mix(in oklab, var(--k-line) 72%, transparent); }
	.apt-tone-c2.apt-hot:not(.apt-hero) { border-color: color-mix(in oklab, var(--k-danger-solid) 35%, var(--k-line)); }
	/* AD r6 R6-DES-6/9: `.dark .apt-box` outranks the hot edges, so in dark the lead lost its hairline (c2) and its surface (c3); the lead's edge is the strongest one */
	:global(.dark) .apt-tone-c2.apt-hot:not(.apt-hero) { border-color: color-mix(in oklab, var(--k-danger-solid) 40%, var(--k-line)); }
	:global(.dark) .apt-tone-c2.apt-hero, :global(.dark) .apt-tone-c3.apt-hero { border-color: color-mix(in oklab, var(--k-danger-solid) 55%, var(--k-line)); }
	:global(.dark) .apt-tone-c3.apt-hero { background: color-mix(in oklab, var(--k-danger-solid) 12%, var(--k-surface)); }
	.apt-ago { font-family: var(--font-sans); }
	/* round 7 (?opt=f*): neutral edges and surfaces everywhere (the c1 treatment), the word in neutral ink, its hue on an 8px mark */
	.apt-tone-f.apt-hot, :global(.dark) .apt-tone-f.apt-hot { border-color: color-mix(in oklab, var(--k-line) 72%, transparent); }
	:global(.dark) .apt-tone-f.apt-hot { border-color: color-mix(in oklab, var(--k-line) 80%, transparent); }
	.apt-tone-f.apt-hero, :global(.dark) .apt-tone-f.apt-hero { background: var(--k-surface); border-color: color-mix(in oklab, var(--k-line) 72%, transparent); }
	:global(.dark) .apt-tone-f.apt-hero { border-color: color-mix(in oklab, var(--k-line) 80%, transparent); }
	.apt-tone-f .apt-hero-foot { border-top-color: color-mix(in oklab, var(--k-line) 72%, transparent); }
	.apt-tone-f .apt-cause { color: var(--k-fg); }
	.apt-tone-f .apt-word { display: inline-flex; align-items: center; gap: 8px; }
	.apt-mark { flex: none; width: 8px; height: 8px; border-radius: 9999px; background: var(--apt-mark); }
	.apt-mark-ring { background: transparent; box-shadow: inset 0 0 0 1.5px var(--apt-mark); }
	.apt-mark-pause { flex: none; display: inline-flex; gap: 2px; width: 8px; height: 8px; }
	.apt-mark-pause i { width: 3px; height: 8px; border-radius: 1px; background: var(--apt-mark); }
	/* AD r7 R7-AD-6/10: f cards on the scale: 16 padding, the card name role (16/600) for every card but the one lead; the mark leads the id */
	.apt-tone-f.apt-card, .apt-tone-f.apt-lead:not(.apt-hero) { padding: 16px; gap: 12px; }
	.apt-tone-f.apt-hero { padding: 16px; gap: 16px; }
	.apt-tone-f .apt-id { gap: 12px; }
	.apt-tone-c1 .apt-cause, .apt-tone-c2 .apt-cause, .apt-tone-c3 .apt-cause { color: var(--k-fg); }
	.apt-who { display: inline-flex; align-items: center; gap: 6px; color: var(--k-fg-muted); font-size: 12px; }
</style>
