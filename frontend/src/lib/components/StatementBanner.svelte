<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE ONE STATEMENT BANNER. Role: the page's single blocking/attention statement —
	 * a deployment failed, an approval is waiting, a place is held, checks are running.
	 * Pages pass CONTENT; the shell, the meta line and the action row's responsive
	 * behaviour live here so no page can diverge.
	 *
	 * Owner ruling 2026-11-02 (reviewing on a phone): the app page crammed three
	 * stacked full-width buttons in a column indented past the icon while /rollouts'
	 * failing lead had a 40px mark · title · chevron, a meta line "prod-eu-west ·
	 * Since 9h" and ONE action row spanning the card's inner width (primary flex-1,
	 * one compact secondary, the rest behind "⋯"). That lead is the reference; this
	 * is it as a component.
	 *
	 * Why not a new base: AlertPanel stays the base (never wrapped or overridden from
	 * outside). This component only composes it in its `actionBar` mode and fills its
	 * slots: `messageBody` carries the check line, the meta line (place chip · Since ·
	 * build) and the sentence; `actions` is `ActRow`. Proportions: the tab's signed
	 * banner (AlertPanel, 40px disc, 14px body).
	 *
	 * Disclosure (r34 S1b): `toggle` puts the one 44px chevron at the corner (AlertPanel owns it)
	 * for the statements that open in place (/needs-you, the Changes lead). `plain` is the same
	 * statement at rest in a LIST (neutral surface, no field): /needs-you's second and third
	 * cards. `slots` orders the meta line build · place · since · cause; it is one .dot-list at every width.
	 */
	import AlertPanel from './AlertPanel.svelte';
	import ActRow, { type Act } from './ActRow.svelte';
	import { page } from '$app/state';
	import Chip from './Chip.svelte';
	import FailedCheckLine from './FailedCheckLine.svelte';
	import { splitOpensClause } from '$lib/view-models/window-words';
	import HeldGlyph from './HeldGlyph.svelte';
	import CauseText from './CauseText.svelte';
	import type { Cause } from '$lib/view-models/gate-label';
	import { failingLead } from '$lib/view-models/attention';
	import type { HealthObservation } from '$lib/../types';
	import { canHover } from '$lib/can-hover.svelte';
	import { blur } from 'svelte/transition';
	import { Tooltip } from 'flowbite-svelte';
	import type { ComponentProps, Snippet } from 'svelte';

	export type { Act };
	type Severity = 'failed' | 'approval' | 'held' | 'checking' | 'info';

	let {
		severity,
		title,
		check,
		checkInk = true,
		recovered = false,
		observations = null,
		message,
		messageDesktopOnly = false,
		place,
		since,
		sinceLabel = 'Since',
		build,
		buildDesktopOnly = false,
		cause,
		causeDesktopOnly = false,
		change,
		slots = false,
		plain = false,
		follow = false,
		compact = false,
		checkAfterMeta = false,
		fact,
		toggle,
		age,
		body,
		primary: primaryIn,
		secondary: secondaryIn = [],
		openHref,
		phoneMax = 2,
		note,
		tooltips,
		open = true,
		pulse = false,
		footnoteLabel,
		footnoteBody,
		shape,
		anatomy,
		class: className = 'mb-0'
	}: {
		severity: Severity;
		title: string | Cause;
		/** the failing check: printed as the tab prints it (red mark · name · message) */
		check?: { name?: string; message?: string; cls?: string };
		/** the failing check's HealthCheck observations: a failed banner leads with the first drawable one as a figure (as the failure cards do) and the check line keeps its name + the budget */
		observations?: HealthObservation[] | null;
		checkInk?: boolean;
		/** a failed banner whose checks are all OK again: the check line draws the recovered ring, not the solid "!" */
		recovered?: boolean;
		/** one sentence under the title (what the wait or hold means) */
		/** a string, or a typed cause (a promotion gate drawn as » + chip) */
		message?: string | Cause;
		/** phone shows less (owner §5): the sentence is one tap away on the rollout, not printed below 640 */
		messageDesktopOnly?: boolean;
		/** the place this statement is about: an env chip */
		place?: { label: string; theme?: ComponentProps<typeof Chip>['theme'] };
		/** time in this state, already formatted ("9h"); prints "Since 9h" */
		since?: string;
		/** the word before the time: "Since 9h" (a failure, a place held) or "Waiting 19m" (an approval) */
		sinceLabel?: string;
		/** the one build this statement is about (mono) */
		build?: string;
		/** phone shows less (owner §5): the build is one tap away */
		buildDesktopOnly?: boolean;
		/** the one line of consequence on the meta line (the check's message, the approval's scope) */
		cause?: string;
		causeDesktopOnly?: boolean;
		/** a failure's CHANGE LINE (AlertPanel's third line): the change that failed; title · #ref · person */
		change?: ComponentProps<typeof AlertPanel>['change'];
		/** fixed tracks on the meta line from 640 (build | place | since | cause) */
		slots?: boolean;
		/** the statement at rest in a list: neutral surface */
		plain?: boolean;
		/** r34 needs-you r2 (additive): the actions follow a 56rem text track instead of flying to the far edge (AlertPanel `follow`) */
		follow?: boolean;
		/** r34 needs-you r2 (additive): title at most two lines, 32px disc below 640, facts truncate instead of wrapping (AlertPanel `compact`) */
		compact?: boolean;
		/** r34 needs-you r2 (additive): the failing check prints UNDER the meta line (title · facts · reason) instead of above it */
		checkAfterMeta?: boolean;
		/** r34 needs-you r2 (additive): the last fact on the meta line as a snippet (a link), in the cause's slot; wins over `cause` */
		fact?: Snippet;
		/** the corner chevron (open in place) */
		toggle?: { open: boolean; onclick: () => void; label: string; controls?: string };
		/** a short fact right after the title (Folio's clock + age) */
		age?: Snippet;
		/** extra rows under the meta line (e.g. one slotted row per failure); they own their own actions via ActRow */
		body?: Snippet;
		primary?: Act;
		secondary?: Act[];
		/** r34: a failure banner is never a dead end. When a failed statement carries no action at all (data.ts actionFor is null for the viewer) this link to the rollout tab is its one quiet action */
		openHref?: string;
		/** how many actions stay on the phone row (the lead + one side by default; 1 = the lead and "⋯") */
		phoneMax?: number;
		/** a line under the actions (why an action is disabled, on touch) */
		note?: string;
		/** hover tooltips by action `id` (desktop only) */
		tooltips?: Record<string, string>;
		open?: boolean;
		pulse?: boolean;
		footnoteLabel?: string;
		footnoteBody?: Snippet;
		/** drawn facts (a region chip) inline on the sentence's row */
		shape?: Snippet;
		/** banner v2 (`?banner=v2`): the kind's anatomy (generic title, glyph, facts), passed to the shell */
		anatomy?: import('$lib/view-models/banner-anatomy').BannerAnatomy;
		class?: string;
	} = $props();

	const tone = $derived(
		severity === 'failed' ? 'error' : severity === 'approval' || severity === 'held' ? 'pinned' : 'info'
	);
	/* v2 (coordinator ruling, AD r2 D9): blue only for Roll back; a Retry primary becomes the first secondary and Roll back takes the primary */
	const v2Early = $derived.by(() => { try { return !!anatomy && page.url.searchParams.get('banner') === 'v2'; } catch { return false; } });
	const demote = $derived(v2Early && primaryIn?.key === 'retry');
	const rbAt = $derived(demote ? (secondaryIn ?? []).findIndex((a) => a.key === 'rollback') : -1);
	const primary = $derived(demote ? (rbAt >= 0 ? secondaryIn[rbAt] : undefined) : primaryIn);
	const secondary = $derived(demote ? [{ ...primaryIn!, after: false }, ...secondaryIn.filter((_, i) => i !== rbAt)] : secondaryIn);
	const acts = $derived<Act[]>(severity === 'failed' && !primary && !secondary.length && openHref ? [{ label: 'Open rollout', href: openHref, after: true, key: 'open-rollout' }] : secondary);
	/* at most two visible buttons (the banner rule): the primary and one more; the rest go in "⋯" at every width */
	/* DOM order = visual order (Tab meets the primary last, as the eye does): no `after` reordering inside a banner */
	/* banner v2 (film density): ONE visible action, the rest in "⋯" */
	const v2 = $derived.by(() => {
		try {
			return !!anatomy && page.url.searchParams.get('banner') === 'v2';
		} catch {
			return false;
		}
	});
	const shown0 = $derived(v2 ? (primary ? 0 : 1) : primary ? 1 : 2);
	/* v2 (coordinator ruling 2026-12-04): a ⋯ that would hold ONE item is that item, inline */
	const shown = $derived(v2 && acts.length - shown0 === 1 ? shown0 + 1 : shown0);
	const visibleActs = $derived(acts.slice(0, shown).map((a) => (a.after && !a.quiet ? { ...a, after: false } : a)));
	const moreActs = $derived(acts.slice(shown));
	const hasActions = $derived(!!primary || acts.length > 0);
	/* the failure cards' rule (attention.ts): a measured figure leads, and the check line then says the name + the budget instead of repeating the figure in its message */
	const figure = $derived(severity === 'failed' && (check || observations?.length) ? (() => { const l = failingLead(check ?? null, observations); return l.kind === 'check' ? null : l; })() : null);
	/* the name appears once: with a figure it is the caption, and this line carries only the limit phrase and the observation's message */
	const shownCheck = $derived.by(() => {
		if (!figure) return check;
		const message = [figure.budget ?? figure.phrase, figure.detail].filter(Boolean).join(' \u00b7 ');
		return message ? { cls: check?.cls, message } : undefined;
	});
	const hasBody = $derived(!!(figure || check || place || since || build || cause || fact || message || body));
</script>

{#snippet checkLine(c: { name?: string; message?: string; cls?: string })}
	<!-- one line format on every banner: `<check> · <message>`, no second status mark (the banner's disc is the one);
	     a recovered check keeps FailedCheckLine's recovered ring, which IS the news -->
	{#if recovered}<FailedCheckLine check={c} danger ink={checkInk} {recovered} body />
	{:else}<p class="min-w-0" data-statement-check>{#if c.name}<span class="text-fg">{c.name}</span>{#if c.message}<span class="mx-1.5 text-fg-subtle" aria-hidden="true">·</span>{/if}{/if}{c.message ?? ''}</p>{/if}
{/snippet}
{#snippet bodySnip()}
			<div class="flex min-w-0 flex-col gap-2" data-statement-body>
				{#if figure}
					<!-- the measured figure as ONE line (banners system: title + one line); the big 32px figure is the card's, not the banner's -->
					<p class="min-w-0" data-observation-figure data-lead={figure.kind}><span class="tabular-nums">{figure.value}{figure.unit && figure.unit !== '%' && figure.unit !== '‰' ? ' ' : ''}{figure.unit}</span> {figure.label}{#if shownCheck?.message}<span class="mx-1.5 text-fg-subtle" aria-hidden="true">·</span>{shownCheck.message}{/if}</p>
				{:else if shownCheck && !checkAfterMeta}{@render checkLine(shownCheck)}{/if}
				{#if place || since || build || cause || fact}
					<!-- one .dot-list row at every width and in every banner (no fixed tracks: a track left a 50px hole between the sha and the badge) -->
					<div class="dot-list min-w-0" data-statement-meta>
						<div class="dot-list-row flex min-w-0 flex-wrap items-center gap-y-1">
							{#if slots}
								{#if build}<span class="t-code sb-build whitespace-nowrap text-fg {buildDesktopOnly ? 'max-sm:hidden' : ''}" data-statement-build>{build}</span>{/if}
								{#if place}<span class="flex items-center"><Chip role="env" label={place.label} theme={place.theme} wide class="shrink-0" /></span>{/if}
								{#if since}<span class="t-meta whitespace-nowrap tabular-nums text-fg-subtle">{sinceLabel} {since}</span>{/if}
							{:else}
								{#if place}<span class="flex items-center"><Chip role="env" label={place.label} theme={place.theme} /></span>{/if}
								{#if since}<span class="t-meta tabular-nums text-fg-subtle">{sinceLabel} {since}</span>{/if}
								{#if build}<span class="t-meta font-mono text-fg-muted {buildDesktopOnly ? 'max-sm:hidden' : ''}">{build}</span>{/if}
							{/if}
							{#if fact}<span class="t-ui-sm sb-cause min-w-0 max-w-full truncate text-fg-muted" data-statement-cause>{@render fact()}</span>
							{:else if cause}<span class="t-ui-sm sb-cause min-w-0 {compact ? 'max-w-full truncate' : ''} text-fg-muted {causeDesktopOnly ? 'max-sm:hidden' : ''}" data-statement-cause>{cause}</span>{/if}
						</div>
					</div>
				{/if}
				{#if shownCheck && checkAfterMeta && !figure}{@render checkLine(shownCheck)}{/if}
				{#if message && !figure}<p class="min-w-0 {messageDesktopOnly ? 'max-sm:hidden' : ''}">{#if typeof message !== 'string'}<CauseText parts={message} />{:else}{#each splitOpensClause(message) as part}{#if part.unit}<span class="whitespace-nowrap" data-opens-clause>{part.text}</span>{:else}{part.text}{/if}{/each}{/if}</p>{/if}
				{#if body}{@render body()}{/if}
			</div>
{/snippet}
{#snippet actionsSnip()}
			<ActRow {primary} secondary={visibleActs} more={moreActs} {phoneMax} align="end" equal />
			{#if note}<p class="t-meta basis-full opacity-80">{note}</p>{/if}
			{#if canHover.current && tooltips}
				{#each Object.entries(tooltips) as [id, text] (id)}
					<Tooltip triggeredBy="#{id}" placement="bottom" class="max-w-xs" transition={blur} transitionParams={{ duration: 300 }}>{text}</Tooltip>
				{/each}
			{/if}
{/snippet}

<AlertPanel
	{open}
	severity={tone}
	icon={severity === 'held' || severity === 'approval' ? HeldGlyph : undefined}
	{title}
	{change}
	{pulse}
	{plain}
	{follow}
	{compact}
	{toggle}
	extra={age}
	{shape}
	{footnoteLabel}
	{footnoteBody}
	{anatomy}
	class={className}
	actionBar={true}
	messageBody={hasBody ? bodySnip : undefined}
	actions={hasActions ? actionsSnip : undefined}

/>
