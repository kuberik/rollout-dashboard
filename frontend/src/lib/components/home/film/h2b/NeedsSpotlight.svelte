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
	import { tick } from 'svelte';
	import { schedulesLoading } from '../loading';
	import SkeletonBar from '$lib/components/skeleton/SkeletonBar.svelte';
	import ChangeIdentity from '$lib/components/new/identity/ChangeIdentity.svelte';
	import { changeRef } from '$lib/components/new/identity/identity';
	import StopTrack from '../StopTrack.svelte';
	import { askUrgency, type HomeFilm } from '../home-film';
	import { asksRollup, bareAge, spotlightText } from './ask-words';
	let { F, cap = 3 }: { F: HomeFilm; cap?: number } = $props();
	/* "+N more" unfolds in place, instantly (no height tween; FILM-BAR interactions rule) */
	let all = $state(false);
	/* folding back keeps the button under the finger (r5: at 390 it ended 313px above the viewport): instant, no smooth scroll */
	async function fold(e: MouseEvent) {
		const btn = e.currentTarget as HTMLElement;
		all = !all;
		if (all) return;
		await tick();
		const r = btn.getBoundingClientRect();
		if (r.top < 0 || r.bottom > innerHeight) btn.scrollIntoView({ block: 'center', behavior: 'instant' });
	}
	const asks = $derived(askUrgency(F.needs));
	const lead = $derived(asks[0] ?? null);
	const rest = $derived(asks.slice(1));
	const leadWord = $derived(lead ? (lead.failed ? lead.word : stateWord('approval', { compact: true })) : null);
	/* one state word; a failure in its product phrase, never the raw query */
	const why0 = $derived(lead ? (lead.failed ? lead.failPhrase : lead.opensAt ? 'Window opens' : lead.why) : null);
	/* each fact once: the check is named in the title row or the reason, never both (ask-words `spotlightText`) */
	const text = $derived(lead ? spotlightText(lead, why0) : { change: null, why: null });
	/* r5 (390 grow-after-paint): an ask whose change has not arrived yet (the viewer's changes load later; ~16s on stress) draws the row's
	   FINAL shape as a skeleton (title + meta lines, two title lines on a phone) instead of the bare app name, so nothing grows when it lands */
	const schedLoading = $derived(schedulesLoading());
	const pending = (n: { title: string | null; failed?: boolean }) => F.loading && !n.title && !n.failed;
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
				{#if pending(lead)}<span class="sp-id sp-pend" aria-hidden="true" data-spotlight-pending><SkeletonBar width="w-64" height="h-3.5" /><SkeletonBar width="w-40" height="h-3" /></span>
				{:else if text.change}<ChangeIdentity title={text.change} href={lead.href} tapLink strong app={lead.app} ref={leadRef} author={lead.author} class="sp-id" />
				{:else}<a href={lead.href} class="tap-link sp-name">{lead.app}</a>{/if}
				<span class="sp-act">
					{#if lead.approve}<ApproveButton target={lead.approve} fallbackHref={lead.href} class="btn btn-primary btn-sm max-sm:min-h-11" />
					{:else if lead.rollbackHref}<a href={lead.rollbackHref} class="btn btn-secondary btn-sm relative z-[1] max-sm:min-h-11" data-action="rollback"><UndoOutline class="h-4 w-4" aria-hidden="true" />Roll back</a>{/if}
				</span>
			</div>
			<!-- the film's env pills, the gate on the hop; a tier is done only if it runs the build (home-film.ts) -->
			<div class="sp-strip" data-spotlight-strip>
				<StopTrack track={lead.track} size="hero" word={leadWord} recovered={lead.recovered} />
				<!-- r5: until the schedules answer, a window ask's reason is not known yet ("Releases when the deploy window opens · 2h" turned into
				     "Window opens in 2d 17h" and the strip changed height): one skeleton line of the reason's size instead -->
				{#if schedLoading && !lead.failed}<span class="sp-swhy sp-swhy--pend" aria-hidden="true" data-spotlight-why-pending><SkeletonBar width="w-40" height="h-3" /></span>
				{:else if leadWhy || lead.age || lead.opensAt}<span class="sp-swhy">{#if leadWhy}<span>{leadWhy}</span>{/if}{#if lead.opensAt}<span class="sp-age" data-opens-at={lead.opensAt}><Countdown at={lead.opensAt} /></span>{:else if lead.age}<span class="sp-age">{bareAge(lead.age)}</span>{/if}</span>{/if}
			</div>
		</div>
		{#if rest.length}
			<div class="q" data-ask-queue>
				<ul class="change-rows" id="ask-queue-rows">{#each all ? rest : rest.slice(0, cap) as n (n.key)}{#if pending(n)}<li class="q-pend" aria-hidden="true" data-queue-pending><span class="q-pend-g"><SkeletonBar width="w-5" height="h-5" /></span><span class="q-pend-t"><SkeletonBar width="w-48" height="h-3.5" /><SkeletonBar width="w-32" height="h-3" /></span></li>{:else}<QueueRow row={n} />{/if}{/each}</ul>
				{#if rest.length > cap}<button type="button" class="q-all t-meta" data-ask-all aria-expanded={all} aria-controls="ask-queue-rows" onclick={fold}>{all ? 'Show fewer' : `+${rest.length - cap} more`}</button>{/if}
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
	.sp-swhy--pend { align-items: center; min-height: 20px; }
	.sp-age { font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; font-variant-numeric: tabular-nums; }
	.q { border-top: 1px solid var(--k-line); }
	/* pending shapes = the final ones: the identity block is title 20 + meta 20 (two title lines on a phone, below), a queue row is
	   ChangeRow's 56 (77 on a phone, where its title wraps) */
	.sp-pend { display: flex; flex-direction: column; justify-content: center; gap: 10px; min-height: 40px; }
	.q-pend { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center; min-height: 57px; border-top: 1px solid var(--k-line-subtle); }
	.q-pend:first-child { border-top: 0; }
	.q-pend-g { grid-column: 2; display: inline-flex; }
	.q-pend-t { grid-column: 3 / -2; display: flex; flex-direction: column; gap: 10px; padding-left: 4px; }
	/* one indent for every "+N more" on Home: the card inset (Fleet's and Up next's folds sit there too, AD h3c r4) */
	.q-all { display: flex; align-items: center; width: 100%; min-height: 44px; padding: 0 16px; border: 0; border-top: 1px solid var(--k-line-subtle); background: none; text-align: left; cursor: pointer; color: var(--k-fg-subtle); }
	.q-all:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.q-all:hover { color: var(--k-fg); }
	@media (max-width: 639.98px) {
		.sp-title { flex-wrap: wrap; row-gap: 8px; }
		.sp-title :global(.sp-id) { flex-basis: calc(100% - 32px); }
		.sp-title :global(.sp-id .cid-title) { white-space: normal; }
		.q-pend { min-height: 77px; }
		/* a phone Spotlight title of 30+ characters takes two lines in its ~260px column: reserve them (a short title gives 20 back once) */
		.sp-pend { min-height: 60px; }
		/* the reason takes its own line under the pills on a phone (it always does once it lands) */
		.sp-swhy--pend { flex-basis: 100%; }
		.sp-act { margin-left: 32px; flex-basis: calc(100% - 32px); order: 4; }
			.sp-age { order: 2; }
		.sp-why { order: 3; flex-basis: 100%; }
	}
</style>
