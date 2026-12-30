<svelte:options runes={true} />

<script lang="ts">
	import { hueSolid } from '$lib/view-models/state-tone';
	import { formatShortDuration } from '$lib/view-models/stage-advance';

	/**
	 * ONE BAKE ROW'S PROGRESS: a quiet 4px track and `counted / length` on one line.
	 *
	 * Role: per-check bake progress under a row of the Health checks card. No existing component plays it: the Deployment pipeline
	 * card's `bar` + `timerRow` are local snippets of that card (one aggregate timer), and the check list had no clock at all.
	 * Borrows the pipeline card's proportions exactly (h-1 rounded-full track in `bg-line`, `t-code-sm` tabular figure, a whole-minute
	 * total) so the two read as one idiom. A row whose check is Pending keeps counting: the row's own state word says why.
	 * Width is the true fraction; nothing stripes or pulses.
	 */
	let { elapsedMs, totalMs, note = undefined }: { elapsedMs: number; totalMs: number; /** tooltip: what a waiting check is counting down to (the timeout) */ note?: string } = $props();
	const whole = (ms: number) => (ms >= 60_000 ? (ms % 60_000 === 0 ? `${ms / 60_000}m` : formatShortDuration(ms)) : `${Math.floor(ms / 1000)}s`);
	const pct = $derived(totalMs > 0 ? Math.max(0, Math.min(100, (elapsedMs / totalMs) * 100)) : 0);
</script>

<div class="flex items-center gap-3" data-testid="bake-meter" title={note}>
	<div class="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
		<div class="h-full rounded-full {hueSolid('progress')}" style="width: {pct}%"></div>
	</div>
	<span class="t-code-sm whitespace-nowrap tabular-nums text-fg"
		>{formatShortDuration(Math.min(elapsedMs, totalMs))}<span class="text-fg-subtle">{' / '}{whole(totalMs)}</span></span
	>
</div>
