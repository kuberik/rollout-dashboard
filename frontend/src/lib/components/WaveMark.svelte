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
	 * FIXED SIZE (0px rule): always a 16px slot holding a 10px disc, whatever the state, so a state change repaints and moves nothing.
	 * YOURS: an approval the viewer can give (`mark.yours`) adds a 1px ring in the held orange at r 6.75, inside the 16px slot: same size, nothing moves.
	 * MOTION: only the checking slice breathes (opacity halo, 1.6s) and only the deploying slice sweeps (a rotating wedge, 2.4s, no
	 * real progress is exposed per site, so it is indeterminate). transform + opacity only, inside the slot. Off under
	 * prefers-reduced-motion; CSS animations also pause in hidden tabs and off-screen.
	 */
	import { slicePath, type WaveMark } from '$lib/view-models/wave-mark';
	import { TONE } from '$lib/view-models/state-tone';

	let { mark }: { mark: WaveMark } = $props();
	const id = `wm${uid++}`;
	const R = 5;
	const single = $derived(mark.slices.length === 1);
	/* ONE BADGE GRAMMAR, as StatusMark's chips: a 16px tinted disc with a 1px line and a glyph in the hue's ink. Held, paused, rolled back, stuck and
	   checking share the 1px weight; failed is the one solid disc with a white mark. Glyphs are drawn in a 24-unit box scaled into the badge. */
	type Badge = { tint: string; line: string; fg: string; glyph: string; box: number; sw: number; solid?: boolean };
	const PAUSE = 'M9 5.5v13M15 5.5v13', UNDO = 'M3 9h13a5 5 0 0 1 0 10H7M3 9l4-4M3 9l4 4', BANG = 'M12 6v7M12 18h.01', CLOCK = 'M12 7v5l3 2', ARC = 'M12 4a8 8 0 1 1-8 8';
	const BADGES: Partial<Record<string, Badge>> = {
		held: { tint: 'var(--k-held-tint)', line: 'var(--k-held-line)', fg: 'var(--k-held-fg)', glyph: PAUSE, box: 12, sw: 3 },
		paused: { tint: 'var(--k-held-tint)', line: 'var(--k-held-line)', fg: 'var(--k-held-fg)', glyph: PAUSE, box: 12, sw: 3 },
		rolledBack: { tint: 'var(--k-held-tint)', line: 'var(--k-held-line)', fg: 'var(--k-held-fg)', glyph: UNDO, box: 11, sw: 2.6 },
		stuck: { tint: 'var(--k-warning-tint)', line: 'var(--k-warning-line)', fg: 'var(--k-warning-fg)', glyph: BANG, box: 10, sw: 3 },
		checking: { tint: 'var(--k-progress-tint)', line: 'var(--k-progress-solid)', fg: 'var(--k-progress-fg)', glyph: CLOCK, box: 10, sw: 3 },
		deploying: { tint: 'var(--k-active-tint)', line: TONE.deploying.solid, fg: 'var(--k-active-fg)', glyph: ARC, box: 10, sw: 3 },
		failed: { tint: 'var(--k-danger-solid)', line: 'var(--k-danger-solid)', fg: '#fff', glyph: BANG, box: 10, sw: 3, solid: true }
	};
	const badgeOf = (kind: string): Badge | undefined => (single ? BADGES[kind] : undefined);
	const hollow = $derived(mark.slices.length === 1 && (mark.slices[0].kind === 'notreached' || mark.slices[0].kind === 'notaffected'));
	const wedge = `M8 8L8 ${8 - R}A${R} ${R} 0 0 1 ${(8 + R * Math.sin(Math.PI / 2)).toFixed(3)} 8Z`;
</script>

<svg class="wm" width="16" height="16" viewBox="0 0 16 16" role="img" aria-label={mark.label} data-wave-mark data-kinds={mark.slices.map((s) => s.kind).join(' ')}>
	{#if mark.yours && !(single && mark.slices[0].kind === 'held')}<circle data-yours cx="8" cy="8" r="6.75" fill="none" stroke={TONE['approval-yours'].ring ?? undefined} stroke-width="1" />{/if}
	{#if hollow}
		<circle cx="8" cy="8" r={R - 0.5} fill="none" stroke={TONE[mark.slices[0].kind as 'notreached' | 'notaffected'].solid} stroke-width="1" stroke-dasharray={mark.slices[0].kind === 'notreached' ? '2 1.5' : undefined} />
	{:else}
		<defs>
			{#each mark.slices as s, i (s.kind)}<clipPath id="{id}-c{i}"><path d={slicePath(s.from, s.to, R)} /></clipPath>{/each}
		</defs>
		{#each mark.slices as s, i (s.kind)}
			{#if badgeOf(s.kind)}
				{@const b = badgeOf(s.kind)!}
				{@const sc = b.box / 24}
				<!-- BADGE (single-slice marks): the product's StatusMark chip drawn as one 16px SVG, so a strip, an Apps row, Activity and /rollouts say held, paused, rolled back, stuck, checking and failed in ONE shape each: held/paused = pause bars, rolled back = undo arrow, stuck = "!", checking = clock, failed = the solid disc with "!". At 390 the strip drops its state words, so shape (not hue) has to carry it. The viewer's approval swaps the line for the held ring. A mixed wave keeps its pie. -->
				{#if s.kind === 'checking'}<circle class="wm-halo" cx="8" cy="8" r="8" fill={TONE.checking.solid} />{/if}
				<circle data-paused={s.kind === 'paused' ? '' : undefined} data-held={s.kind === 'held' ? '' : undefined} data-rolled-back={s.kind === 'rolledBack' ? '' : undefined} data-badge={s.kind} cx="8" cy="8" r={mark.yours && s.kind === 'held' ? 7.25 : 7.5} fill={b.tint} stroke={mark.yours && s.kind === 'held' ? (TONE['approval-yours'].ring ?? b.line) : b.line} stroke-width={mark.yours && s.kind === 'held' ? 1.5 : 1} />
<g class={s.kind === 'deploying' ? 'wm-arc' : undefined}>				<path d={b.glyph} transform="translate({8 - 12 * sc} {8 - 12 * sc}) scale({sc})" fill="none" stroke={b.fg} stroke-width={b.sw} stroke-linecap="round" stroke-linejoin="round" /></g>
			{:else if s.kind === 'paused' || s.kind === 'rolledBack'}
				<path d={slicePath(s.from, s.to, R)} fill={TONE.held.solid} />
			{:else if s.kind === 'notreached' || s.kind === 'notaffected'}
				<path d={slicePath(s.from, s.to, R)} fill={TONE[s.kind].solid} fill-opacity="0.3" />
			{:else if s.kind === 'checking'}
				<path class="wm-halo" d={slicePath(s.from, s.to, R + 1.5)} fill={TONE.checking.solid} />
				<path class="wm-solid" d={slicePath(s.from, s.to, R)} fill={TONE.checking.solid} />
			{:else if s.kind === 'deploying'}
				<path class="wm-track" d={slicePath(s.from, s.to, R)} fill={TONE.deploying.solid} fill-opacity="0.5" />
				<g clip-path="url(#{id}-c{i})"><path class="wm-sweep" d={wedge} fill={TONE.deploying.solid} /></g>
			{:else if s.kind === 'recovered'}
				<!-- RECOVERED: the failed disc with its fill taken out: a 1.5px danger ring (outer edge at R, so it fills exactly the disc's box), clipped to the slice -->
				<circle cx="8" cy="8" r={single ? 7.25 : R - 0.75} fill="none" stroke={TONE.recovered.solid} stroke-width="1.5" clip-path={single ? undefined : `url(#${id}-c${i})`} />
				<!-- the single ring keeps StatusMark's "!" in danger ink (it WAS a failure), so Activity and Newer builds draw one recovered mark -->
				{#if single}<path d={BANG} data-bang transform="translate(3 3) scale(0.4167)" fill="none" stroke={TONE.recovered.solid} stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />{/if}
			{:else}
				<path d={slicePath(s.from, s.to, R)} fill={TONE[s.kind].solid} />
			{/if}
		{/each}
	{/if}
</svg>

<style>
	.wm {
		display: block;
		flex: none;
		overflow: visible;
	}
	.wm-halo,
	.wm-sweep {
		transform-box: view-box;
		transform-origin: 8px 8px;
	}
	/* animation lives in the media query: reduced motion (and no-preference-less engines) get the static mark */
	@media (prefers-reduced-motion: no-preference) {
		.wm-halo {
			animation: wm-breathe 1.6s ease-in-out infinite;
		}
		.wm-arc { transform-origin: 8px 8px; animation: wm-sweep 1.2s linear infinite; }
		.wm-sweep {
			animation: wm-sweep 2.4s linear infinite;
		}
	}
	/* static halo for reduced motion: none (the amber slice itself is the state) */
	@media (prefers-reduced-motion: reduce) {
		.wm-halo,
		.wm-sweep {
			opacity: 0;
		}
		/* static deploying: the whole slice in the active solid (no wedge, so it never reads as a partial pie) */
		.wm-track {
			fill-opacity: 1;
		}
	}
	@keyframes wm-breathe {
		0%, 100% { opacity: 0; transform: scale(0.9); }
		50% { opacity: 0.3; transform: scale(1); }
	}
	@keyframes wm-sweep {
		to { transform: rotate(360deg); }
	}
</style>
