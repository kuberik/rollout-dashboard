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
	 * APP TILE: one app on the Apps index (/apps), in the two sizes f3 uses (round 8: the other sizes went with the options Luka did not pick).
	 *   card     an app in progress: 16/600 name, the neutral word after its small mark, ONE content line ("4.46.0 → prod"), the strip
	 *   row      a calm app in the quiet list: 40px, no box: badge, name, the strip, the build it runs
	 * The strip is the product's own (PromotionLane `sites film` → EnvRow): the film's pills, the small dot per site, the word only on the
	 * place that is doing something; a multi-site pill opens EnvSitePicker. The card is not one link (it holds the strip's links): the name's
	 * link stretches over the card and the strip sits above it.
	 * Why not AppCard: AppCard is one link with its own mark strip and a hairline; it cannot hold the pill strip's pickers.
	 */

	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import PromotionLane from '$lib/components/PromotionLane.svelte';
	import CauseText from '$lib/components/CauseText.svelte';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark } from '$lib/view-models/wave-mark';
	import HoldKindMark from '../HoldKindMark.svelte';
	import type { Lane, LaneNode } from '$lib/view-models/promotion-lanes';
	import type { CardWord } from '../AppCard.svelte';
	import { toneSolid } from '$lib/view-models/state-tone';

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
		build = null,
		mark = false
	}: {
		kind: 'card' | 'row';
		app: string;
		href: string;
		word: CardWord;
		lane: Lane;
		hrefFor: (n: LaneNode) => string;
		recovered: (n: LaneNode) => boolean;
		rolledBack: (n: LaneNode) => boolean;
		line?: TileLine | null;
		/** the build a calm app runs (row) */
		build?: string | null;
		/** the small filled mark before the word carries the state's hue (the film's mark + word) */
		mark?: boolean;
	} = $props();

	/** the word's mark, in the state's solid (a recovered failure is the hollow ring: it was a failure, it is not one now) */
	const markSolid = $derived(toneSolid(word.state === 'failed' && word.recovered ? 'recovered' : word.state));
	const BADGED = new Set<string>(['held', 'paused', 'approval', 'failed', 'stuck', 'checking', 'deploying']);
	const markHollow = $derived(word.state === 'failed' && !!word.recovered);
	const label = $derived(`${app}: ${word.word}`);
</script>

{#snippet wmark()}{#if mark}{#if BADGED.has(word.state)}<!-- held and paused draw the strip's own badge (WaveMark): one shape in the header and in the strip --><span class="apt-mark-badge" aria-hidden="true" data-apt-mark={word.state}><WaveMark mark={waveMark([{ state: /^rolled/i.test(word.word) ? 'rolledBack' : (word.state as 'held'), recovered: word.state === 'failed' && !!word.recovered }])} /></span>{:else}<span class="apt-mark" class:apt-mark-ring={markHollow} style="--apt-mark: {markSolid}" aria-hidden="true" data-apt-mark={word.state}></span>{/if}{/if}{/snippet}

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
				<span class="apt-cause" data-apt-cause data-hold-kind={line.causeKind ?? undefined}>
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
		<span class="apt-run" data-apt-build>{build ?? ''}</span>
	</li>
{:else}
	<li class="apt apt-box apt-card tap-zone apt-tone-f" data-app-card={app} data-app-word={word.word} data-apt-kind="card">
		<div class="apt-head">
			<span class="apt-id"><AppGlyph name={app} size={24} />{@render name('apt-name-card')}</span>
			<span class="apt-word text-fg-muted" data-app-card-word>{@render wmark()}{word.word}</span>
		</div>
		{@render theLine()}
		<div class="apt-bottom">{@render strip()}</div>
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
	/* ?opt=wavemark: the strip drops its words, so the node's count ("1 of 3") rides beside its one mark, as on a phone */
	.apt-strip :global(.env-count-phone) { display: inline-flex; }
	.apt-strip :global(.env-count-phone .env-word) { display: inline; }
	.apt-row .apt-strip { flex: none; width: 100%; }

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
	.apt-name-card { font-size: 16px; line-height: 24px; font-weight: 600; }
	.apt-name-row { font-size: 14px; line-height: 20px; font-weight: 500; }
	.apt-word { flex: none; font-size: 13px; line-height: 20px; font-weight: 500; }

	.apt-card { padding: 20px; gap: 12px; }
	.apt-bottom { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-top: auto; padding-top: 4px; }
	.apt-line { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 12px; row-gap: 2px; margin: 0; font-size: 14px; line-height: 20px; min-width: 0; }
	.apt-move { display: inline-flex; align-items: baseline; gap: 6px; flex-wrap: wrap; min-width: 0; color: var(--k-fg-muted); }
	.apt-build { font-family: var(--font-mono); font-size: 13px; color: var(--k-fg); font-variant-numeric: tabular-nums; }
	.apt-struck { color: var(--k-fg-subtle); text-decoration: line-through; }
	.apt-arrow { color: var(--k-fg-subtle); }
	.apt-cause { font-weight: 500; }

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
		.apt-strip :global(.env-box--link) { position: relative; }
		.apt-strip :global(.env-box--link)::after { content: ''; position: absolute; inset: -9px -2px; z-index: 1; }
		.apt-row { grid-template-columns: minmax(0, 1fr) auto; row-gap: 6px; padding: 8px 4px; }
		.apt-row .apt-strip { grid-column: 1 / -1; grid-row: 2; }
		.apt-card { padding: 16px; }
	}

	/* the film strip everywhere: the hairline joins between pills at every card width, and the pill that is doing something is raised
	   (surface + strong edge, film5.js `f4-here`) while a calm pill sits on its fill */
	.apt-strip :global(.env-row) { --env-gap: 16px; column-gap: 16px; }
	.apt-strip :global(.env-cell--flow + .env-cell--flow::before) { display: block; background-color: var(--k-line-strong); }
	.apt-strip :global(.env-box:has(svg[data-kinds*='failed'], svg[data-kinds*='held'], svg[data-kinds*='deploying'], svg[data-kinds*='checking'], svg[data-kinds*='stuck'], svg[data-kinds*='paused'], svg[data-kinds*='rolledBack'])) {
		background-color: var(--k-surface);
		border-color: var(--k-line-strong);
		box-shadow: 0 1px 2px color-mix(in oklab, var(--k-fg) 8%, transparent);
	}
	.apt-strip :global(.env-box:has(svg[data-kinds*='failed'], svg[data-kinds*='held'], svg[data-kinds*='deploying'], svg[data-kinds*='checking'], svg[data-kinds*='stuck'], svg[data-kinds*='paused'], svg[data-kinds*='rolledBack']) .env-name) { color: var(--k-fg); }
	/* round 7 (?opt=f*): neutral edges and surfaces everywhere (the c1 treatment), the word in neutral ink, its hue on an 8px mark */
	.apt-tone-f .apt-cause { color: var(--k-fg); }
	.apt-tone-f .apt-word { display: inline-flex; align-items: center; gap: 8px; }
	.apt-mark { flex: none; width: 8px; height: 8px; border-radius: 9999px; background: var(--apt-mark); }
	.apt-mark-ring { background: transparent; box-shadow: inset 0 0 0 1.5px var(--apt-mark); }
	.apt-mark-badge { display: inline-flex; flex: none; }
	/* AD r7 R7-AD-6/10: f cards on the scale: 16 padding, the card name role (16/600); the mark leads the word */
	.apt-tone-f.apt-card { padding: 16px; gap: 12px; }
	.apt-tone-f .apt-id { gap: 12px; }
</style>
