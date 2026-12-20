<svelte:options runes={true} />

<script lang="ts" module>
	import { bannerV2 } from '$lib/banner-version';
	import type { DetailRow } from '$lib/view-models/detail-rows';
	export type { DetailRow };
	export type BannerSeverity = 'critical' | 'warning' | 'held' | 'info' | 'success';
</script>

<script lang="ts">
	/**
	 * THE BANNER (banners system, 2026-11-27). Role: the one statement a page makes about its subject's state — a failure, a
	 * rollback, a refusal, a hold, a pin, a partial answer. Every in-page banner in the product renders through this shell
	 * (`AlertPanel`, `StatementBanner`, `BlockingStoryPanel`, `ErrorState`, `PartialDataNotice`, `ReleaseSourceNotice`,
	 * `FailurePanel` and the rollout page's report banners), so the anatomy and the button position cannot drift.
	 *
	 * Why a new shell: the product had two (`AlertPanel`'s filled field with a 40px disc, and `CalmBanner`'s neutral card),
	 * and their buttons sat in four different places (right column centred on 2 or 3 rows, a bottom row indented to the
	 * text, a full-width bottom row). The owner rejected both looks ("busy", "too calm") and the drifting buttons.
	 *
	 * Anatomy (D1; borrows Primer Banner and Atlassian section message; proportions from `Card`'s header). ONE continuous
	 * tinted surface: no cells, no dividers, no hairlines, no side bar.
	 *   [24px status disc] [title t-heading                         Details ›] [secondary] [primary]
	 *                      [chips · one sentence of 12 words or fewer         ]
	 *                      [Details panel, full width, below the row above    ]
	 * - Every severity is coloured, info and success included: a tinted field with a 1px hue line and a solid 24px disc (D2: stronger tint, roomier 16px padding, 80px high).
	 *   Radius is the cards' (rounded-md, 8px). In dark the tints are ranked (critical > held > info) so info is calmer.
	 *     critical  danger   failed, refused, error        warning  amber    stuck, and "Rolled back" (something went wrong and the system acted)
	 *     held      orange   a rule holds it               info     blue     pinned, partial, a note
	 *     success   green    DONE only: a recovery, an approval, a finished step; "Rolled back" is never success (it is amber: it needs a look)
	 * - The buttons are one group, vertically CENTRED on the closed statement rows (title + sentence) and flush right with the
	 *   same 16px inset on every banner, whatever the body holds. Opening Details never moves them: the panel is a later row.
	 *   Primary is rightmost, then the secondary, with "⋯" to the LEFT of the pair so the primary never moves; at most two
	 *   visible. Icons on buttons only where one genuinely fits, 16px outline, the same glyph as the product's other
	 *   triggers of that action (Roll back ↶, Approve ✓, Retry ↻, Copy ⧉); navigation buttons keep only their trailing chevron. Below 640px OF THE BANNER the group becomes one full-width 44px row at the bottom, with no
	 *   rule above it. Labels never carry a version ("Roll back", not "Roll back to 5.1.0").
	 * - Details is ONE fixed place per breakpoint: right after the title text on desktop, the end of the title row (right-aligned) on the phone. Chips and
	 *   arrows (`move`, `shape`) sit inline on the sentence's row, at the product Chip's 20px height, so a banner with chips is
	 *   as tall as one without.
	 * - Copy: a short title, then at most one sentence of 12 words or fewer; shaped facts are drawn (`move` 2.4.0 → 2.3.0,
	 *   `code` spans); lists, reasons and the controller's own words go behind `Details`.
	 */
	import type { Component, Snippet } from 'svelte';
	import { ArrowRightOutline, ChevronRightOutline } from 'flowbite-svelte-icons';
	import { canHover } from '$lib/can-hover.svelte';
	import { blur } from 'svelte/transition';
	import { Tooltip } from 'flowbite-svelte';
	import ActRow, { type Act } from './ActRow.svelte';
	import HeldGlyph from './HeldGlyph.svelte';
	import BangGlyph from './BangGlyph.svelte';
	import InfoGlyph from './InfoMarkGlyph.svelte';
	import CheckGlyph from './CheckMarkGlyph.svelte';
	import { hueSolid } from '$lib/view-models/state-tone';
	import { page } from '$app/state';
	import { BanOutline, HeartOutline, ShareNodesOutline, CalendarWeekOutline, UserOutline, ShieldCheckOutline, UndoOutline, ChevronDoubleRightOutline, LockSolid, QuestionCircleOutline } from 'flowbite-svelte-icons';
	import Chip from './Chip.svelte';
	import BannerRecord from './BannerRecord.svelte';
	import { getRolloutEnvironmentTheme } from '$lib/environment-theme';
	import type { BannerAnatomy, BannerFact, BannerGlyph, GateKind } from '$lib/view-models/banner-anatomy';
	import { gateMark } from './GateRecord.svelte';

	/** a gate row's mark: GateRecord's own kind → glyph table (person = approval, calendar = window, share-nodes = dependency, shield = check, » = promotion) */
	function gateIcon(kind: GateKind) {
		const k = kind === 'window' || kind === 'cooldown' ? 'schedule' : kind === 'approval' ? 'approval' : kind === 'dependency' ? 'dependency' : kind === 'promotion' ? 'promotion' : 'check';
		const clears = kind === 'window' || kind === 'cooldown' ? 'clock' : kind === 'approval' ? 'person' : kind === 'unknown' ? 'unknown' : 'check';
		return gateMark({ kind: k, clears, pending: false } as Parameters<typeof gateMark>[0]);
	}

	interface Props {
		/** the banner's condition: false collapses it out (300 ms) instead of unmounting in one frame */
		open?: boolean;
		severity?: BannerSeverity;
		/** the status glyph; each severity has a default */
		icon?: Component;
		/** the disc's hue when it differs from the banner's (a rollback that worked: an info banner whose undo mark is red) */
		markTone?: BannerSeverity;
		title?: string;
		/** a title that is more than a string (a gate's source chip); replaces `title` */
		heading?: Snippet;
		/** a small fact after the title on its line (an age, "Rechecking every 30s") */
		extra?: Snippet;
		/** `{from} → {to}`: two versions in the code role, ahead of the sentence */
		move?: { from: string; to: string };
		/** the drawn facts (chips and arrows) in the middle cell; `move` is drawn there too */
		shape?: Snippet;
		/** the one sentence; `\`code\`` marks a version, a check or a path */
		line?: string;
		/** the body when it is more than a sentence (a measured figure, a check line); renders in the line's place */
		body?: Snippet;
		/** Details rows, aligned in shared columns */
		rows?: DetailRow[];
		/** banner v2: the opened Details as a designed record (checks, facts, one way out); replaces rows/detailsBody/line in v2 */
		record?: import('$lib/view-models/banner-record').BannerRecord;
		/** more Details than rows (a conflict, evidence, a record) */
		detailsBody?: Snippet;
		/** the disclosure's word; `Details` unless a set can be counted */
		detailsLabel?: string;
		/** the visible buttons: at most two, primary rightmost */
		primary?: Act;
		secondary?: Act | Act[];
		/** everything else: the "⋯" menu, at every width */
		more?: Act[];
		/** buttons a caller draws itself (an Approve button with its own state); same slot, same position */
		actions?: Snippet;
		/** hover tooltips by action `id` (desktop only) */
		tooltips?: Record<string, string>;
		/** a line under the buttons (why one is disabled, on touch) */
		note?: string;
		/** a chevron at the end of the action column that opens the subject in place (a list's lead statement) */
		toggle?: { open: boolean; onclick: () => void; label: string; controls?: string };
		/** the subject is live right now (a deploy failing as you look): the glyph carries a halo */
		pulse?: boolean;
		role?: 'alert' | 'status';
		dataTour?: string;
		class?: string;
		/** v2 (`?banner=v2`): the kind's generic title, its glyph and the facts row (`bannerAnatomy`); replaces title, icon, extra, line and shape */
		anatomy?: BannerAnatomy;
	}

	// every prop is read through `shown` (frozen while the banner collapses), which the rule cannot follow
	// eslint-disable-next-line svelte/no-unused-props
	const all: Props = $props();
	const open = $derived(all.open ?? true);

	// Props live while open, frozen at their last open values while the banner collapses.
	let shown = $state.raw<Props>({ ...all });
	let closing = $state(false);
	let wasOpen = false;
	$effect.pre(() => {
		const isOpen = open;
		const snapshot = { ...all };
		if (isOpen) {
			shown = snapshot;
			wasOpen = true;
			closing = false;
			return;
		}
		if (!wasOpen) return;
		wasOpen = false;
		closing = true;
		const t = setTimeout(() => (closing = false), 900);
		return () => clearTimeout(t);
	});

	/* the mark is the product's status disc (StatusMark's grammar) at 20px: a solid hue with a white glyph */
	const SEV = {
		critical: { icon: BangGlyph, disc: `${hueSolid('danger')} text-white`, face: 'bn-f-danger border-banner-danger-line' },
		warning: { icon: BangGlyph, disc: `${hueSolid('warning')} text-gray-900`, face: 'bn-f-warning border-warning-line' },
		held: { icon: HeldGlyph, disc: `${hueSolid('held')} text-gray-900`, face: 'bn-f-held border-held-line' },
		info: { icon: InfoGlyph, disc: `${hueSolid('active')} text-white`, face: 'bn-f-info border-active-line' },
		success: { icon: CheckGlyph, disc: `${hueSolid('success')} text-white`, face: 'bn-f-success border-success-line' }
	} as const;

	/* BANNER v2 (Luka 2026-12-04): a generic title that names the kind, a kind glyph, the specifics in a facts row */
	const v2 = $derived.by(() => {
		try {
			return bannerV2(page.url);
		} catch {
			return false;
		}
	});
	const anat = $derived(v2 ? shown.anatomy : undefined);
	const GLYPH: Record<BannerGlyph, Component> = {
		failure: BangGlyph,
		refused: BanOutline,
		health: HeartOutline,
		check: ShieldCheckOutline,
		rollback: UndoOutline,
		dependency: ShareNodesOutline,
		window: CalendarWeekOutline,
		approval: UserOutline,
		promotion: ChevronDoubleRightOutline,
		pause: HeldGlyph,
		pin: LockSolid,
		info: InfoGlyph,
		success: CheckGlyph,
		unknown: QuestionCircleOutline
	};
	const TIER_ENV: Record<string, string> = { prod: 'production' };
	const envThemeOf = (tier: string) => getRolloutEnvironmentTheme(null, TIER_ENV[tier] ?? tier);
	/* v2: a kind that is a failure is drawn critical whatever the caller's legacy severity (the health block was an amber "Held" beside a strip that says Failing) */
	/* v2: the kind decides the face (AD r2 D3: a warning check was drawn with the critical face because its caller said "failed") */
	const severity = $derived(anat ? anat.tone : (shown.severity ?? 'info'));
	const sev = $derived(SEV[severity]);
	const disc = $derived(SEV[anat ? severity : (shown.markTone ?? severity)].disc);
	const Icon = $derived(anat ? GLYPH[anat.glyph] : (shown.icon ?? SEV[shown.markTone ?? severity].icon));
	const role = $derived(shown.role ?? (severity === 'critical' ? 'alert' : 'status'));
	const rows = $derived(shown.rows ?? []);
	const detailsBody = $derived(shown.detailsBody);
	const detailsLabel = $derived(shown.detailsLabel ?? 'Details');
	/* v2: the sentence the facts row replaced is not deleted: it opens under Details */
	const lineParts = $derived((shown.line ?? '').split('`').map((text, i) => ({ text, code: i % 2 === 1 })).filter((p) => p.text));
	/* v2 (AD r3 M1): Details adds only new facts: the sentence the facts row replaced stays out of Details when the row already says it */
	const wordsOf = (t: string) => t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
	const lineRepeats = $derived.by(() => {
		if (!anat || !shown.line) return false;
		const have = new Set(wordsOf(anat.facts.map((f) => f.values.map((v) => (v.as === 'move' ? `${v.from} ${v.to}` : v.as === 'people' ? v.names.join(' ') : v.as === 'env' ? (v.label ?? v.tier) : v.as === 'gate' ? `${v.name} ${v.state}` : v.text)).join(' ')).join(' ')));
		const ws = wordsOf(shown.line.replace(/`/g, ''));
		return ws.length > 0 && ws.filter((w) => have.has(w)).length / ws.length >= 0.7;
	});
	/* v2: a designed record replaces the legacy rows/body (?details=a|b picks the take) */
	const record = $derived(anat && shown.record && ((shown.record.checks?.length ?? 0) + (shown.record.facts?.length ?? 0) + (shown.record.notes?.length ?? 0) > 0 || !!shown.record.sequence || !!shown.record.excerpt) ? shown.record : undefined);
	/* a fact the phone's row drops: a long check name (it lives in Details there) or a fact marked phone-off */
	const phoneOff = (f: BannerFact) => !!f.phoneOff || (f.label === 'Check' && hasDetails && facts.length > 1 && f.values.some((v) => v.as === 'chip' && v.text.length > 24));
	const hasDetails = $derived(!!record || rows.length > 0 || !!detailsBody || (!!anat && ((!!shown.line && !lineRepeats) || !!shown.body)));
	const hasTag = $derived(rows.some((r) => r.tag));
	const plain = (a?: Act): Act | undefined => (a && v2 && a.after ? { ...a, after: false } : a); /* v2 (AD r2 D9): the primary is always last */ // icons only where one genuinely fits: the caller decides (Roll back, Approve, Retry, Copy); links keep their trailing chevron
	const primaryIn = $derived(plain(shown.primary));
	const secondaryIn = $derived((shown.secondary === undefined ? [] : Array.isArray(shown.secondary) ? shown.secondary : [shown.secondary]).map((a) => plain(a)!));
	/* v2 (coordinator ruling, AD r2 D9): blue only for the action that changes what runs (Roll back); Retry is secondary, the primary is last */
	const demote = $derived(!!anat && primaryIn?.key === 'retry');
	const rbAt = $derived(demote ? secondaryIn.findIndex((a) => a.key === 'rollback') : -1);
	const primary0 = $derived(demote ? (rbAt >= 0 ? secondaryIn[rbAt] : undefined) : primaryIn);
	const secondary0 = $derived(demote ? [primaryIn!, ...secondaryIn.filter((_, i) => i !== rbAt)] : secondaryIn);
	const more0 = $derived((shown.more ?? []).map((a) => plain(a)!));
	/* v2 (film density): at most ONE visible action; the rest move into the ⋯ menu */
	const primary = $derived(primary0);
	/* without a primary, the one visible action keeps its secondary (boxed, neutral) style: a link is never promoted to the blue button */
	const secondary1 = $derived(anat ? (primary0 ? [] : secondary0.slice(0, 1)) : secondary0);
	const more1 = $derived(anat ? [...(primary0 ? secondary0 : secondary0.slice(1)), ...more0] : more0);
	/* v2 (coordinator ruling 2026-12-04): a ⋯ menu holding ONE item is a hidden button; that item is drawn inline instead */
	const secondary = $derived(anat && more1.length === 1 ? [...secondary1, more1[0]] : secondary1);
	const more = $derived(anat && more1.length === 1 ? [] : more1);
	const actions = $derived(shown.actions);
	const toggle = $derived(shown.toggle);
	const hasActs = $derived(!!primary || secondary.length > 0 || more.length > 0);
	const hasActions = $derived(hasActs || !!actions || !!toggle);
	const tooltips = $derived(shown.tooltips);
	const note = $derived(shown.note);

	/** "Rolling back to `5.1.0` would break `checkout`" -> text and code parts */
	const parts = $derived((anat ? '' : (shown.line ?? '')).split('`').map((text, i) => ({ text, code: i % 2 === 1 })).filter((p) => p.text));
	const hasLine = $derived(parts.length > 0 || (!anat && !!shown.body));
	const hasShape = $derived(!anat && (!!shown.move || !!shown.shape));
	const facts = $derived(anat?.facts ?? []);

	let detailsOpen = $state(false);
	const panelId = `bn-${Math.random().toString(36).slice(2, 8)}`;
</script>

{#if open || closing}
	<div
		class="bn-collapse {shown.class ?? 'mb-4'}"
		class:bn-collapse--closing={!open}
		data-tour={shown.dataTour}
		ontransitionend={(e) => {
			if (e.target === e.currentTarget && e.propertyName === 'grid-template-rows' && !open) closing = false;
		}}
	>
		<div class="bn-collapse-inner">
			<div class="bn-cq">
				<section class="bn rounded-md border text-fg {sev.face}" class:bn--acts={hasActions} class:bn--more={more.length > 0} class:is-open={detailsOpen} class:bn--v2={v2} {role} data-banner data-severity={severity} data-banner-kind={anat?.kind}>
					<div class="bn-st">
					<span class="bn-icon relative inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full {disc}" aria-hidden="true" data-banner-mark>
						{#if shown.pulse && !v2}<span class="bn-halo absolute inset-0 rounded-full opacity-30 {disc}"></span>{/if}
						<Icon class="relative h-3 w-3" />
					</span>
						<div class="bn-txt min-w-0">
					<div class="bn-head min-w-0">
						{#if anat}<p class="t-heading inline text-fg [overflow-wrap:anywhere]" data-banner-title>{anat.title}</p>{:else if shown.heading}{@render shown.heading()}{:else}<p class="t-heading inline text-fg [overflow-wrap:anywhere]" data-banner-title>{shown.title}</p>{/if}
						{#if shown.extra && !anat}<span class="bn-extra inline-flex align-baseline">{@render shown.extra()}</span>{/if}
						{#if facts.length > 0}
							<dl class="bn-facts" data-banner-facts>
								{#each facts as f (f.label)}
									<div class="bn-fact" class:bn-fact--phone-off={phoneOff(f)} title={f.more ? f.label : undefined}>
										<dt class="sr-only">{f.label}</dt>
										<dd class="bn-fv" class:bn-fv--gates={f.values.some((v) => v.as === 'gate')} class:bn-fv--wrap={f.values.some((v) => v.as === 'people') || f.values.filter((v) => v.as === 'env').length > 1 || f.values.some((v) => v.as === 'gate')}>
											{#each f.values as v, vi (vi)}
												{#if v.as === 'env'}<Chip role="env" theme={envThemeOf(v.tier)} label={v.label ?? v.tier} wide />
												{:else if f.more && v.as === 'chip'}<span class="bn-fchip bn-fval bn-more text-fg-muted">{v.text}</span>
												{:else if v.as === 'chip' && v.mono && !v.plain}<span class="bn-fchip bn-fval bn-mono text-fg">{v.text}</span>
												{:else if v.as === 'chip'}<span class="bn-fval bn-name text-fg" class:bn-mono={v.mono}>{v.text}</span>
												{:else if v.as === 'move'}<span class="bn-fchip bn-fchip--old bn-fval bn-mono" data-banner-move>{v.from}</span><ArrowRightOutline class="h-3.5 w-3.5 shrink-0 text-fg-subtle" aria-label="replaced by" /><span class="bn-fchip bn-fval bn-mono text-fg">{v.to}</span>
												{:else if v.as === 'gate'}{#if vi === 0}<ul class="bn-gates" data-banner-gates>{#each f.values as g, gi (gi)}{#if g.as === 'gate'}{@const Mark = gateIcon(g.kind)}<li class="bn-grow" data-banner-gate><Mark class="bn-gmark" aria-hidden="true" /><span class="bn-gname text-fg">{g.name}</span><span class="bn-gstate text-fg-muted">{g.state}</span></li>{/if}{/each}</ul>{/if}
												{:else if v.as === 'people'}{#each v.names as n (n)}<span class="bn-fval bn-name text-fg">{n}</span>{/each}
												{:else if v.text === '→'}<ArrowRightOutline class="h-3.5 w-3.5 shrink-0 text-fg-subtle" aria-label="then" />
												{:else}<span class="bn-fval tabular-nums {v.mono ? 'text-fg' : 'text-fg-muted'}" class:bn-mono={v.mono}>{v.text}</span>{/if}
											{/each}
										</dd>
									</div>
								{/each}
							</dl>
						{/if}
											{#if hasDetails}<button type="button" class="bn-details bn-det-ph t-ui-sm hit-32 inline-flex items-center gap-1 text-fg-muted hover:text-fg focus-visible:ring-2 focus-visible:ring-line-strong focus-visible:outline-none" data-banner-details aria-expanded={detailsOpen} aria-controls={panelId} onclick={() => (detailsOpen = !detailsOpen)}>{detailsLabel}<ChevronRightOutline class="h-3 w-3 shrink-0 transition-transform {detailsOpen ? 'rotate-90' : ''}" aria-hidden="true" /></button>{/if}
					</div>
					{#if hasLine || hasShape}
						<div class="bn-row2 min-w-0" class:bn-row2--block={!!shown.body}>
							{#if hasShape}
								<span class="bn-sh" data-banner-shape>
									{#if shown.move}
										<span class="bn-chip bn-chip--old t-code-sm" data-banner-move>{shown.move.from}</span>
										<ArrowRightOutline class="h-3.5 w-3.5 shrink-0 text-fg-subtle" aria-label="replaced by" />
										<span class="bn-chip t-code-sm">{shown.move.to}</span>
									{/if}
									{#if shown.shape}{@render shown.shape()}{/if}
								</span>
							{/if}
							{#if hasLine}
								<div class="bn-line t-body min-w-0 text-fg-muted [overflow-wrap:anywhere]" data-banner-line>
									{#if shown.body}
										{@render shown.body()}
									{:else}
										<span class="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
											{#if parts.length > 0}
												<span class="min-w-0">{#each parts as p, i (i)}{#if p.code}<span class="t-code whitespace-nowrap text-fg">{p.text}</span>{:else}{p.text}{/if}{/each}</span>
											{/if}
										</span>
									{/if}
								</div>
							{/if}
						</div>
					{/if}
						</div>
					</div>
					{#if hasDetails}
						<div class="bn-panel" id={panelId} hidden={!detailsOpen} data-banner-panel>
							{#if record}<BannerRecord {record} />{:else}
							{#if rows.length > 0}
								<ul class="bn-rows t-body" class:bn-rows--tag={hasTag}>
									{#each rows as r (r.key)}
										<li class="bn-reow" title={r.title}>
											{#if r.href}
												<a class="bn-name nav-link min-w-0 truncate {r.mono ? 't-code' : ''}" href={r.href} title={r.name}>{r.name}</a>
											{:else}
												<span class="bn-name min-w-0 truncate text-fg {r.mono ? 't-code' : ''}" title={r.name}>{r.name}</span>
											{/if}
											{#if hasTag}<span class="bn-tag t-ui-sm whitespace-nowrap {r.tone === 'danger' ? 'text-fg' : 'text-fg-muted'}">{r.tag ?? ''}</span>{/if}
											<span class="bn-text min-w-0 [overflow-wrap:anywhere] {r.textMono ? 'bn-text--mono text-fg' : 'text-fg-muted'}">{r.text ?? ''}</span>
										</li>
									{/each}
								</ul>
							{/if}
							{#if detailsBody}<div class="bn-body min-w-0 t-body text-fg-muted">{@render detailsBody()}</div>{/if}
							{#if anat && ((shown.line && !lineRepeats) || shown.body)}<div class="bn-body min-w-0 t-body text-fg-muted [overflow-wrap:anywhere]" data-banner-line>{#if shown.body}{@render shown.body()}{:else}{#each lineParts as p, i (i)}{#if p.code}<span class="t-code text-fg">{p.text}</span>{:else}{p.text}{/if}{/each}{/if}</div>{/if}
							{/if}
						</div>
					{/if}
					{#if hasActions}
						<div class="bn-acts" inert={!open}>
							{#if hasActs}
								<ActRow {primary} {secondary} {more} size="sm" equal phoneMax={2} align="end" />
							{/if}
							{#if actions}<div class="bn-own flex flex-wrap items-center justify-end gap-3">{@render actions()}</div>{/if}
							{#if toggle}
								<button
									type="button"
									class="btn btn-ghost btn-sm btn-icon bn-toggle"
									aria-expanded={toggle.open}
									aria-controls={toggle.controls}
									aria-label={toggle.label}
									onclick={toggle.onclick}
								>
									<ChevronRightOutline class="h-4 w-4 transition-transform {toggle.open ? 'rotate-90' : ''}" aria-hidden="true" />
								</button>
							{/if}
							{#if note}<p class="bn-note t-meta basis-full text-fg-muted">{note}</p>{/if}
							{#if canHover.current && tooltips}
								{#each Object.entries(tooltips) as [id, text] (id)}
									<Tooltip triggeredBy="#{id}" placement="bottom" class="max-w-xs" transition={blur} transitionParams={{ duration: 300 }}>{text}</Tooltip>
								{/each}
							{/if}
						</div>
					{/if}
				</section>
			</div>
		</div>
	</div>
{/if}

<style>
	.bn-cq {
		container-type: inline-size;
	}
	/* c-redesign r2: one tinted field with a 1px hue line; the text column, then the buttons fixed at the right edge. No cells, no dividers. */
	.bn {
		
		--h-tint: var(--k-active-tint);
		--h-line: var(--k-active-line);
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
		border-color: var(--h-line);
		background: color-mix(in oklab, var(--h-tint) var(--h-mix, 90%), var(--k-surface));
		overflow: hidden;
	}
	.bn--acts {
		grid-template-columns: minmax(0, 1fr) auto;
	}
	.bn[data-severity='critical'] { --h-tint: var(--k-danger-tint); --h-line: var(--k-banner-danger-line); }
	/* light: the amber tint is chromatic (0.058 at 90%), louder than the red field (0.030), so amber is mixed down until it reads below red */
	.bn[data-severity='warning'] { --h-tint: var(--k-warning-tint); --h-line: var(--k-warning-line); --h-mix: 45%; }
	.bn[data-severity='held'] { --h-tint: var(--k-held-tint); --h-line: var(--k-held-line); }
	.bn[data-severity='success'] { --h-tint: var(--k-success-tint); --h-line: var(--k-success-line); }
	/* dark: the three tints are as chromatic as each other, so rank them: critical loudest, held between, info calmest */
	:global(.dark) .bn[data-severity='critical'] { --h-mix: 82%; }
	:global(.dark) .bn[data-severity='held'] { --h-mix: 70%; }
	:global(.dark) .bn[data-severity='warning'] { --h-mix: 58%; }
	:global(.dark) .bn[data-severity='info'] { --h-mix: 38%; }
	:global(.dark) .bn[data-severity='success'] { --h-mix: 38%; }
	.bn-st,
	.bn-acts {
		display: flex;
		align-items: center;
		min-width: 0;
	}
	.bn-st {
		padding: 12px 16px;
	}
	/* desktop: the buttons are centred vertically across the statement rows and sit flush right (same inset on every banner) */
	.bn-acts {
		align-self: center; /* centred on the closed statement rows; the Details panel is a later grid row, so opening it never moves the buttons */
		padding: 8px 16px 8px 0;
	}
	.bn-st {
		align-items: flex-start;
		gap: 12px;
	}
	.bn-txt {
		flex: 1 1 auto;
	}
	.bn-icon {
		margin-top: 2px; /* centred on the 24px title line */
	}
	/* the title row: title, a small fact, then Details at the row's end: one fixed place at every width */
	.bn-head {
		display: flex;
		align-items: baseline;
		gap: 8px;
		min-height: 24px;
	}
	.bn-row2 {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		column-gap: 12px;
		row-gap: 2px;
		margin-top: 2px;
		min-height: 20px;
	}
	.bn-row2--block {
		align-items: center;
	}
	/* desktop: Details follows the title text on the title row */
	.bn-det-ph {
		margin-left: 4px;
	}
	/* light: the held disc a step darker, so it holds 3:1 against the peach field */
	.bn[data-severity='held'] .bn-icon {
		filter: brightness(0.82);
	}
	/* light: the amber disc a step darker than its cream field (3:1); the dark glyph stays above 4.5:1 on it */
	.bn[data-severity='warning'] .bn-icon {
		filter: brightness(0.74);
	}
	:global(.dark) .bn[data-severity='held'] .bn-icon,
	:global(.dark) .bn[data-severity='warning'] .bn-icon {
		filter: none;
	}
	/* v2 light (ruling 2026-12-04, film fit): held and warning wear the film's warn face: the cream tint (warn tint 45% into the
	   surface, film-replica.css --f-warn-mix) and the BRIGHT amber disc (.8 .15 78, no darkening). The disc is told apart by its
	   dark glyph (--k-on-warning on the disc, > 7:1), as in the film; the line carries the edge */
	:global(html:not(.dark)) .bn--v2[data-severity='held'],
	:global(html:not(.dark)) .bn--v2[data-severity='warning'] {
		--h-tint: var(--k-warning-tint);
		--h-line: var(--k-warning-line);
		--h-mix: 45%;
	}
	:global(html:not(.dark)) .bn--v2[data-severity='held'] .bn-icon,
	:global(html:not(.dark)) .bn--v2[data-severity='warning'] .bn-icon {
		filter: none;
		background-color: var(--k-warning-solid);
		color: var(--k-on-warning);
	}
	/* a title never orphans one word on its last line */
	.bn-head :global([data-banner-title]) {
		text-wrap: balance;
	}
	/* SHAPE: the facts drawn, inline in the text column ahead of the sentence */
	.bn-sh {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		min-height: 20px; /* the chip row's box is the chip's 20px, whatever sits beside it */
		line-height: 20px;
	}
	/* the product Chip's geometry: 20px tall, 4px radius, so a banner with chips is as tall as one without */
	.bn-sh :global(.bn-chip),
	.bn-sh :global(.bn-ent) {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 20px;
		padding: 0 6px;
		border-radius: 4px;
		background: var(--k-surface);
		border: 1px solid color-mix(in oklab, var(--h-line) 70%, var(--k-line));
		white-space: nowrap;
	}
	/* a drawn entity (a name chip) takes t-ui-sm's metrics; the version chips carry the t-code-sm class */
	.bn-sh :global(.bn-ent) {
		font: 500 12px/16px var(--font-sans);
	}
	.bn-sh :global(.bn-chip--old) {
		color: var(--k-fg-muted);
		text-decoration: line-through;
		text-decoration-color: color-mix(in oklab, var(--k-fg-muted) 60%, transparent);
	}
	/* D2 (the owner's pick): a 24px disc, roomier padding, a consistent height */
	.bn-icon {
		width: 24px;
		height: 24px;
		margin-top: 0;
	}
	.bn-icon :global(svg) {
		width: 14px;
		height: 14px;
	}
	@container (min-width: 640px) {
		.bn {
			min-height: 80px;
		}
		.bn-st {
			padding: 16px;
			align-items: center;
		}
		.bn-acts {
			padding: 16px 16px 16px 0;
		}
		.bn-panel {
			padding-left: 52px;
		}
	}
	/* ACT: the buttons at the right edge, centred on the banner's height */
	.bn-acts {
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 4px 12px;
	}
	.bn-note {
		text-align: right;
	}
	.bn-acts :global(.btn),
	.bn-acts :global(.nav-link) {
		height: 32px;
		min-height: 32px;
	}
	.bn-acts :global(.nav-link) {
		display: inline-flex;
		align-items: center;
		padding-top: 0;
		padding-bottom: 0;
	}
	.bn-acts :global(.ar-end .btn-primary) {
		order: 1;
	}
	/* "⋯" sits LEFT of the visible pair, so the primary is the rightmost control at every width */
	.bn .bn-acts :global(.ar .ar-more) {
		order: -1;
	}
	.bn-panel {
		grid-column: 1 / -1;
		padding: 0 16px 12px 48px;
		order: 5;
	}
	/* a rule id in Details: mono 13, the facts row's id size (AD r4 nit) */
	.bn-text--mono {
		font: 400 13px/20px var(--font-mono);
	}
	.bn-panel[hidden] {
		display: none;
	}
	.bn-rows {
		display: grid;
		grid-template-columns: fit-content(18rem) minmax(0, 1fr);
		column-gap: 16px;
	}
	.bn-rows--tag {
		grid-template-columns: fit-content(18rem) max-content minmax(0, 1fr);
	}
	.bn-reow {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: baseline;
		padding: 6px 0;
	}
	.bn-reow + .bn-reow {
		border-top: 1px solid color-mix(in oklab, currentColor 10%, transparent);
	}
	.bn-body {
		padding-top: 6px;
	}
	.bn-rows + .bn-body {
		margin-top: 2px;
	}
	.bn-halo {
		animation: bn-halo-ping 1.6s cubic-bezier(0, 0, 0.2, 1) infinite;
	}
	@keyframes bn-halo-ping {
		75%,
		100% {
			transform: scale(1.9);
			opacity: 0;
		}
	}

	/* phone: statement, shape under the text track, buttons in a 44px row under a hairline; Details joins the title row */
	@container (max-width: 639px) {
		.bn,
		.bn--acts {
			grid-template-columns: minmax(0, 1fr);
		}
		.bn-st {
			padding: 12px;
		}
		.bn-det-ph {
			margin-left: auto;
		}
		.bn-acts {
			order: 2;
			align-self: stretch;
			padding: 0 12px 12px;
			justify-content: stretch;
		}
		.bn-panel {
			order: 3;
			padding: 0 12px 12px 48px;
		}
		.bn-acts > :global(*) {
			flex: 1 1 100%;
		}
		.bn-own {
			display: grid;
			grid-auto-flow: column;
			grid-auto-columns: minmax(0, 1fr);
			gap: 8px;
		}
		.bn-own :global(.btn) {
			width: 100%;
		}
		.bn-own > :global(*) {
			flex: 1 1 0;
			display: flex;
		}
		.bn-own :global(.btn),
		.bn-own :global(.nav-link),
		.bn-acts :global(.ar .btn) {
			flex: 1 1 0;
			min-width: 0;
			height: 44px;
			min-height: 44px;
			justify-content: center;
		}
		/* every visible button in the phone row shares the row equally (ActRow's own rule sizes by label, which left Retry narrower than its sibling) */
		.bn .bn-acts :global(.ar.ar-equal.ar-fill .ar-item:not(.ar-menu)) {
			flex: 1 1 0;
		}
		/* three controls would squeeze the pair and clip a label: "⋯" leaves the button row and sits at the end of the title row, beside Details (a 44px tap target), so the visible pair is equal width */
		.bn {
			position: relative;
		}
		.bn--more .bn-head,
		.bn:has(:global(.ar-more)) .bn-head {
			padding-right: 52px; /* the ⋯ 52px hit box (inset -10) never overlaps Details' own 44px box (AD r2 D1) */
		}
		.bn .bn-acts :global(.ar .ar-more) {
			position: absolute;
			top: 8px; /* the 32px box is centred on the 24px title line */
			right: 12px; /* the banner's side inset */
			order: 0;
		}
		/* a 32px visible box with the 44px tap target kept as an invisible hit area around it */
		.bn .bn-acts :global(.ar .ar-more .ar-more-btn) {
			width: 32px;
			min-width: 32px;
			height: 32px;
			min-height: 32px;
		}
		.bn .bn-acts :global(.ar .ar-more .ar-more-btn::after) {
			content: '';
			position: absolute;
			inset: -10px; /* at least 44 (ruling 2026-12-04: a lane measured 43): a 32px border box (30-31 padding box at fractional zoom) + 20 = 50-52px tap target; was: a 32px border box (30-31 padding box at fractional zoom) + 16 = 46px tap target (app-page lane measured 43 at -7) */
		}
		.bn-acts :global(.ar-more) {
			flex: 0 0 44px;
		}
		.bn-acts :global(.ar-more-btn) {
			width: 44px;
			min-width: 44px;
		}
		.bn-note {
			text-align: left;
		}
		.bn-rows,
		.bn-rows--tag {
			grid-template-columns: minmax(0, 1fr) auto;
		}
		.bn-reow {
			row-gap: 2px;
		}
		.bn-text {
			grid-column: 1 / -1;
			grid-row: 2;
		}
	}

	/* ── v2 (`?banner=v2`, Luka 2026-12-04): height fits content; ONE row (title, tokens, Details) where it fits, the tokens on a
	   second row only when they do not (the film's banner is the two-row case) ── */
	.bn--v2 {
		min-height: 0 !important;
	}
	/* THE FILM'S BANNER (film4.js "Rolled back automatically", Luka 2026-12-04 "match the quality and style of film"): a 24 disc centred on the
	   banner, the headline with Details right after it, the token line under it (chips 19-20 tall), the one action centred at the right; 80 tall
	   at desktop with a soft shadow. Headline 14/600 (the content cap; coordinator audit 2026-12-04) */
	.bn--v2 {
		box-shadow: 0 6px 10px -6px color-mix(in oklab, black 35%, transparent);
	}
	.bn--v2 .bn-head {
		flex-wrap: wrap;
		align-items: center;
		column-gap: 12px;
		row-gap: 4px;
	}
	.bn--v2 .bn-head :global([data-banner-title]) {
		font-size: 14px;
		font-weight: 600;
		line-height: 24px;
	}
	.bn--v2 .bn-det-ph {
		order: 1;
		margin-left: 0;
	}
	.bn--v2 .bn-facts {
		order: 2;
		flex-basis: 100%;
	}
	.bn--v2 .bn-icon {
		width: 24px;
		height: 24px;
		margin-top: 0;
	}
	.bn--v2 .bn-icon :global(svg) {
		width: 14px;
		height: 14px;
	}
	/* the film's version chips are mono 12; names mono 13; the word after a name ("failed") muted */
	.bn--v2 .bn-fchip.bn-mono {
		font-size: 12px;
	}
	/* v2 severity fields (Luka 2026-12-04 14:28 "why is this banner neutrally colored?", coordinator: every banner a muted severity tint,
	   film-tuned so stacked banners never read as a wall of red). The hue is the field and the line; the text stays neutral ink.
	   Light: each tint mixed down into the surface to the film's warn depth (45%); dark: the film's 58% for amber, red a step under it. */
	:global(html:not(.dark)) .bn--v2[data-severity='critical'] { --h-mix: 40%; }
	:global(html:not(.dark)) .bn--v2[data-severity='info'] { --h-mix: 45%; }
	:global(html:not(.dark)) .bn--v2[data-severity='success'] { --h-mix: 45%; }
	:global(.dark) .bn--v2[data-severity='critical'] { --h-mix: 40%; }
	:global(.dark) .bn--v2[data-severity='held'] { --h-mix: 58%; }
	:global(.dark) .bn--v2[data-severity='info'] { --h-mix: 40%; }
	:global(.dark) .bn--v2[data-severity='success'] { --h-mix: 40%; }
	/* a name: the film's unboxed cause, neutral ink */
	.bn-fv--wrap {
		flex-wrap: wrap;
	}
	/* THE GATE LIST (Luka 2026-12-06: boxed chips "ugly", a dotted run "no icons? new row for each?"). One row per gate, no box, border or fill:
	   [kind mark 14] [name, ink] [state, muted]. Every row is a subgrid of one parent, so the state column starts at one x in all rows.
	   Role: a list of causes under "Held by N gates"; the Gates tab's rows are the reference for mark + name, the facts row for the 13/18 rhythm. */
	.bn-fv--gates {
		display: block;
	}
	.bn-gates {
		display: grid;
		grid-template-columns: 14px max-content minmax(0, 1fr);
		column-gap: 8px;
		row-gap: 2px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.bn-grow {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: baseline;
		font: 500 13px/18px var(--font-sans);
		min-width: 0;
	}
	.bn-grow :global(.bn-gmark) {
		width: 14px;
		height: 14px;
		align-self: center;
		color: var(--k-fg-subtle);
	}
	.bn-gname {
		white-space: nowrap;
	}
	.bn-gstate {
		font-weight: 400;
		min-width: 0;
		overflow-wrap: normal;
		word-break: normal;
	}
	@container (max-width: 639px) {
		/* phone: the state wraps under the name, at the name's x */
		.bn-gates {
			grid-template-columns: 14px minmax(0, 1fr);
			row-gap: 4px;
		}
		.bn-grow {
			grid-template-columns: subgrid;
			row-gap: 0;
		}
		.bn-grow :global(.bn-gmark) {
			grid-column: 1;
			grid-row: 1;
		}
		.bn-gname {
			grid-column: 2;
			grid-row: 1;
			white-space: normal;
		}
		.bn-gstate {
			grid-column: 2;
			grid-row: 2;
		}
	}
	.bn-name {
		overflow-wrap: anywhere;
		min-width: 0;
	}
	.bn-facts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		column-gap: 12px; /* the film's spacing: tokens separate themselves, no dots */
		row-gap: 4px;
		margin: 0;
		min-width: 0;
	}
	.bn-sep {
		font: 500 13px/18px var(--font-sans);
	}
	.bn-fact {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 20px;
		min-width: 0;
	}
	.bn-fact dt {
		white-space: nowrap;
	}
	.bn-fv {
		display: inline-flex;
		flex-wrap: nowrap; /* "cart-smoke-test failed" stays one token; a long name wraps inside itself (.bn-name) */
		align-items: center;
		gap: 6px;
		margin: 0;
		min-width: 0;
	}
	/* a name chip: the product Chip's geometry (20 tall, radius 4), surface fill, neutral hairline, neutral ink */
	.bn-fchip {
		display: inline-flex;
		align-items: center;
		min-height: 20px;
		max-width: 100%;
		padding: 1px 6px;
		border-radius: 4px;
		background: var(--k-surface);
		border: 1px solid color-mix(in oklab, var(--h-line) 55%, var(--k-line));
		overflow-wrap: anywhere; /* a long check name wraps inside its chip; never clipped, never truncated */
	}
	/* every box token is 20 tall (16 line + 1 padding + 1 border each side), so a row of boxes and a row of plain text measure the same */
	.bn-fchip.bn-fval {
		line-height: 16px;
	}
	/* Luka 2026-12-04: nothing in content above 14; fact values 13 (the film's meta size), labels 12 (t-meta) */
	.bn-fval {
		font: 500 13px/18px var(--font-sans);
		font-feature-settings: 'tnum';
	}
	/* a name is not a figure: no tabular digits (they widen its hyphens against the same name in Details) */
	.bn-fval.bn-name {
		font-feature-settings: normal;
	}
	.bn-fval.bn-mono {
		font-family: var(--font-mono);
		font-weight: 400;
		font-size: 13px;
	}
	.bn-fchip--old {
		color: var(--k-fg-muted);
		text-decoration: line-through;
		text-decoration-color: color-mix(in oklab, var(--k-fg-muted) 60%, transparent);
	}
	/* phone: the same one line of tokens, wrapping in reading order (a long check name takes its own line where it falls) */
	@container (max-width: 639px) {
		/* Details: a 44px tap target around the 16px label (an invisible hit area, the ⋯ trigger's pattern) */
		.bn--v2 .bn-details {
			position: relative;
		}
		.bn--v2 .bn-details::after {
			content: '';
			position: absolute;
			inset: -16px -8px; /* 16 + 32 = 48 ≥ 44 at any zoom rounding (AD r7 measured 43 at -14) */
		}
		/* phone: two rows at most: [title … Details] then the tokens (Details never wraps to a third row behind long tokens) */
		.bn--v2 .bn-det-ph {
			order: 1;
			margin-left: auto;
		}
		.bn--v2 .bn-facts {
			order: 2;
			flex-basis: 100%;
		}
		/* a long check name gives way on the phone (it is the first row of Details); the state and age stay */
		.bn--v2 .bn-fact--phone-off {
			display: none;
		}
		/* the open Details sits under its statement, above the action row */
		.bn--v2 .bn-panel {
			order: 1;
		}
		.bn--v2 .bn-acts {
			order: 2;
		}
		.bn-facts {
			column-gap: 8px; /* AD r3 N3: the film's rollback line ([2.4.0] → [2.3.0] cart-smoke-test failed) holds one row at 390 */
			row-gap: 4px;
		}
		.bn-fact {
			gap: 6px;
		}
		.bn-fv {
			gap: 4px;
		}
		.bn-fchip {
			padding: 1px 4px;
		}
	}
	@container (min-width: 640px) {
		.bn--v2 .bn-panel {
			padding-left: 52px; /* the title's x (AD r2 nit: was 4px left of it) */
		}
		.bn--v2 .bn-st {
			padding: 15px 16px; /* 15 + 24 + 4 + 20 + 15 + 2 border = the film's 80 */
			align-items: center; /* the film: disc and action on one axis */
		}
		.bn--v2 .bn-acts {
			padding: 12px 16px 12px 0;
		}
	}

	/* the collapse: fade, then fold */
	.bn-collapse {
		display: grid;
		grid-template-rows: 1fr;
		transition:
			grid-template-rows 300ms cubic-bezier(0.45, 0, 0.55, 1),
			margin 300ms cubic-bezier(0.45, 0, 0.55, 1);
	}
	.bn-collapse--closing {
		grid-template-rows: 0fr;
		margin-bottom: 0 !important;
		transition-delay: 150ms;
	}
	.bn-collapse-inner {
		min-height: 0;
		transition: opacity 150ms ease 300ms;
	}
	.bn-collapse--closing > .bn-collapse-inner {
		opacity: 0;
		transition-delay: 0s;
		overflow: hidden;
	}
	@media (prefers-reduced-motion: reduce) {
		.bn-collapse,
		.bn-collapse--closing,
		.bn-collapse-inner {
			transition: none;
		}
		.bn-halo {
			animation: none;
		}
	}
</style>
