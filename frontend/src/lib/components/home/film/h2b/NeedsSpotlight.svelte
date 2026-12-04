<svelte:options runes={true} />

<script lang="ts">
	/**
	 * NEEDS YOU, THE SPOTLIGHT WITH ITS QUEUE (Home's default since Luka picked h2b, 2026-12-03).
	 * The asks in ONE order (home-film.ts `askUrgency`: prod failure, other failure, approvals waiting longest first, recovered failures).
	 * The first is the full-width spotlight (title row, then the film env strip with the gate on the hop); the rest a stacked queue under it,
	 * at most `cap` one-line QueueRows (links: only the lead acts), then "+N more" to /needs-you.
	 */
	import { InboxOutline, UndoOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import ApproveButton from '$lib/components/new/ApproveButton.svelte';
	import { stateWord } from '$lib/components/new/state-words';
	import Countdown from '../h3/Countdown.svelte';
	import QueueRow from './QueueRow.svelte';
	import StopTrack from '../StopTrack.svelte';
	import { askUrgency, type HomeFilm } from '../home-film';
	import { asksRollup, bareAge, spotlightText } from './ask-words';
	let { F, cap = 3 }: { F: HomeFilm; cap?: number } = $props();
	const asks = $derived(askUrgency(F.needs));
	const lead = $derived(asks[0] ?? null);
	const rest = $derived(asks.slice(1));
	const leadWord = $derived(lead ? (lead.failed ? lead.word : stateWord('approval', { compact: true })) : null);
	/* one state word; a failure in its product phrase, never the raw query */
	const why0 = $derived(lead ? (lead.failed ? lead.failPhrase : lead.opensAt ? 'Window opens' : lead.why) : null);
	/* each fact once: the check is named in the title row or the reason, never both (ask-words `spotlightText`) */
	const text = $derived(lead ? spotlightText(lead, why0) : { change: null, why: null });
	const leadWhy = $derived(text.why);
</script>

{#if lead}
	<Card icon={InboxOutline} title="Needs you" padded={false} id="attention">
		{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle" data-needs-rollup>{asksRollup(asks)}</span>{/snippet}
		<div class="sp tap-zone" data-spotlight data-truth-app={lead.app} data-section="attention">
			<div class="sp-title">
				<AppGlyph name={lead.app} size={32} />
				<span class="sp-id"><a href={lead.href} class="tap-link sp-name">{lead.app}</a>{#if lead.build}<span class="sp-build" data-need-build>{lead.build}</span>{/if}</span>
				<span class="sp-cc">{#if text.change}<span class="sp-slash" aria-hidden="true">/</span><span class="sp-change">{#if lead.ref}<span class="sp-mono">{lead.ref}</span>{' '}{/if}{text.change}</span>{/if}</span>
				<span class="sp-who">{lead.person ?? ''}</span>
				<span class="sp-act">
					{#if lead.approve}<ApproveButton target={lead.approve} fallbackHref={lead.href} class="btn btn-primary btn-sm max-sm:min-h-11" />
					{:else if lead.rollbackHref}<a href={lead.rollbackHref} class="btn btn-secondary btn-sm relative z-[1] max-sm:min-h-11" data-action="rollback"><UndoOutline class="h-4 w-4" aria-hidden="true" />Roll back</a>{/if}
				</span>
			</div>
			<!-- the film's env pills, the gate on the hop; a tier is done only if it runs the build (home-film.ts) -->
			<div class="sp-strip" data-spotlight-strip>
				<StopTrack track={lead.track} size="hero" word={leadWord} recovered={lead.recovered} />
				{#if leadWhy || lead.age || lead.opensAt}<span class="sp-swhy">{#if leadWhy}<span>{leadWhy}</span>{/if}{#if lead.opensAt}<span class="sp-age" data-opens-at={lead.opensAt}><Countdown at={lead.opensAt} /></span>{:else if lead.age}<span class="sp-age">{bareAge(lead.age)}</span>{/if}</span>{/if}
			</div>
		</div>
		{#if rest.length}
			<div class="q" data-ask-queue>
				<ul class="q-list m-0 list-none p-0">{#each rest.slice(0, cap) as n (n.key)}<QueueRow row={n} />{/each}</ul>
				{#if rest.length > cap}<a href="/needs-you" class="q-all t-meta" data-ask-all>+{rest.length - cap} more ›</a>{/if}
			</div>
		{/if}
	</Card>
{/if}

<style>
	.sp { position: relative; display: flex; flex-direction: column; gap: 16px; padding: 20px 16px 24px; }
	.sp:hover { background: var(--k-hover); }
	.sp:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	/* TRACKS (Luka 2026-12-04: "everything inline at different sizes"): glyph · identity (name 14/600, build 13 mono) · the change (one
	   line, truncates) · who · the action, each in its own column; ref and build share the 13 mono role */
	.sp-title { display: grid; grid-template-columns: 32px max-content minmax(0, 1fr) max-content max-content; align-items: center; column-gap: 12px; min-height: 40px; min-width: 0; }
	.sp-cc { display: flex; align-items: baseline; min-width: 0; }
	.sp-id { display: inline-flex; align-items: baseline; gap: 8px; white-space: nowrap; }
	.sp-name { flex: none; font-size: 14px; font-weight: 600; line-height: 20px; color: var(--k-fg); }
	.sp-build { flex: none; font-family: var(--font-mono, ui-monospace, monospace); font-size: 13px; font-weight: 500; color: var(--k-fg-muted); }
	.sp-slash { margin-right: 12px; font-size: 13px; color: var(--k-fg-disabled); }
	.sp-change { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 500; color: var(--k-fg-muted); }
	.sp-mono { font-family: var(--font-mono, ui-monospace, monospace); font-size: 13px; color: var(--k-fg-subtle); }
	.sp-who { flex: none; font-size: 12px; color: var(--k-fg-subtle); }
	.sp-act { display: inline-flex; gap: 8px; justify-self: end; }
	.sp-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 24px; padding-left: 44px; }
	.sp-swhy { display: inline-flex; align-items: baseline; gap: 12px; min-width: 0; font-size: 13px; color: var(--k-fg-muted); }
	.sp-why { min-width: 0; }
	.sp-age { font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; font-variant-numeric: tabular-nums; }
	.q { border-top: 1px solid var(--k-line); }
	/* ONE grid for the queue (QueueRow is its subgrid): mark · glyph · app · tag · fact · age at the same x on every row */
	.q-list { display: grid; grid-template-columns: 8px 16px 20px max-content max-content minmax(0, 1fr) max-content 8px; column-gap: 8px; }
	@media (max-width: 639.98px) { .q-list { display: block; } }
	.q-all { display: flex; align-items: center; min-height: 44px; padding: 0 16px 0 68px; border-top: 1px solid var(--k-line-subtle); color: var(--k-fg-subtle); }
	.q-all:hover { color: var(--k-fg); }
	@media (max-width: 639.98px) {
		.sp-title { display: flex; flex-wrap: wrap; row-gap: 4px; }
		.sp-change { white-space: normal; }
		.sp-cc { display: contents; }
		.sp-change { flex-basis: calc(100% - 44px); margin-left: 44px; order: 2; }
		.sp-slash { display: none; }
		.sp-who { order: 3; margin-left: 44px; }
		.sp-act { margin-left: 0; flex-basis: 100%; order: 4; }
		.sp-strip { padding-left: 0; }
			.sp-age { order: 2; }
		.sp-why { order: 3; flex-basis: 100%; }
	}
</style>
