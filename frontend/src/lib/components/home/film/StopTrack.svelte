<svelte:options runes={true} />

<script lang="ts">
	/**
	 * STOP TRACK (exp/home-film). Role: where ONE change is on its app's environments, drawn as the film's environment strip
	 * (FILM-BAR §2: pills 28 tall, radius 6, joined by a hairline; the place the change is at is raised on surface with a strong edge).
	 *   size="row"   the change's place as a 24-tall pill (tier word 12/500 + mark + state word); every other stop a bare mark on the
	 *                line (done = the film dot, ahead = the hollow ring), 12 hairlines. One tier word per row, not three (text budget).
	 *   size="hero"  28-tall pills (tier word 13/500 + mark + the state word at the change's place), 32 hairlines: the spotlight
	 * A WAITING change's gate sits ON the hairline after the place it reached (the film's Progress draws the held gate between staging and
	 * prod), on a longer hairline, never as a pill. Why not EnvRow: it draws one ROLLOUT's sites from rollout data; a change's stops are
	 * tiers of its app and exist before any rollout does. Why not RepoCells: it draws a REPO's changes as beads in shared cells; this is one
	 * change's own path. Borrows EnvRow--film's raised current box and the film dot. Model: home-film.ts `trackOf` (unit-tested).
	 */
	import FilmMark from './FilmMark.svelte';
	import type { Track } from './home-film';
	let { track, size = 'row', word = null, recovered = false }: { track: Track; size?: 'row' | 'hero'; word?: string | null; recovered?: boolean } = $props();
	const gateAt = (i: number) => track.gateAfter === i;
	/* hero: the word sits at the change's place, or, for a change WAITING at a gate, on the stop the gate guards ("prod  Needs your approval") */
</script>

<span class="st st--{size}" data-stop-track>
	{#if track.gateAfter === -1 && track.gateMark}<span class="st-gate st-gate--lead"><FilmMark dot mark={track.gateMark} label="Waiting before {track.stops[0]?.tier}" /></span>{/if}
	{#each track.stops as s, i (s.tier)}
		{#if i > 0}<span class="st-join" class:st-join--gate={gateAt(i - 1)} class:st-join--done={s.kind !== 'next' || gateAt(i - 1)}>{#if gateAt(i - 1) && track.gateMark}<span class="st-gate"><FilmMark dot mark={track.gateMark} label="Waiting before {s.tier}" /></span>{/if}</span>{/if}
		{@const own = s.kind === 'here' || (track.gateAfter === i - 1 && !!track.gateMark)}
		{@const named = size === 'hero' || own}
		<span class="st-stop st-stop--{s.kind}" class:st-stop--bare={!named} class:st-stop--wide={named && !own} data-stop={s.tier} data-stop-kind={s.kind} title={named ? undefined : s.tier}>
			{#if named}<span class="st-tier">{s.tier}</span>{:else}<span class="sr-only">{s.tier}</span>{/if}
			<span class="st-m" class:st-m--ahead={s.mark === 'notreached'}><FilmMark dot mark={s.mark} recovered={s.kind === 'here' && recovered} /></span>
			{#if word && (s.kind === 'here' || (track.gateAfter === i - 1 && track.gateMark))}<span class="st-word">{word}</span>{/if}
		</span>
	{/each}
</span>

<style>
	.st { display: inline-flex; flex-wrap: wrap; align-items: center; row-gap: 6px; min-width: 0; max-width: 100%; }
	.st-stop { display: inline-flex; align-items: center; gap: 6px; border-radius: 6px; background: var(--k-subtle); border: 1px solid transparent; white-space: nowrap; }
	.st--row .st-stop { height: 24px; padding: 0 6px 0 8px; }
	.st-tier { font-size: 12px; font-weight: 500; line-height: 16px; color: var(--k-fg-muted); }
	.st-word { font-size: 12px; font-weight: 500; color: var(--k-fg-muted); }
	.st-stop--here { background: var(--k-surface); border-color: var(--k-line-strong); box-shadow: 0 1px 2px color-mix(in oklab, var(--k-fg) 8%, transparent); }
	.st-stop--here .st-tier { color: var(--k-fg); }
	.st-stop--next { background: transparent; border-color: var(--k-line); border-style: dashed; }
	.st-stop--next .st-tier { color: var(--k-fg-subtle); }
	.st--row .st-stop--bare { padding: 0; height: 16px; background: transparent; border: 0; }
	.st-join { position: relative; display: inline-grid; place-items: center; height: 1px; width: 16px; background: var(--k-line); flex: none; }
	.st-join--done { background: var(--k-line-strong); }
	.st-join--gate { width: 28px; height: 1px; }
	/* a phone draws the hero as a row track: one tier word (the place), the passed stops as bare marks (AD r1: no wrapped strip at 390) */
	.st-m { display: inline-flex; }
	@media (max-width: 639.98px) {
		/* the dashed pill already says "not reached": a bare hollow ring after it dangles (390: "staging Waiting  prod ○") */
		.st--hero .st-stop--next .st-m--ahead { display: none; }
		.st--hero .st-stop--next:has(.st-m--ahead) { padding: 0 10px; }
		/* a stop still AHEAD keeps its name (never a nameless ring); only passed stops collapse to bare marks */
		.st-stop--wide:not(.st-stop--next) { padding: 0; height: 16px; background: transparent; border: 0; }
		.st--hero .st-stop--wide.st-stop--next { height: 24px; padding: 0 8px; }
		.st-stop--wide:not(.st-stop--next) .st-tier { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
		/* the place's own chip keeps its room at 390 (its text sat 1px from the border), and the gate's join is long enough that the held badge, the gate mark and the chip do not touch */
		.st--hero .st-stop:not(.st-stop--wide) { height: 24px; padding: 0 8px 0 8px; }
		.st--hero .st-join--gate { width: 44px; }
	}
	/* the film's own strip size from a tablet up */
	@media (min-width: 640px) {
		.st--hero .st-stop { height: 28px; padding: 0 10px 0 12px; gap: 8px; }
		.st--hero .st-tier { font-size: 13px; color: var(--k-fg); }
		.st--hero .st-join { width: 32px; }
		.st--hero .st-join--gate { width: 48px; }
	}
	.st-gate { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 999px; background: var(--k-surface); }
	.st-gate--lead { position: static; transform: none; margin-right: 6px; }
</style>
