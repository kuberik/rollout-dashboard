<svelte:options runes={true} />

<script lang="ts">
	/**
	 * NEEDS YOU, THE SPOTLIGHT WITH ITS QUEUE (Home's default since Luka picked h2b, 2026-12-03).
	 * The asks in ONE order (home-film.ts `askUrgency`: prod failure, other failure, approvals waiting longest first, recovered failures).
	 * The first is the full-width spotlight (title row, then the film env strip with the gate on the hop); the rest a stacked queue under it,
	 * at most `cap` one-line QueueRows (links: only the lead acts), then "+N more" unfolds the rest in place (AD h3c r4: /needs-you only redirected to Home).
	 */
	import { InboxOutline, UndoOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import ApproveButton from '$lib/components/new/ApproveButton.svelte';
	import { stateWord } from '$lib/components/new/state-words';
	import Countdown from '../h3/Countdown.svelte';
	import QueueRow from './QueueRow.svelte';
	import ChangeIdentity from '$lib/components/new/identity/ChangeIdentity.svelte';
	import { changeRef } from '$lib/components/new/identity/identity';
	import StopTrack from '../StopTrack.svelte';
	import { askUrgency, type HomeFilm } from '../home-film';
	import { asksRollup, bareAge, spotlightText } from './ask-words';
	let { F, cap = 3 }: { F: HomeFilm; cap?: number } = $props();
	/* "+N more" unfolds in place, instantly (no height tween; FILM-BAR interactions rule) */
	let all = $state(false);
	const asks = $derived(askUrgency(F.needs));
	const lead = $derived(asks[0] ?? null);
	const rest = $derived(asks.slice(1));
	const leadWord = $derived(lead ? (lead.failed ? lead.word : stateWord('approval', { compact: true })) : null);
	/* one state word; a failure in its product phrase, never the raw query */
	const why0 = $derived(lead ? (lead.failed ? lead.failPhrase : lead.opensAt ? 'Window opens' : lead.why) : null);
	/* each fact once: the check is named in the title row or the reason, never both (ask-words `spotlightText`) */
	const text = $derived(lead ? spotlightText(lead, why0) : { change: null, why: null });
	const leadWhy = $derived(text.why);
	const leadRef = $derived(lead ? changeRef({ prHref: lead.refHref, commitHref: lead.refHref, ref: lead.ref, repo: lead.repo }) : null);
</script>

{#if lead}
	<Card icon={InboxOutline} title="Needs you" padded={false} id="attention">
		{#snippet rollup()}<span class="t-meta tabular-nums text-fg-subtle" data-needs-rollup>{asksRollup(asks)}</span>{/snippet}
		<div class="sp tap-zone" data-spotlight data-truth-app={lead.app} data-section="attention">
			<div class="sp-title">
				<AppGlyph name={lead.app} size={20} />
				<!-- identity (exp/identity): the change, then app · ref · author in ONE meta line (ChangeIdentity); no version beside a change
				     title (it lives on the rollout and app pages). An ask with no change names the app alone. -->
				{#if text.change}<ChangeIdentity title={text.change} href={lead.href} tapLink strong app={lead.app} ref={leadRef} author={lead.author} class="sp-id" />
				{:else}<a href={lead.href} class="tap-link sp-name">{lead.app}</a>{/if}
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
				<ul class="change-rows" id="ask-queue-rows">{#each all ? rest : rest.slice(0, cap) as n (n.key)}<QueueRow row={n} />{/each}</ul>
				{#if rest.length > cap}<button type="button" class="q-all t-meta" data-ask-all aria-expanded={all} aria-controls="ask-queue-rows" onclick={() => (all = !all)}>{all ? 'Show fewer' : `+${rest.length - cap} more`}</button>{/if}
			</div>
		{/if}
	</Card>
{/if}

<style>
	.sp { position: relative; display: flex; flex-direction: column; gap: 16px; padding: 20px 16px 24px; }
	.sp:hover { background: var(--k-hover); }
	.sp:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.sp-title { display: flex; align-items: center; gap: 12px; min-height: 40px; min-width: 0; }
	.sp-name { flex: none; font-size: 14px; font-weight: 600; line-height: 20px; color: var(--k-fg); }
	.sp-title :global(.sp-id) { flex: 1 1 auto; min-width: 0; }
	.sp-act { margin-left: auto; display: inline-flex; gap: 8px; flex: none; }
	/* ONE glyph placement on Home, identity's ChangeRow: a 20 glyph at the card inset, the title on the track 32 in (glyph 20 + gap 12), so the
	   Spotlight's title, its strip, its action (phone) and the queue / Your changes titles below all start at one x, at every width (r5) */
	.sp-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 24px; padding-left: 32px; }
	.sp-swhy { display: inline-flex; align-items: baseline; gap: 12px; min-width: 0; font-size: 13px; color: var(--k-fg-muted); }
	.sp-why { min-width: 0; }
	.sp-age { font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; font-variant-numeric: tabular-nums; }
	.q { border-top: 1px solid var(--k-line); }
	/* one indent for every "+N more" on Home: the card inset (Fleet's and Up next's folds sit there too, AD h3c r4) */
	.q-all { display: flex; align-items: center; width: 100%; min-height: 44px; padding: 0 16px; border: 0; border-top: 1px solid var(--k-line-subtle); background: none; text-align: left; cursor: pointer; color: var(--k-fg-subtle); }
	.q-all:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.q-all:hover { color: var(--k-fg); }
	@media (max-width: 639.98px) {
		.sp-title { flex-wrap: wrap; row-gap: 8px; }
		.sp-title :global(.sp-id) { flex-basis: calc(100% - 32px); }
		.sp-title :global(.sp-id .cid-title) { white-space: normal; }
		.sp-act { margin-left: 32px; flex-basis: calc(100% - 32px); order: 4; }
			.sp-age { order: 2; }
		.sp-why { order: 3; flex-basis: 100%; }
	}
</style>
