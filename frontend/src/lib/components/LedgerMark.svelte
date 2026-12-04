<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE LEDGER'S PLACE MARK, DRAWN OUTSIDE THE LEDGER (app page ?opt=film r6). ROLE: the strip's state family (EnvRow `tally`) and its
	 * site picker draw a place's state with exactly the glyph the app page's ledger row (PlaceRow film) draws for it: the "!" disc for a
	 * failure, the clock ring for checking, the person glyph for an approval (neutral; amber with the viewer's ring when yours), the held
	 * glyph for a hold. WHY NEW: WaveMark draws every state as a 10px disc (its job is a pie per wave); Luka 2026-12-04 ruled one drawing
	 * per state on this page, and AD r4 found the strip's discs beside the ledger's glyphs. Healthy / not reached stay WaveMark (the ledger's
	 * rest dot is a dot too). BORROWS: StatusMark / HeldGlyph, the PlaceRow film branch (no new shape).
	 */
	import StatusMark from './StatusMark.svelte';
	import HeldGlyph from './HeldGlyph.svelte';
	import WaveMark from './WaveMark.svelte';
	import { waveMark, type MarkSiteState } from '$lib/view-models/wave-mark';

	let { state, recovered = false, count = 1, label }: { state: MarkSiteState; recovered?: boolean; count?: number; label: string } = $props();
</script>

{#if state === 'approval' || state === 'approval-yours'}
	<span class="flex" role="img" aria-label={label} data-approval-glyph data-ledger-mark={state}><StatusMark state="approval" yours={state === 'approval-yours'} tone={state === 'approval' ? 'neutral' : undefined} /></span>
{:else if state === 'held'}
	<span class="flex" role="img" aria-label={label} data-ledger-mark={state}><HeldGlyph size={16} class="text-fg-muted" /></span>
{:else if state === 'failed' || state === 'stuck' || state === 'checking' || state === 'deploying'}
	<span class="flex" role="img" aria-label={label} data-ledger-mark={state}><StatusMark {state} {recovered} /></span>
{:else if state === 'done' && !recovered}
	<!-- AD r5 N1: the ledger's rest dot exactly (PlaceRow .pl-ok: the product's green, 5px, in the 16px slot), not WaveMark's 10px disc -->
	<span class="flex h-4 w-4 items-center justify-center" role="img" aria-label={label} data-ledger-mark={state}><span class="lm-ok rounded-full"></span></span>
{:else}
	<WaveMark mark={waveMark(Array.from({ length: Math.max(1, count) }, () => ({ state, recovered })), label)} />
{/if}

<style>
	.lm-ok { width: 5px; height: 5px; background: var(--k-success-solid); }
</style>
