<svelte:options runes={true} />

<script lang="ts">
	/**
	 * NEEDS YOU, THE SPOTLIGHT WITH SEVERAL ASKS (exp/home-h2; Luka 2026-12-03: "what happens when several things need attention at once").
	 * The asks in ONE order (home-film.ts `askUrgency`: prod failure, other failure, approvals waiting longest first, recovered failures).
	 *   mode="queue"  the first is the full-width spotlight; the rest a stacked queue under it, at most `cap` one-line QueueRows
	 *                 (links: only the lead acts, AD r1), then "+N more" to /needs-you.
	 *   mode="pager"  the same spotlight, stepped through the asks in place: "1 of N" with ‹ › in the card header (always visible),
	 *                 ArrowLeft / ArrowRight on the spotlight. One ask: no pager.
	 * The spotlight body: h2's title row, then h2's film env strip (Luka: h2's top "looks good"); `spot="chips"` (&spot=chips) swaps the
	 * strip for the AD r1 chip line [ENV] mark Word · why · age, for comparison only.
	 */
	import { InboxOutline, UndoOutline, ChevronLeftOutline, ChevronRightOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import ApproveButton from '$lib/components/new/ApproveButton.svelte';
	import { stateWord } from '$lib/components/new/state-words';
	import Chip from '$lib/components/Chip.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import FilmMark from '../FilmMark.svelte';
	import QueueRow from './QueueRow.svelte';
	import StopTrack from '../StopTrack.svelte';
	import { askUrgency, type HomeFilm } from '../home-film';
	import { asksRollup, bareAge } from './ask-words';
	let { F, mode = 'queue', cap = 3, spot = 'strip' }: { F: HomeFilm; mode?: 'queue' | 'pager'; cap?: number; /** 'strip' (default): h2's film env strip, which Luka liked; 'chips': the AD r1 one-line chips, kept behind &spot=chips for comparison */ spot?: 'strip' | 'chips' } = $props();
	const asks = $derived(askUrgency(F.needs));
	let at = $state(0);
	const i = $derived(mode === 'pager' ? Math.min(at, Math.max(asks.length - 1, 0)) : 0);
	const lead = $derived(asks[i] ?? null);
	const rest = $derived(mode === 'queue' ? asks.slice(1) : []);
	const leadWord = $derived(lead ? (lead.failed ? lead.word : stateWord('approval', { compact: true })) : null);
	/* AD r1: ONE chip line, one state word: [ENV] mark Word · why · age (a failure in its product phrase, never the raw query) */
	const leadWhy = $derived(lead ? (lead.failed ? lead.failPhrase : lead.why) : null);
	const step = (d: number) => { at = (i + d + asks.length) % asks.length; };
	function onkey(e: KeyboardEvent) {
		if (mode !== 'pager' || asks.length < 2) return;
		if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
		else if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
	}
</script>

{#if lead}
	<Card icon={InboxOutline} title="Needs you" padded={false} id="attention">
		{#snippet rollup()}
			{#if mode === 'pager' && asks.length > 1}
				<span class="pg" data-ask-pager>
					<span class="t-meta tabular-nums text-fg-subtle" aria-live="polite" data-ask-pos>{i + 1} of {asks.length}</span>
					<button type="button" class="pg-btn" aria-label="Previous ask" onclick={() => step(-1)} data-ask-prev><ChevronLeftOutline class="h-4 w-4" aria-hidden="true" /></button>
					<button type="button" class="pg-btn" aria-label="Next ask" onclick={() => step(1)} data-ask-next><ChevronRightOutline class="h-4 w-4" aria-hidden="true" /></button>
				</span>
			{:else}<span class="t-meta tabular-nums text-fg-subtle" data-needs-rollup>{asksRollup(asks)}</span>{/if}
		{/snippet}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div class="sp tap-zone" data-spotlight data-truth-app={lead.app} data-section="attention" tabindex={mode === 'pager' && asks.length > 1 ? 0 : undefined} onkeydown={onkey} role={mode === 'pager' && asks.length > 1 ? 'group' : undefined} aria-roledescription={mode === 'pager' && asks.length > 1 ? 'ask' : undefined} aria-label={mode === 'pager' && asks.length > 1 ? `${i + 1} of ${asks.length}: ${lead.app}` : undefined}>
			<div class="sp-title">
				<AppGlyph name={lead.app} size={32} />
				<a href={lead.href} class="tap-link sp-name">{lead.app}</a>
				{#if lead.build}<span class="sp-build" data-need-build>{lead.build}</span>{/if}
				{#if lead.title || lead.cause}<span class="sp-slash" aria-hidden="true">/</span><span class="sp-change">{#if lead.ref}<span class="sp-mono">{lead.ref}</span> {/if}{lead.cause ?? lead.title}</span>{/if}
				{#if lead.person}<span class="sp-who">{lead.person}</span>{/if}
				<span class="sp-act">
					{#if lead.approve}<ApproveButton target={lead.approve} fallbackHref={lead.href} class="btn btn-primary btn-sm max-sm:min-h-11" />
					{:else if lead.rollbackHref}<a href={lead.rollbackHref} class="btn btn-secondary btn-sm relative z-[1] max-sm:min-h-11" data-action="rollback"><UndoOutline class="h-4 w-4" aria-hidden="true" />Roll back</a>{/if}
				</span>
			</div>
			{#if spot === 'strip'}
			<!-- h2's strip, unchanged: the film's 28 env pills, the gate on the hop; a tier is done only if it runs the build (home-film.ts) -->
			<div class="sp-strip" data-spotlight-strip>
				<StopTrack track={lead.track} size="hero" word={leadWord} recovered={lead.recovered} />
				{#if leadWhy || lead.age}<span class="sp-swhy">{#if leadWhy}<span>{leadWhy}</span>{/if}{#if lead.age}<span class="sp-age">{bareAge(lead.age)}</span>{/if}</span>{/if}
			</div>
			{:else}
			<div class="sp-line" data-spotlight-line>
				<Chip role="env" theme={envTheme(lead.tier)} label={lead.tier} wide />
				<span class="sp-state"><FilmMark mark={lead.mark} recovered={lead.recovered} /><span data-need-word>{leadWord}</span></span>
				{#if leadWhy}<span class="sp-dot" aria-hidden="true">·</span><span class="sp-why">{leadWhy}</span>{/if}
				{#if lead.age}<span class="sp-dot" aria-hidden="true">·</span><span class="sp-age">{bareAge(lead.age)}</span>{/if}
			</div>
			{/if}
		</div>
		{#if rest.length}
			<div class="q" data-ask-queue>
				<ul class="m-0 list-none p-0">{#each rest.slice(0, cap) as n (n.key)}<QueueRow row={n} />{/each}</ul>
				{#if rest.length > cap}<a href="/needs-you" class="q-all t-meta" data-ask-all>+{rest.length - cap} more ›</a>{/if}
			</div>
		{/if}
	</Card>
{/if}

<style>
	.sp { position: relative; display: flex; flex-direction: column; gap: 16px; padding: 20px 16px 24px; }
	.sp:hover { background: var(--k-hover); }
	.sp:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }
	.sp-title { display: flex; align-items: center; gap: 12px; min-height: 40px; min-width: 0; }
	.sp-name { flex: none; font-size: 24px; font-weight: 600; letter-spacing: -0.02em; line-height: 1.15; color: var(--k-fg); }
	.sp-build { flex: none; font-family: var(--font-mono, ui-monospace, monospace); font-size: 20px; font-weight: 500; color: var(--k-fg-muted); }
	.sp-slash { flex: none; font-size: 20px; color: var(--k-fg-disabled); }
	.sp-change { min-width: 0; font-size: 16px; font-weight: 500; color: var(--k-fg-muted); }
	.sp-mono { font-family: var(--font-mono, ui-monospace, monospace); font-size: 14px; color: var(--k-fg-subtle); }
	.sp-who { flex: none; font-size: 12px; color: var(--k-fg-subtle); }
	.sp-act { margin-left: auto; display: inline-flex; gap: 8px; flex: none; }
	.sp-line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding-left: 44px; font-size: 13px; color: var(--k-fg-muted); }
	.sp-state { display: inline-flex; align-items: center; gap: 6px; font-weight: 500; color: var(--k-fg); }
	.sp-dot { color: var(--k-fg-disabled); }
	.sp-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 24px; padding-left: 44px; }
	.sp-swhy { display: inline-flex; align-items: baseline; gap: 12px; min-width: 0; font-size: 13px; color: var(--k-fg-muted); }
	.sp-why { min-width: 0; }
	.sp-age { font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; font-variant-numeric: tabular-nums; }
	.q { border-top: 1px solid var(--k-line); }
	.q-all { display: flex; align-items: center; min-height: 40px; padding: 0 16px 0 68px; border-top: 1px solid var(--k-line-subtle); color: var(--k-fg-subtle); }
	.q-all:hover { color: var(--k-fg); }
	.pg { display: inline-flex; align-items: center; gap: 4px; }
	.pg-btn { position: relative; display: inline-grid; place-items: center; width: 24px; height: 24px; margin: -4px 0; border-radius: 6px; color: var(--k-fg-muted); }
	/* a 44 tap target round the 24 button, so the card header keeps its 47 */
	.pg-btn::after { content: ''; position: absolute; inset: -10px -4px; }
	.pg-btn:hover { background: var(--k-hover); color: var(--k-fg); }
	.pg-btn:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: 1px; }
	@media (max-width: 639.98px) {
		.sp-title { flex-wrap: wrap; row-gap: 4px; }
		.sp-change { flex-basis: calc(100% - 44px); margin-left: 44px; order: 2; }
		.sp-slash { display: none; }
		.sp-who { order: 3; margin-left: 44px; }
		.sp-act { margin-left: 0; flex-basis: 100%; order: 4; }
		.sp-line, .sp-strip { padding-left: 0; }
		/* phone: the why takes its own line, no dangling separators */
		.sp-dot { display: none; }
		.sp-age { order: 2; }
		.sp-why { order: 3; flex-basis: 100%; }
	}
</style>
