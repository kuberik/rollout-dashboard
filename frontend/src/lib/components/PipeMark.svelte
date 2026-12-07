<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE PIPELINE STEP MARK (exp/overview-film, 2026-11-29). Role: the 16px mark at the head of a Deployment pipeline step row, on
	 * the connector line. Why not StepDisc: that is a 28px disc, and the hero film's pipeline (the reference this card now matches)
	 * draws small marks; the owner rule is "no big hollow rings, small filled marks". Why not StatusMark alone: its healthy state is
	 * a 6px rest dot, which on a connector reads as a bead, not a finished step; a finished step in the film is the green check.
	 * So: done = the StatusMark family's 16px tint disc with a 1px success line and a check stroke; every live state (deploying,
	 * checking, held, failed) IS StatusMark; a step not reached yet is an 8px hollow ring in the line ink (EmptyGlyph's weight).
	 * Proportions: the 16px status column of the Health checks rows.
	 */
	import StatusMark from './StatusMark.svelte';

	let {
		state,
		label = undefined,
		pop = false,
		progress = null,
		spin = false
	}: {
		state: 'done' | 'deploying' | 'checking' | 'held' | 'failed' | 'pending';
		label?: string;
		pop?: boolean;
		/** a checking step with a known duration: 0..1 of it elapsed (StatusMark draws the pie) */
		progress?: number | null;
		/** a checking step with an unknown duration: the arc turns in the checking tone (StatusMark `spin`) */
		spin?: boolean;
	} = $props();
</script>

<span class="pm relative inline-flex h-4 w-4 shrink-0 items-center justify-center" class:pm-pop={pop} data-pipe-mark={state} title={label}>
	{#if state === 'done'}
		<span class="pm-done inline-flex h-4 w-4 items-center justify-center rounded-full">
			<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<path d="M5.5 12.5l4.5 4.5 8.5-9.5" />
			</svg>
		</span>
	{:else if state === 'pending'}
		<span class="pm-todo h-2 w-2 rounded-full"></span>
	{:else}
		<StatusMark {state} {progress} {spin} />
	{/if}
	{#if label}<span class="sr-only">{label}</span>{/if}
</span>

<style>
	/* AD r1-5: a finished step is a FILLED disc (History's row mark family), white check */
	.pm-done {
		background-color: var(--k-success-solid);
		color: #fff;
	}
	.pm-todo {
		box-shadow: inset 0 0 0 1.5px var(--k-fg-subtle);
		background-color: var(--k-surface);
	}
	/* an entrance only for a change watched live (`watched`), never on first paint */
	.pm-pop {
		animation: pm-pop 260ms var(--ease-out, ease-out);
	}
	@keyframes pm-pop {
		from {
			transform: scale(0.6);
			opacity: 0.4;
		}
		to {
			transform: scale(1);
			opacity: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.pm-pop {
			animation: none;
		}
	}
</style>
