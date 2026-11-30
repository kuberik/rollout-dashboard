<svelte:options runes={true} />

<script lang="ts" module>
	/** the one content line a card carries: the build moving and where to (mono build, arrow, place), then what holds it */
	export type TileLine = { build?: string | null; where?: string | null; cause?: readonly CausePart[] | null; struck?: string | null };
	/** a failing app's evidence: the check that fails (an id, mono), its message, and when the failure began */
	export type TileFailure = { check: string | null; message: string | null; since: string | null };
	export type TileAction = { href: string; label: string; primary: boolean };
	import type { CausePart } from '$lib/view-models/gate-label';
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
	import PromotionLane from '$lib/components/PromotionLane.svelte';
	import CauseText from '$lib/components/CauseText.svelte';
	import { UndoOutline } from 'flowbite-svelte-icons';
	import type { Lane, LaneNode } from '$lib/view-models/promotion-lanes';
	import type { CardWord, CardEnv } from '../AppCard.svelte';
	import SiteMark from '$lib/components/SiteMark.svelte';
	import { toneInk } from '$lib/view-models/state-tone';
	import { formatTimeAgoCompact } from '$lib/utils';

	let {
		kind,
		app,
		href,
		word,
		lane,
		envs = [],
		hrefFor,
		recovered,
		rolledBack,
		line = null,
		failure = null,
		action = null,
		build = null,
		ago = null,
		wide = false
	}: {
		kind: 'lead' | 'card' | 'row' | 'tile' | 'preview';
		app: string;
		href: string;
		word: CardWord;
		lane: Lane;
		/** the compact marks (tile only) */
		envs?: CardEnv[];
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
	} = $props();

	const calm = $derived(word.state === 'behind' || word.state === 'newest' || word.state === 'none');
	const ink = $derived(word.state === 'failed' && word.recovered ? toneInk('recovered') : calm ? 'text-fg-muted' : toneInk(word.state));
	const since = $derived(failure?.since ? formatTimeAgoCompact(failure.since) : null);
	const label = $derived(`${app}: ${word.word}`);
</script>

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
			{#if line.cause?.length}<span class="apt-cause {ink}" data-apt-cause><CauseText parts={line.cause} /></span>{/if}
		</p>
	{/if}
{/snippet}

{#if kind === 'row'}
	<li class="apt apt-row tap-zone" data-app-card={app} data-app-word={word.word} data-apt-kind="row">
		<span class="apt-id"><AppGlyph name={app} size={20} />{@render name('apt-name-row')}</span>
		{@render strip()}
		<span class="apt-run" data-apt-build>{build ?? ''}</span>
	</li>
{:else if kind === 'tile'}
	<li class="apt apt-box apt-tile tap-zone" data-app-card={app} data-app-word={word.word} data-apt-kind="tile">
		<span class="apt-id"><AppGlyph name={app} size={20} />{@render name('apt-name-row')}</span>
		<span class="apt-marks" aria-hidden="true" title={envs.map((e) => e.label).join(' → ')}>
			{#each envs as e, i (e.key)}{#if i}<span class="apt-wire"></span>{/if}{#each e.sites as s (s.key)}<SiteMark state={s.state} recovered={s.recovered} />{/each}{/each}
		</span>
		<span class="apt-run" data-apt-build>{build ?? ''}</span>
	</li>
{:else if kind === 'preview'}
	<li class="apt apt-box apt-preview tap-zone" class:apt-wide={wide} class:apt-preview-hot={word.state === 'failed'} data-app-card={app} data-app-word={word.word} data-apt-kind="preview">
		<div class="apt-canvas">
			{@render strip()}
			{#if failure}<p class="apt-fail-mini"><span class="apt-check">{failure.check ?? ''}</span>{#if failure.message}<span class="text-fg-muted">{failure.message}</span>{/if}</p>{:else}{@render theLine()}{/if}
		</div>
		<div class="apt-foot">
			<span class="apt-id"><AppGlyph name={app} size={24} />{@render name('apt-name-card')}</span>
			<span class="apt-word {ink}" data-app-card-word>{word.word}</span>
		</div>
		<div class="apt-meta">
			<span class="apt-run" data-apt-build>{build ?? ''}</span>
			{#if since}<span>for {since}</span>{:else if ago}<span>{ago}</span>{/if}
			{#if action}<a href={action.href} class="btn btn-sm {action.primary ? 'btn-primary' : 'btn-secondary'} apt-act" data-action="rollback" data-primary={action.primary ? '' : undefined}><UndoOutline class="h-4 w-4" aria-hidden="true" />{action.label}</a>{/if}
		</div>
	</li>
{:else}
	<li class="apt apt-box apt-{kind} tap-zone" data-app-card={app} data-app-word={word.word} data-apt-kind={kind}>
		<div class="apt-head">
			<span class="apt-id"><AppGlyph name={app} size={kind === 'lead' ? 32 : 24} />{@render name(kind === 'lead' ? 'apt-name-lead' : 'apt-name-card')}</span>
			<span class="apt-word {ink}" class:apt-word-lead={kind === 'lead'} data-app-card-word>{word.word}</span>
		</div>
		{#if kind === 'lead' && failure}
			<p class="apt-fail" data-apt-failure>
				{#if failure.check}<span class="apt-check">{failure.check}</span>{/if}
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
		border-radius: 12px;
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
		grid-template-columns: minmax(180px, 2fr) minmax(0, 5fr) minmax(88px, 1fr);
		align-items: center;
		column-gap: 24px;
		min-height: 40px;
		padding: 4px 12px;
		border-radius: 8px;
	}
	.apt-row:hover { background: color-mix(in oklab, var(--k-subtle) 70%, transparent); }
	.apt-run { font-family: var(--font-mono); font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); text-align: right; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
	@media (max-width: 639.98px) {
		.apt-row { grid-template-columns: minmax(0, 1fr) auto; row-gap: 6px; padding: 8px 4px; }
		.apt-row .apt-strip { grid-column: 1 / -1; grid-row: 2; }
		.apt-lead { padding: 20px; }
		.apt-card { padding: 16px; }
	}

	/* opt1: the calm app as a one-line tile */
	.apt-tile { flex-direction: row; align-items: center; gap: 12px; padding: 0 16px; min-height: 52px; border-radius: 10px; }
	.apt-tile .apt-id { flex: 1 0 auto; max-width: 70%; }
	.apt-marks { display: inline-flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; row-gap: 2px; flex: 0 1 auto; min-width: 0; }
	.apt-marks > :global(span:not(.apt-wire)) { width: 12px; height: 16px; }
	.apt-wire { flex: none; width: 8px; height: 1px; margin: 0 3px; background: var(--k-line-strong); }
	.apt-tile .apt-run { flex: none; min-width: 64px; }

	/* opt2: a project card, the strip on a quiet canvas above the name */
	.apt-preview { overflow: hidden; }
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
</style>
