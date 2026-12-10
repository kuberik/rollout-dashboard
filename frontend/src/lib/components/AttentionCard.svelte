<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE ATTENTION CARD (r39). ONE card for "this needs a person" on Home, Changes and Rollouts (it plays the roles
	 * NeedsYouCard rows and new/HoldingCard's approvals used to play; those stay for the pages not yet moved).
	 * Reference: the r39 kit `attentionCard()` (home-a9 `.icard` for the figure-led form, rail-d `.ac` for the title-led form).
	 *
	 * ANATOMY, top to bottom: status line (mark · word · "for 9h" · tier chip right) → the lead → the one fact → [identity row
	 * · drawing · change line] → actions. NEUTRAL finish: no tint, no gradient; state is the mark and the state word's ink.
	 *
	 *   figure-led  (a measured fact exists: `model.figure`)  8.2 % error rate / 5 of 6 prod regions, then a check line
	 *   title-led   (no measurement)                          the change title 18/600 + the check name: message (`checkFact`)
	 *   compact     status · lead · fact · actions only (Rollouts' band; the strand lives on the row below)
	 *
	 * Actions (view-models/failure-actions.ts `cardActs`): failing now = Roll back the one blue + "Open rollout ›"; recovered = Roll back, Retry, both outlined;
	 * approval = Approve the one blue (ApproveButton) + "Open ›". They hug their labels (full width only on a phone) and pin to the card's bottom.
	 * The whole card is a cover link; buttons sit above it. What the lead IS lives in view-models/attention.ts (unit-tested).
	 * Bands: `AttentionBand` below in this file's sibling `AttentionBand.svelte`.
	 */
	import { ExclamationCircleSolid, UndoOutline, RefreshOutline, UsersGroupOutline, CodeBranchOutline } from 'flowbite-svelte-icons';
	import type { Snippet } from 'svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import CheckGlyph from '$lib/components/CheckGlyph.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import ChangeIdentity from '$lib/components/new/identity/ChangeIdentity.svelte';
	import AppIdentity from '$lib/components/new/identity/AppIdentity.svelte';
	import { changeRef } from '$lib/components/new/identity/identity';
	import ApproveButton from '$lib/components/new/ApproveButton.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import { avatarSrc, rollbackOwnedReason, type ApprovalTarget } from '$lib/components/new/data';
	import type { AttentionModel } from '$lib/view-models/attention';
	import { TONE } from '$lib/view-models/state-tone';
	import { cardActs } from '$lib/view-models/failure-actions';
	import { retryActionHref } from '$lib/components/new/rollout-view';
	import { now } from '$lib/stores/time';
	import { formatTimeAgoCompact } from '$lib/utils';
	import { atoms } from '$lib/components/atoms/atoms-context';
	import RegionMeter from '$lib/components/atoms/RegionMeter.svelte';

	type Identity = { name: string; ref?: string; title?: string; person?: string; /** the person's GitHub login: the avatar is looked up by it (`person` is the display name) */ login?: string; you?: boolean; /** the change's repo, for the #PR / sha link (exp/identity) */ repo?: string };
	let {
		model,
		href,
		id,
		lead = false,
		compact = false,
		row = false,
		stack = false,
		drawing,
		meter,
		approve = null,
		approveFallbackHref,
		rollbackHref,
		retryHref,
		openHref,
		openLabel = 'Open rollout',
		note,
		quiet = false,
		appLead = false,
		class: className = ''
	}: {
		model: AttentionModel;
		/** the cover link (the rollout / change the card is about) */
		href: string;
		id: Identity;
		/** the band's lead card: figure at the large step */
		lead?: boolean;
		compact?: boolean;
		/** ship-home 2026-11-30: one ROW of a titled list Card (Home's Attention, one focal column): mark column · title 18/600 over one meta line
		 *  (app, person, tier, word, age) and the fact, the actions centred on the right; no border of its own (the Card draws it). Below 560px of the
		 *  row the actions take their own full-width row. Reference: the film's Gates "Release approval" moment and batch-1 home r7. */
		row?: boolean;
		/** r5-home (Home ?opt=1|2|3): a `row` whose actions sit under the meta line at every width, left-aligned with the text, so a wide row never parks Approve a screen away from its title */
		stack?: boolean;
		/** the object's environment row (PromotionLane, neutral) */
		drawing?: Snippet;
		/** a drawing under the figure in place of the threshold gauge */
		meter?: Snippet;
		/** Needs your approval: what Approve releases (acts in place) */
		approve?: ApprovalTarget | null;
		approveFallbackHref?: string;
		/** Failing: where Roll back goes (the tab's rollback entry) */
		rollbackHref?: string;
		/** where Retry goes (the rollout, which holds the retry and its confirmation): offered, and first, only for a recovered failure */
		retryHref?: string;
		/** the outlined secondary "Open rollout ›" */
		openHref?: string;
		openLabel?: string;
		/** one quiet line under the fact: what else is true of this app here (a Failing card's newer build waiting upstream) */
		note?: string;
		/** the page already spends its one primary (a page-level banner above the band): Roll back draws outlined here (ship-envs 2026-11-30, FILM-READY #4) */
		quiet?: boolean;
		/** a page of one environment, where several cards can share one commit title: the card leads with the APP at the film's name size (21/600)
		 * and the commit title drops to the line under it, wrapping (ship-envs AD r1 #1, 2026-11-30). Off everywhere else. */
		appLead?: boolean;
		class?: string;
	} = $props();
	/* a failure's age counts against the live clock, the banners' rule: one failure, one age */
	const forAge = $derived(model.forAgeAt ? `${model.recovered ? '' : 'for '}${formatTimeAgoCompact(model.forAgeAt, $now)}${model.recovered ? ' ago' : ''}` : model.forAge);

	const failed = $derived(model.state === 'failed');
	/* r42 atom: the approval's ratio figure ("5 of 6 prod regions") counted as a region meter */
	const AT = atoms();
	const ratio = $derived(AT.regions && model.figure?.kind === 'ratio' ? { k: Number(model.figure.value), n: Number(/of (\d+)/.exec(model.figure.unit)?.[1] ?? 0) } : null);
	const fig = $derived(model.figure);
	const retryLead = $derived(failed && model.recovered && !!retryHref);
	/* the actions of this state, in print order (view-models/failure-actions.ts `cardActs`) */
	/* another controller owns the failing rollout's wanted version: Roll back is drawn disabled with the header's reason */
	const ownedReason = $derived(rollbackOwnedReason(rollbackHref));
	const acts = $derived(cardActs({ state: failed ? 'failed' : 'approval', recovered: !!model.recovered, rollback: !!rollbackHref, retry: retryLead, open: !!openHref && !(retryLead && openHref === retryHref), approve: !!approve || !!approveFallbackHref }));
	const hasActions = $derived(acts.length > 0);
	const label = $derived(id.title || id.name);
	const idRef = $derived(changeRef({ ref: id.ref ?? null, repo: id.repo ?? null }));
	/* the tier chip names its place the way every env chip does: "prod-eu-west", a folded set "5 prod regions" (Chip splits it into the tinted tier + neutral place halves) */
	const tierLabel = $derived(!model.place ? model.tier : /^\d+ regions?$/.test(model.place) ? model.place.replace(/ (regions?)$/, ` ${model.tier} $1`) : `${model.tier}-${model.place}`);
</script>

{#snippet status()}
	<div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
		<span class="inline-grid shrink-0"><StatusMark state={failed ? 'failed' : 'approval'} recovered={failed && model.recovered} /></span>
		<span class="t-meta font-semibold {failed ? (model.recovered ? TONE.recovered.ink : 'text-fg') : 'text-fg'}" data-word>{model.word}</span>
		{#if forAge}<span class="t-meta tabular-nums text-fg-subtle">· {forAge}</span>{/if}
		{#if model.tier}<span class="ml-auto shrink-0"><Chip role="env" theme={envTheme(model.tier)} label={tierLabel} wide /></span>{/if}
	</div>
{/snippet}

{#snippet factLine(cls: string)}
	{#if model.fact}
		<p class="{cls} min-w-0">
			{#if fig || (failed && model.cls)}<span class="inline-flex shrink-0 translate-y-0.5 text-fg-subtle">{#if failed}<CheckGlyph cls={model.cls} class="h-3.5 w-3.5" />{:else}<UsersGroupOutline class="h-3.5 w-3.5" aria-hidden="true" />{/if}</span>{/if}
			<span class="min-w-0 [overflow-wrap:anywhere] {compact ? 'line-clamp-2' : fig ? 'line-clamp-2' : ''}" title="{model.fact.name ? model.fact.name + ': ' : ''}{model.fact.message}">{#if model.fact.name}<b class="font-medium text-fg">{model.fact.name}{model.fact.message ? ':' : ''}</b>{/if}{#if model.fact.message}{model.fact.name ? ' ' : ''}{model.fact.message}{/if}</span>
		</p>
	{/if}
{/snippet}

{#snippet noteLine()}
	{#if note ?? model.note}<p class="t-meta min-w-0 text-fg-subtle" data-note>{note ?? model.note}</p>{/if}
{/snippet}

{#snippet actions()}
	{#if hasActions}
		<div class="ac-act relative z-[1] mt-auto flex shrink-0 flex-wrap items-center gap-2" data-actions>
			{#each acts as a (a.key)}
				{#if a.key === 'approve'}
					<ApproveButton target={approve} fallbackHref={approveFallbackHref} class="btn btn-primary" icon />
				{:else if a.key === 'rollback'}
					{#if ownedReason}
						<button type="button" disabled title={ownedReason} class="btn {a.primary && !quiet ? 'btn-primary' : 'btn-secondary'}" data-action="rollback"><UndoOutline class="h-4 w-4" aria-hidden="true" />Roll back</button>
					{:else}
						<a href={rollbackHref} class="btn {a.primary && !quiet ? 'btn-primary' : 'btn-secondary'}" data-action="rollback"><UndoOutline class="h-4 w-4" aria-hidden="true" />Roll back</a>
					{/if}
				{:else if a.key === 'retry'}
					<a href={retryActionHref(retryHref ?? href)} class="btn btn-secondary" data-action="retry"><RefreshOutline class="h-4 w-4" aria-hidden="true" />Retry</a>
				{:else}
					<a href={openHref} class="btn btn-secondary" data-action="open">{openLabel} ›</a>
				{/if}
			{/each}
		</div>
	{/if}
{/snippet}

{#snippet figure()}
	{#if fig}
		<div class="min-w-0">
			<div class="flex min-w-0 flex-wrap items-baseline gap-x-2.5" data-lead={fig.kind}>
				<span class="ac-fig whitespace-nowrap font-semibold tabular-nums {model.recovered ? 'text-fg-muted' : 'text-fg'} {lead ? 'ac-fig--lead' : ''}" data-recovered={model.recovered || undefined}>{fig.value}{#if fig.unit}<small class="ml-0.5 whitespace-pre ac-unit font-normal tracking-normal text-fg-muted">{fig.unit.startsWith('of ') ? ' ' : ''}{fig.unit}</small>{/if}{#if model.recovered && !ratio}<small class="ml-1.5 whitespace-pre ac-unit font-normal tracking-normal text-fg-muted" data-at-failure>at failure</small>{/if}</span>
				<span class="t-body min-w-0 text-fg-muted [overflow-wrap:anywhere]">{fig.label}</span>
			</div>
			{#if meter}
				<div class="mt-2" data-meter>{@render meter()}</div>
			{:else if ratio && ratio.n > 1}
				<div class="mt-2 flex" data-meter><RegionMeter k={ratio.k} n={ratio.n} ink={failed ? 'danger' : 'held'} label="{ratio.k} of {ratio.n} {fig.label}" /></div>
			{:else if fig.gauge}
				<div class="relative mt-2 h-1 w-full rounded-full bg-subtle" role="img" aria-label="{fig.value}{fig.unit} against the limit" data-gauge>
					<span class="absolute inset-y-0 left-0 rounded-full {fig.gauge.over && !model.recovered ? 'bg-danger' : 'bg-fg-disabled'}" style:width="{Math.round(fig.gauge.fill * 100)}%"></span>
					<span class="absolute -inset-y-0.5 w-px bg-fg-muted" style:left="{fig.gauge.limitAt * 100}%"></span>
				</div>
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet identity()}
	<div class="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-3">
		<AppGlyph name={id.name} size={24} class="shrink-0" />
		<span class="t-card-title min-w-0 truncate text-fg">{id.name}</span>
		{#if drawing}<div class="min-w-0 flex-[1_1_240px]">{@render drawing()}</div>{/if}
	</div>
{/snippet}

{#snippet changeLine()}
	{#if id.title || id.ref}
		<p class="t-meta flex min-w-0 flex-1 items-center gap-2 text-fg-muted">
			{#if id.person && !id.you}<Avatar name={id.person} src={avatarSrc(id.login ?? id.person)} size={16} /><span class="whitespace-nowrap font-medium text-fg">{id.person}</span>{:else}<CodeBranchOutline class="h-3.5 w-3.5 shrink-0 text-fg-subtle" aria-hidden="true" /><b class="whitespace-nowrap font-medium text-fg">{id.you ? 'Your change' : 'Change'}</b>{/if}
			{#if id.ref}<span class="t-code shrink-0 text-fg-subtle">{id.ref}</span>{/if}
			{#if id.title}<span class="min-w-0 truncate">{id.title}</span>{/if}
		</p>
	{/if}
{/snippet}

{#if row}
<article class="ac ac-row relative min-w-0 hover:bg-hover {className}" class:ac-row--stack={stack} data-item data-state={model.state} data-variant="row">
	<a {href} class="absolute inset-0 z-0" aria-label={label}></a>
	<div class="ac-r">
		<span class="ac-r-mark inline-grid h-4 w-4 place-items-center"><StatusMark state={failed ? 'failed' : 'approval'} recovered={failed && model.recovered} /></span>
		<div class="flex min-w-0 flex-col gap-1.5">
			<h3 class="ac-title [overflow-wrap:anywhere] text-fg">{model.title || id.title || id.name}</h3>
			<div class="t-meta flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-fg-muted" data-identity>
				<span class="inline-flex items-center gap-1.5"><AppGlyph name={id.name} size={20} class="shrink-0" /><b class="font-medium text-fg">{id.name}</b></span>
				{#if id.ref}<span class="t-code text-fg-subtle">{id.ref}</span>{/if}
				{#if model.tier}<Chip role="env" theme={envTheme(model.tier)} label={tierLabel} wide />{/if}
				<!-- the state word is the mark's and the Card rollup's ("1 to approve", "1 failing"): said once; the row keeps only its age -->
				{#if forAge}<span class="whitespace-nowrap tabular-nums text-fg-subtle" data-age>{forAge}</span>{/if}
				{#if id.person && !id.you}<span class="inline-flex items-center gap-1.5"><Avatar name={id.person} src={avatarSrc(id.login ?? id.person)} size={16} /><span>{id.person}</span></span>{/if}
			</div>
			{@render factLine('t-body flex items-baseline gap-2 text-fg-muted')}
			{@render noteLine()}
		</div>
		{@render actions()}
	</div>
</article>
{:else}
<article class="ac relative flex min-w-0 flex-col rounded-md border border-line bg-surface {className}" class:ac-lead={lead} data-item data-state={model.state} data-variant={fig ? (compact ? 'figure-compact' : 'figure') : compact ? 'compact' : 'title'}>
	<a {href} class="absolute inset-0 z-0 rounded-md" aria-label={label}></a>
	{#if fig}
		<div class="flex flex-1 flex-col gap-3 px-4 pb-4 pt-3.5 sm:px-5 sm:pb-5">
			{@render status()}
			{#if compact}
				<!-- the app is the card's identity in every state; the full card carries it in its foot -->
				<div class="t-meta flex min-w-0 items-center gap-2" data-identity><AppGlyph name={id.name} size={20} class="shrink-0" /><b class="font-medium text-fg [overflow-wrap:anywhere]">{id.name}</b></div>
			{/if}
			{@render figure()}
			{@render factLine('t-meta flex items-center gap-2 text-fg-subtle')}
			{@render noteLine()}
			{#if compact}{@render actions()}{/if}
		</div>
		{#if !compact}
			<div class="flex flex-col gap-3 border-t border-line px-4 py-3 sm:px-5 sm:py-5">
				{@render identity()}
				<div class="ac-foot flex min-w-0 items-center gap-3">
					{@render changeLine()}
					{#if hasActions}{@render actions()}{/if}
				</div>
			</div>
		{/if}
	{:else}
		<div class="flex flex-1 flex-col {compact ? 'gap-2.5 p-4' : 'gap-3.5 p-4 sm:p-5'}">
			{@render status()}
			{#if appLead}
				<h3 class="ac-app flex min-w-0 items-center gap-3 text-fg" data-app-lead><AppGlyph name={id.name} size={24} class="shrink-0" /><span class="min-w-0 [overflow-wrap:anywhere]">{id.name}</span></h3>
				{#if model.title || (id.person && !id.you)}
					<!-- identity (exp/identity): title, then #PR · author (ChangeIdentity; the app is the lead above) -->
					<ChangeIdentity title={model.title || null} ref={idRef} author={id.you ? null : (id.login ?? id.person ?? null)} class="min-w-0" />
				{/if}
			{:else if model.title}<h3 class="ac-title text-fg">{model.title}</h3>{/if}
			{#if !compact && !appLead}
				<!-- identity (exp/identity): ONE meta line in the one order, app (glyph + name) · #PR or sha (linked) · author -->
				<ChangeIdentity layout="meta" ref={idRef} author={id.you ? null : (id.login ?? id.person ?? null)} class="min-w-0">
					{#snippet lead()}<span data-identity><AppIdentity name={id.name} tone="muted" /></span>{/snippet}
				</ChangeIdentity>
			{/if}
			{@render factLine('t-body flex items-baseline gap-2 text-fg-muted')}
			{@render noteLine()}
			{#if drawing && !compact}<div class="min-w-0">{@render drawing()}</div>{/if}
			{@render actions()}
		</div>
	{/if}
</article>
{/if}

<style>
	.ac { container-type: inline-size; }
	.ac :global(.btn) { position: relative; z-index: 1; }
	@container (max-width: 520px) {
		.ac-foot { flex-direction: column; align-items: stretch; }
		.ac-foot .ac-act { width: 100%; }
	}
	/* ship-home row: [16px mark] [body] [actions], the actions centred on the body; narrow rows put them on their own line under the body */
	.ac-r { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; column-gap: 12px; row-gap: 12px; align-items: center; padding: 16px; }
	.ac-r-mark { align-self: start; margin-top: 5px; }
	.ac-row .ac-act { margin-top: 0; flex-direction: row-reverse; justify-content: flex-start; }
	@container (max-width: 560px) {
		.ac-r { grid-template-columns: 16px minmax(0, 1fr); }
		.ac-row .ac-act { grid-column: 2 / -1; }
	}
	.ac-row--stack .ac-r { grid-template-columns: 16px minmax(0, 1fr); }
	.ac-row--stack .ac-act { grid-column: 2 / -1; justify-content: flex-end; }
	.ac-fig { font-size: 14px; line-height: 20px; } /* no-large-text rule (2026-12-04): the figure is 14/600 at most */
	.ac-fig--lead { font-size: 14px; line-height: 20px; }
	.ac-unit { font-size: 14px; }
	.ac-title { font-size: 14px; line-height: 20px; font-weight: 600; } /* no-large-text rule: card content tops out at 14/600 */
	.ac-app { font-size: 14px; line-height: 20px; font-weight: 600; }
	@media (max-width: 639px) {
				.ac-act { width: 100%; }
		.ac-act :global(.btn) { flex: 1; height: 44px; }
	}
</style>
