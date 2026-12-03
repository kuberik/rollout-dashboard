<svelte:options runes={true} />

<script lang="ts" module>
	import type { Lane, LaneNode } from '$lib/view-models/promotion-lanes';
	import type { CardWord } from '../AppCard.svelte';
	import type { TileLine, TileFailure, TileAction } from './AppTile.svelte';
	import type { CausePart } from '$lib/view-models/gate-label';
	import type { HoldKind } from './apps-index';
	/** one app as /apps draws it (Apps.svelte builds these; this file only draws them) */
	export type RefinedApp = { app: string; word: CardWord; lane: Lane; line: TileLine | null; failure: TileFailure | null; action: TileAction | null; build: string | null; age: string | null };
	/** where an app in progress is going: the env word, then the site inside it when the env has several ("prod" · "us-east-1") */
	export type RefinedTarget = { env: string | null; site: string | null };
	/** one cause and the held apps it holds, in the page's held order (apps-index `filmBands`: largest group first, Rolled back last) */
	export type HeldGroup = { key: string; cause: readonly CausePart[]; kind: HoldKind | null; rolledBack: boolean; apps: RefinedApp[] };
	export type RefinedPage = {
		sharedCheck: string | null;
		failing: RefinedApp[];
		moving: (RefinedApp & { target: RefinedTarget })[];
		held: HeldGroup[];
		heldCount: number;
		rest: RefinedApp[];
	};
</script>

<script lang="ts">
	/**
	 * /apps ?opt=f3b: round 8's refinement of f3, shown beside it until Luka OKs it (Luka 2026-12-03: "apps f3 looks good but can use
	 * improvement"; coordinator: "premium, not bland", aimed at FILM-BAR). Same four sections, same order (apps-index `filmBands`), same
	 * words. What it changes, each against a measured f3 defect:
	 *  - ONE header form: every section is a Card (47px header, the section's 16px state glyph in the icon slot, 14/600 title, 12px
	 *    rollup), the rollout tabs' grammar (f3 boxed only Failing; AD r8 R8-AD-4: a glyph, not a hue-only dot).
	 *  - ONE row track: mark · glyph + name (one width on the page) · strip · what (one width) · how long · action, so every strip starts
	 *    at one x, every age sits right after its cause and Roll back right after the age at any width (R8-AD-2: never 2,470px away).
	 *  - The shared cause is said once, as a 32px group row with its kind mark: the check every failing app fails (R8-AD-10, f3 put it in
	 *    mono in the rollup) and each held cause (f3 printed "Held by Business hours" on three rows).
	 *  - Held is quieter than what moves or fails (Luka: "held things shouldn't be the same size / style"): 32px rows, no strip, no
	 *    action; the build → place sits in the strips' track (R8-AD-3).
	 *  - In progress: cells inside ONE Card on hairlines; names in the row role (14/500, R8-AD-9); each cell says how long it has been
	 *    moving and where it goes env first ("prod us-east-1"), which is the order rule (target tier, then longest), so it can be checked.
	 *  - Time in state is one form everywhere ("for 17m").
	 *  - Phone: lines 2 and 3 start at the mark's x (R8-AD-12), the strip is tighter so a 4-stage strip fits 390, padding on the scale.
	 * Hue: only the marks, the env pills and the app glyphs; every word is neutral ink (FILM-BAR §5a).
	 * Reuses: Card, MarkDot, AppGlyph, PromotionLane `sites film`, HoldKindMark, CauseText, .btn. New: nothing but this composition.
	 */
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import PromotionLane from '$lib/components/PromotionLane.svelte';
	import CauseText from '$lib/components/CauseText.svelte';
	import HoldKindMark from '../HoldKindMark.svelte';
	import { UndoOutline, CloseCircleOutline, ForwardOutline, CirclePauseOutline, CheckCircleOutline } from 'flowbite-svelte-icons';
	import { toneSolid } from '$lib/view-models/state-tone';

	let { page: P, nodeHref, recovered, rolledBack }: {
		page: RefinedPage;
		nodeHref: (n: LaneNode) => string;
		recovered: (n: LaneNode) => boolean;
		rolledBack: (n: LaneNode) => boolean;
	} = $props();

	const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
	const href = (app: string) => `/apps/${encodeURIComponent(app)}`;
	const label = (t: RefinedApp) => `${t.app}: ${t.word.word}`;
	const solid = (t: RefinedApp) => toneSolid(t.word.state === 'failed' && t.word.recovered ? 'recovered' : t.word.state);
	/** the first section on the page carries the Service map link (f3's rule) */
	const first = $derived(P.failing.length ? 'failing' : P.moving.length ? 'moving' : P.held.length ? 'held' : 'rest');
</script>

{#snippet mapLink()}<a href="/dependencies" class="nav-link ar-map" data-service-map-link aria-label="Service map"><span class="sm:hidden">Map</span><span class="hidden sm:inline">Service map</span> ›</a>{/snippet}

{#snippet strip(t: RefinedApp)}
	<span class="ar-strip" data-apt-strip><PromotionLane lane={t.lane} hrefFor={nodeHref} sites film {recovered} {rolledBack} /></span>
{/snippet}

{#snippet id(t: RefinedApp)}
	<span class="ar-id"><AppGlyph name={t.app} size={20} /><a class="ar-name tap-link" href={href(t.app)} aria-label={label(t)} data-app-link={t.app}>{t.app}</a></span>
{/snippet}

{#snippet mark(t: RefinedApp, ring = false)}
	{#if t.word.state === 'paused'}<span class="ar-pause" style="--ar-mark: {solid(t)}" aria-hidden="true" data-ar-mark="paused"><i></i><i></i></span>
	{:else}<span class="ar-mark" class:ar-ring={ring} style="--ar-mark: {solid(t)}" aria-hidden="true" data-ar-mark={ring ? 'ring' : t.word.state}></span>{/if}
{/snippet}

<div class="ar" data-apps-page data-apps-film="f3b" data-held-amber>
	{#if P.failing.length}
		<section id="attention" data-section="failing" data-band="needs" data-apps-band="failing" style="--ar-ic: {toneSolid('failed')}">
			<Card title="Failing" icon={CloseCircleOutline} iconClass="ar-ic" padded={false}>
				{#snippet rollup()}
					<span class="ar-rollup" data-apps-fail-count>{P.failing.length} failing</span>
				{/snippet}
				<ul class="ar-rows" data-layout="list">
					{#if P.sharedCheck}
						<!-- AD r8 R8-AD-10: the check every failing app fails, said once, the way Held says its cause: a 32px group row with its kind mark -->
						<li class="ar-group" data-fail-group data-hold-kind="check"><span class="ar-c-mark ar-group-kind"><HoldKindMark kind="check" /></span><span class="ar-group-name ar-group-id">{P.sharedCheck}</span></li>
					{/if}
					{#each P.failing as t (t.app)}
						<li class="ar-row ar-row-fail tap-zone" data-app-card={t.app} data-app-word={t.word.word} data-apt-kind="fail-line">
							<span class="ar-c-mark">{@render mark(t, !!t.word.recovered)}</span>
							{@render id(t)}
							{@render strip(t)}
							<span class="ar-what" data-apt-failure>{t.failure?.message ?? ''}{#if t.age}<span class="ar-age-inline">{`· for ${t.age}`}</span>{/if}{#if !P.sharedCheck && t.failure?.check}<span class="ar-check">{t.failure.check.startsWith(t.app + '-') ? t.failure.check.slice(t.app.length + 1) : t.failure.check}</span>{/if}</span>
							<span class="ar-age" data-apl-age>{t.age ? `for ${t.age}` : ''}</span>
							<span class="ar-act">{#if t.action}<a href={t.action.href} class="btn btn-sm {t.action.primary ? 'btn-primary' : 'btn-secondary'}" data-action="rollback" data-primary={t.action.primary ? '' : undefined}><UndoOutline class="h-4 w-4" aria-hidden="true" />{t.action.label}</a>{/if}</span>
						</li>
					{/each}
				</ul>
			</Card>
		</section>
	{/if}

	{#if P.moving.length}
		<section id="in-progress" data-section="in-progress" data-band="active" data-apps-band="moving" style="--ar-ic: {toneSolid('deploying')}">
			<Card title="In progress" icon={ForwardOutline} iconClass="ar-ic" padded={false}>
				{#snippet rollup()}<span class="ar-rollup">{plural(P.moving.length, 'app')}</span>{#if first === 'moving'}{@render mapLink()}{/if}{/snippet}
				<ul class="ar-cells" data-layout="grid" data-layout-reason="cells: apps in motion, as many as fit a row, inside one card">
					{#each P.moving as t (t.app)}
						<li class="ar-cell tap-zone" data-app-card={t.app} data-app-word={t.word.word} data-apt-kind="card">
							<div class="ar-cell-head">
								<span class="ar-id"><AppGlyph name={t.app} size={20} /><a class="ar-name tap-link" href={href(t.app)} aria-label={label(t)} data-app-link={t.app}>{t.app}</a></span>
								<span class="ar-word" data-app-card-word>{@render mark(t)}{t.word.word}</span>
							</div>
							<div class="ar-cell-line" data-apt-line>
								<span class="ar-move">{#if t.line?.build}<span class="ar-build">{t.line.build}</span>{/if}{#if t.target.env}<span class="ar-arrow" aria-hidden="true">→</span><span class="ar-env">{t.target.env}</span>{#if t.target.site}<span class="ar-site">{t.target.site}</span>{/if}{/if}</span>
								<span class="ar-age" data-apl-age>{t.age ? `for ${t.age}` : ''}</span>
							</div>
							{@render strip(t)}
						</li>
					{/each}
				</ul>
			</Card>
		</section>
	{/if}

	{#if P.held.length}
		<section id="held" data-section="held" data-band="held" data-apps-band="held" style="--ar-ic: {toneSolid('held')}">
			<Card title="Held" icon={CirclePauseOutline} iconClass="ar-ic" padded={false}>
				{#snippet rollup()}<span class="ar-rollup">{plural(P.heldCount, 'app')}</span>{#if first === 'held'}{@render mapLink()}{/if}{/snippet}
				<ul class="ar-rows" data-layout="list" data-held-list>
					{#each P.held as g (g.key)}
						<!-- the cause, said once for its apps: its kind mark in the mark column, its name in the name column -->
						<li class="ar-group" data-held-group={g.key} data-apl-cause data-hold-kind={g.kind ?? undefined}>
							<span class="ar-c-mark ar-group-kind">{#if g.rolledBack}<UndoOutline class="h-3.5 w-3.5" aria-hidden="true" />{:else if g.kind}<HoldKindMark kind={g.kind} />{/if}</span>
							<span class="ar-group-name">{#if g.rolledBack}Rolled back{:else}<CauseText parts={g.cause} />{/if}</span>
						</li>
						{#each g.apps as t (t.app)}
							<li class="ar-row ar-row-held tap-zone" data-app-card={t.app} data-app-word={t.word.word} data-apt-kind="held-line">
								<span class="ar-c-mark">{@render mark(t, g.rolledBack)}</span>
								{@render id(t)}
								<span class="ar-what ar-move" data-apl-move>{#if t.line?.struck}<span class="ar-build ar-struck">{t.line.struck}</span>{/if}{#if t.line?.build}<span class="ar-build">{t.line.build}</span>{/if}{#if t.line?.where}<span class="ar-arrow" aria-hidden="true">→</span><span class="ar-env">{t.line.where}</span>{/if}</span>
								<span class="ar-age" data-apl-age>{t.age ? `for ${t.age}` : ''}</span>
							</li>
						{/each}
					{/each}
				</ul>
			</Card>
		</section>
	{/if}

	{#if P.rest.length}
		<section id="at-rest" data-section="at-rest" data-band="at-rest" data-apps-band="rest">
			<Card title="At rest" icon={CheckCircleOutline} iconClass="ar-ic" padded={false}>
				{#snippet rollup()}<span class="ar-rollup">{plural(P.rest.length, 'app')}</span>{#if first === 'rest'}{@render mapLink()}{/if}{/snippet}
				<ul class="ar-rows" data-layout="list" data-at-rest-list>
					{#each P.rest as t (t.app)}
						<li class="ar-row ar-row-rest tap-zone" data-app-card={t.app} data-app-word={t.word.word} data-apt-kind="row">
							<span class="ar-c-mark"></span>
							{@render id(t)}
							{@render strip(t)}
							<span class="ar-what" data-apt-build><span class="ar-build ar-build-rest">{t.build ?? ''}</span></span>
							<span class="ar-age"></span>
							<span class="ar-act"></span>
						</li>
					{/each}
				</ul>
			</Card>
		</section>
	{/if}
</div>

<style>
	/* the page: four Cards, 24 between them (FILM-BAR §3's scale) */
	.ar { display: flex; flex-direction: column; gap: 24px; min-width: 0; container-type: inline-size; }
	section { scroll-margin-top: 16px; min-width: 0; }
	.ar-rollup { display: inline-flex; align-items: center; gap: 12px; font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.ar-map { margin-left: 4px; }
	/* AD r8 R8-AD-4: the section's 16px state glyph in the Card's icon slot (the rollout tabs' icon grammar), in the state's hue: the one
	   section mark FILM-BAR §5a asks for; At rest spends no hue */
	:global(.ar-ic) { color: var(--ar-ic, var(--k-fg-subtle)); }
	.ar-age-inline { display: none; margin-left: -6px; color: var(--k-fg-subtle); font-size: 12px; }
	.ar-group-id { font-family: var(--font-mono); font-weight: 400; }

	/* ── the rows: ONE grid of columns for every list on the page, so a strip starts at one x in every card ──
	   mark 16 · name (one width: the longest name fits) · strip · what · how long · action */
	.ar-rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
	.ar-rows > li + li { border-top: 1px solid color-mix(in oklab, var(--k-line) 55%, transparent); }
	.ar-row {
		display: grid; align-items: center; column-gap: 16px;
		grid-template-columns: 16px 13rem 20rem minmax(0, 16rem) 4rem max-content minmax(0, 1fr);
		min-height: 40px; padding: 4px 16px; font-size: 12px; line-height: 16px; color: var(--k-fg-muted);
	}
	.ar-row:hover, .ar-cell:hover { background: color-mix(in oklab, var(--k-subtle) 60%, transparent); }
	.ar-row-fail { min-height: 48px; }
	/* AD r8 R8-AD-3: Held is quieter than Failing and In progress: 32px rows (the film's place-under-a-build row), no strip, no action;
	   the build → place takes the strip's track, so it still starts at the strips' one x */
	.ar-row-held { grid-template-columns: 16px 13rem minmax(0, 16rem) 4rem; min-height: 32px; padding-top: 2px; padding-bottom: 2px; }
	.ar-c-mark { display: inline-flex; align-items: center; justify-content: center; width: 16px; }
	.ar-mark { flex: none; width: 8px; height: 8px; border-radius: 9999px; background: var(--ar-mark); }
	.ar-ring { background: transparent; box-shadow: inset 0 0 0 1.5px var(--ar-mark); }
	.ar-pause { flex: none; display: inline-flex; gap: 2px; width: 8px; height: 8px; }
	.ar-pause i { width: 3px; height: 8px; border-radius: 1px; background: var(--ar-mark); }
	.ar-id { display: flex; align-items: center; gap: 12px; min-width: 0; }
	.ar-name { font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); text-decoration: none; overflow-wrap: anywhere; }
	.ar-what { display: inline-flex; align-items: baseline; gap: 12px; min-width: 0; font-size: 13px; line-height: 20px; color: var(--k-fg); }
	.ar-check { font-family: var(--font-mono); font-size: 12px; color: var(--k-fg-muted); }
	.ar-age { font-size: 12px; line-height: 16px; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.ar-act { position: relative; z-index: 1; display: flex; justify-content: flex-start; }
	.ar-act .btn { gap: 8px; }
	.ar-act:empty { display: block; }
	.ar-move { display: inline-flex; align-items: baseline; gap: 6px; white-space: nowrap; color: var(--k-fg-muted); font-size: 13px; }
	.ar-build { font-family: var(--font-mono); font-size: 13px; color: var(--k-fg); font-variant-numeric: tabular-nums; }
	.ar-build-rest { color: var(--k-fg-subtle); }
	.ar-struck { color: var(--k-fg-subtle); text-decoration: line-through; }
	.ar-arrow { color: var(--k-fg-subtle); }
	.ar-env { color: var(--k-fg); }
	.ar-site { color: var(--k-fg-muted); }

	/* the strip: the product's film strip (pills, 16 between them, the place doing something raised), its word hidden: the row says it */
	.ar-strip { position: relative; z-index: 1; min-width: 0; }
	.ar-strip :global(.env-word), .ar-strip :global(.env-word-slot) { display: none; }
	.ar-strip :global(.env-row.env-row) { justify-content: flex-start; --env-gap: 16px; column-gap: 16px; flex-wrap: nowrap; }
	.ar-strip :global(.env-cell--flow + .env-cell--flow::before) { display: block; background-color: var(--k-line-strong); }
	:global(html) .ar-strip :global(.env-row .env-box:has(svg[data-kinds*='failed'], svg[data-kinds*='held'], svg[data-kinds*='deploying'], svg[data-kinds*='checking'], svg[data-kinds*='stuck'], svg[data-kinds*='paused'])) {
		background-color: var(--k-surface); border-color: var(--k-line-strong); box-shadow: 0 1px 2px color-mix(in oklab, var(--k-fg) 8%, transparent);
	}
	.ar-strip :global(.env-box:has(svg[data-kinds*='failed'], svg[data-kinds*='held'], svg[data-kinds*='deploying'], svg[data-kinds*='checking'], svg[data-kinds*='stuck'], svg[data-kinds*='paused']) .env-name) { color: var(--k-fg); }

	/* Held: the cause group row, 32 tall, said once for the apps under it */
	.ar-group {
		display: grid; align-items: center; column-gap: 16px; grid-template-columns: 16px minmax(0, 1fr);
		min-height: 32px; padding: 4px 16px; background: color-mix(in oklab, var(--k-subtle) 45%, transparent);
		font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted);
	}
	.ar-group-kind { color: var(--k-fg-muted); }
	.ar-group-kind :global(.hkm) { margin-right: 0; }

	/* In progress: the cells, inside ONE card on hairlines. Each cell draws its right and bottom hairline; the card clips the outer ones */
	.ar-cells { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); }
	.ar-cell {
		position: relative; display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 16px;
		box-shadow: 1px 0 0 color-mix(in oklab, var(--k-line) 70%, transparent), 0 1px 0 color-mix(in oklab, var(--k-line) 70%, transparent);
	}
	.ar-cell-head, .ar-cell-line { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-width: 0; }
	.ar-cell-line { align-items: baseline; }
	.ar-word { display: inline-flex; align-items: center; gap: 8px; flex: none; font-size: 12px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); }

	@container (max-width: 1099.98px) { .ar-row { grid-template-columns: 16px 13rem 20rem minmax(0, 1fr) 4rem max-content; } }
	/* below a 760px page the row's six columns do not fit: name …… how long (or Roll back) / what / the strip */
	/* below a 760px page the row's columns do not fit: mark · name …… how long (or Roll back, or the build) on line 1; the what and the
	   strip on lines 2 and 3, both from the mark's x (AD r8 R8-AD-12: one left edge; the strip does not fit under the name at 390) */
	@container (max-width: 759.98px) {
		.ar-row, .ar-row-held { grid-template-columns: 16px minmax(0, 1fr) auto; row-gap: 4px; column-gap: 12px; padding: 8px 12px; }
		.ar-row > .ar-c-mark { grid-column: 1; grid-row: 1; }
		.ar-row > .ar-id { grid-column: 2; grid-row: 1; }
		.ar-row > .ar-age { grid-column: 3; grid-row: 1; }
		.ar-row > .ar-what { grid-column: 1 / -1; grid-row: 2; }
		.ar-row > .ar-strip { grid-column: 1 / -1; grid-row: 3; }
		.ar-row > .ar-what:empty, .ar-row > .ar-act:empty, .ar-row-rest > .ar-age { display: none; }
		.ar-row-rest > .ar-what { grid-column: 3; grid-row: 1; }
		.ar-row-rest > .ar-strip { grid-row: 2; }
		.ar-row-fail > .ar-act { grid-column: 3; grid-row: 1; }
		.ar-row-fail > .ar-age { display: none; }
		.ar-row-fail .ar-age-inline { display: inline; }
		.ar-group { padding: 4px 12px; column-gap: 12px; }
		.ar-cell { padding: 12px; }
		.ar-strip :global(.env-row.env-row) { --env-gap: 8px; --env-min: 0px; column-gap: 8px; }
	}
	@media (max-width: 639.98px) {
		/* 44px touch targets on the phone: Roll back, the Service map link, the strip's pill links */
		.ar-act .btn { min-height: 44px; }
		.ar-map { display: inline-flex; align-items: center; min-height: 44px; }
		.ar-strip :global(.env-box--link) { position: relative; }
		.ar-strip :global(.env-box--link)::after { content: ''; position: absolute; inset: -9px -2px; z-index: 1; }
	}
</style>
