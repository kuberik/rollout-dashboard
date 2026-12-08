<svelte:options runes={true} />

<script lang="ts" module>
	let uid = 0;
</script>

<script lang="ts">
	/**
	 * ONE WAVE'S MARK in the environment strip (strip-dots). ROLE: the strip's only mark: a dot per tier (or per wave when the tier has
	 * waves), a pie when the wave's sites are in different states. WHY NEW: SiteMark drew one glyph per site (clock, spinner); the owner
	 * wants dots only, one per wave. BORROWS: the 16px slot and the state solids of StatusMark / the tabs' rest dot, Linear's pie status.
	 *
	 * FIXED SIZE (0px rule): always a 16px slot holding a 6px dot, whatever the state, so a state change repaints and moves nothing.
	 * YOURS: an approval the viewer can give (`mark.yours`) adds a 1px ring in the held orange at r 5, inside the 16px slot: same size, nothing moves.
	 * MOTION: only the checking slice breathes (its own opacity, inside the dot, 1.6s) and only the deploying slice sweeps (a rotating wedge, 2.4s, no
	 * real progress is exposed per site, so it is indeterminate). transform + opacity only, inside the slot. Off under
	 * prefers-reduced-motion; CSS animations also pause in hidden tabs and off-screen.
	 */
	import { slicePath, type WaveMark } from '$lib/view-models/wave-mark';
	import { TONE } from '$lib/view-models/state-tone';

	let { mark }: { mark: WaveMark } = $props();
	const id = `wm${uid++}`;
	/* Luka 2026-12-04 13:27 (binding): no icon glyphs in env pills, "oversized for the box". Every state is a small dot, the healthy dot's size
	   (6px, the film's healthy dot: film5.js mark 'dot' r 3); the 16px badge branch (pause bars, undo, "!", clock, arc) is gone. Shape now differs only for
	   not reached (dashed ring), not affected (ring), recovered (a ring) and the viewer's approval (a ring round the dot). */
	const R = 3;
	const single = $derived(mark.slices.length === 1);
	const hollow = $derived(mark.slices.length === 1 && (mark.slices[0].kind === 'notreached' || mark.slices[0].kind === 'notaffected'));
	/* the deploying slices, drawn as an HTML overlay (below) so the sweep runs on the compositor */
	const sweeps = $derived(hollow ? [] : mark.slices.filter((s) => s.kind === 'deploying'));
</script>

<!--
	THE SWEEP IS AN HTML OVERLAY, NOT AN SVG ELEMENT. Rotating an element inside an <svg> makes Chrome re-run style, LAYOUT and paint for the
	page every frame (measured: 60 layouts/s on /rollouts while one place deploys, ~8% of a core for a 6px dot). The same wedge rotating on an
	HTML element, clipped to its slice by CSS clip-path, is composited: no layout, no main-thread work per frame. Same picture, same 16px slot.
-->
{#if sweeps.length}
	<span class="wm-box">
		{@render svg()}
		{#each sweeps as s (s.kind)}
			<span class="wm-sweep-clip" style:clip-path="path('{slicePath(s.from, s.to, R)}')" aria-hidden="true">
				<span class="wm-sweep"><span class="wm-wedge" style:background={TONE.deploying.solid}></span></span>
			</span>
		{/each}
	</span>
{:else}
	{@render svg()}
{/if}

{#snippet svg()}

<svg class="wm" width="16" height="16" viewBox="0 0 16 16" role="img" aria-label={mark.label} data-wave-mark data-kinds={mark.slices.map((s) => s.kind).join(' ')}>
	{#if mark.yours}<circle data-yours cx="8" cy="8" r={R + 2} fill="none" stroke={TONE['approval-yours'].ring ?? undefined} stroke-width="1" />{/if}
	{#if hollow}
		<circle cx="8" cy="8" r={R - 0.5} fill="none" stroke={TONE[mark.slices[0].kind as 'notreached' | 'notaffected'].solid} stroke-width="1" stroke-dasharray={mark.slices[0].kind === 'notreached' ? '2 1.5' : undefined} />
	{:else}
		<defs>
			{#each mark.slices as s, i (s.kind)}<clipPath id="{id}-c{i}"><path d={slicePath(s.from, s.to, R)} /></clipPath>{/each}
		</defs>
		{#each mark.slices as s, i (s.kind)}
			{#if s.kind === 'paused' || s.kind === 'rolledBack' || s.kind === 'held'}
				<path data-badge={single ? s.kind : undefined} data-held={s.kind === 'held' ? '' : undefined} data-paused={s.kind === 'paused' ? '' : undefined} data-rolled-back={s.kind === 'rolledBack' ? '' : undefined} d={slicePath(s.from, s.to, R)} fill={TONE.held.solid} />
			{:else if s.kind === 'notreached' || s.kind === 'notaffected'}
				<path d={slicePath(s.from, s.to, R)} fill={TONE[s.kind].solid} fill-opacity="0.3" />
			{:else if s.kind === 'checking'}
				<!-- checking breathes INSIDE the dot (no halo past its edge) -->
				<path class="wm-solid wm-breathe" data-badge={single ? 'checking' : undefined} d={slicePath(s.from, s.to, R)} fill={TONE.checking.solid} />
			{:else if s.kind === 'deploying'}
				<path class="wm-track" data-badge={single ? 'deploying' : undefined} d={slicePath(s.from, s.to, R)} fill={TONE.deploying.solid} fill-opacity="0.5" />
			{:else if s.kind === 'recovered'}
				<!-- RECOVERED: the failed disc with its fill taken out: a 1.5px danger ring (outer edge at R, so it fills exactly the disc's box), clipped to the slice -->
				<circle cx="8" cy="8" r={R - 0.75} fill="none" stroke={TONE.recovered.solid} stroke-width="1.5" clip-path={single ? undefined : `url(#${id}-c${i})`} />
			{:else}
				<path data-badge={single && s.kind !== 'done' ? s.kind : undefined} d={slicePath(s.from, s.to, R)} fill={TONE[s.kind].solid} />
			{/if}
		{/each}
	{/if}
</svg>
{/snippet}

<style>
	.wm {
		display: block;
		flex: none;
		overflow: visible;
	}
	.wm-box {
		position: relative;
		display: block;
		flex: none;
		width: 16px;
		height: 16px;
	}
	.wm-sweep-clip,
	.wm-sweep {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.wm-sweep {
		transform-origin: 8px 8px;
	}
	/* the quarter-disc wedge, 12 to 3 o'clock round the centre (8,8), radius R = 3px */
	.wm-wedge {
		position: absolute;
		left: 8px;
		top: 5px;
		width: 3px;
		height: 3px;
		border-top-right-radius: 100%;
	}
	/* animation lives in the media query: reduced motion (and no-preference-less engines) get the static mark */
	@media (prefers-reduced-motion: no-preference) {
		.wm-breathe {
			animation: wm-breathe 1.6s ease-in-out infinite;
		}
		.wm-sweep {
			animation: wm-sweep 2.4s linear infinite;
		}
	}
	/* static halo for reduced motion: none (the amber slice itself is the state) */
	@media (prefers-reduced-motion: reduce) {
		.wm-sweep {
			opacity: 0;
		}
		/* static deploying: the whole slice in the active solid (no wedge, so it never reads as a partial pie) */
		.wm-track {
			fill-opacity: 1;
		}
	}
	@keyframes wm-breathe {
		0%, 100% { opacity: 1; }
		50% { opacity: 0.45; }
	}
	@keyframes wm-sweep {
		to { transform: rotate(360deg); }
	}
</style>
