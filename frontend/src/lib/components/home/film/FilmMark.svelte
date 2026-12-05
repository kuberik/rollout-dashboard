<svelte:options runes={true} />

<script lang="ts">
	/**
	 * FILM MARK (exp/home-film). Role: the one 16px state slot of a Home film row or track stop. It maps home-film.ts's `Mark` onto the
	 * product's StatusMark for every live state, and draws the film's two quiet marks itself: `done` is film5.js's healthy dot (r 3 in the
	 * 16 slot, the success solid, as EnvRow--film draws it), `notreached` the film's hollow waiting ring. Why not StatusMark alone: it has no
	 * `done` dot and its `none` is not a ring. Hue lives only here (FILM-BAR §5a).
	 */
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { UndoOutline } from 'flowbite-svelte-icons';
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { waveMark, type MarkSiteState } from '$lib/view-models/wave-mark';
	import type { Mark } from './home-film';
	/** `back` (change page, `?opt=why`): a rolled-back place. LINEAGE: the rollback banner's own undo icon (Banner.svelte, severity warning) in a 16px disc in the held/amber tint and solid ink (StatusMark's held ring); never grey. `paused` is StatusMark's. */
	/** `dot` (Luka 2026-12-04 13:27, binding: no icon glyphs in env pills): an env stop draws the strip's own 6px dot (the shared WaveMark,
	    exp/wavemark ed61be654) instead of the 16px glyph mark; rows keep the glyph mark. */
	let { mark, recovered = false, label, dot = false }: { mark: Mark | 'back' | 'paused'; recovered?: boolean; label?: string; dot?: boolean } = $props();
	const site = $derived<MarkSiteState>(mark === 'back' ? 'rolledBack' : mark);
	const wm = $derived(waveMark([{ state: site, recovered }]));
</script>

<span class="fm" data-film-mark={mark} aria-label={label} role={label ? 'img' : undefined}>
	{#if dot}<WaveMark mark={wm} />
	{:else if mark === 'done'}<span class="fm-dot"></span>
	{:else if mark === 'notreached'}<span class="fm-ring"></span>
	{:else if mark === 'back'}<span class="fm-back"><UndoOutline class="h-3 w-3" aria-hidden="true" /></span>
	{:else if mark === 'approval-yours'}<StatusMark state="approval" yours />
	{:else if mark === 'approval'}<StatusMark state="approval" />
	{:else}<StatusMark state={mark} {recovered} />{/if}
</span>

<style>
	.fm { display: inline-grid; place-items: center; width: 16px; height: 16px; flex: none; }
	.fm-dot { width: 6px; height: 6px; border-radius: 999px; background: var(--k-success-solid); }
	/* the Banner's own rollback disc: the warning solid with the dark glyph, a step darker in light so it holds 3:1 on the surface (Banner.svelte .bn-icon) */
	.fm-back { display: inline-grid; place-items: center; width: 16px; height: 16px; border-radius: 999px; background: var(--k-warning-solid); color: #111827; filter: brightness(0.74); }
	:global(.dark) .fm-back { filter: none; }
	.fm-ring { width: 8px; height: 8px; border-radius: 999px; border: 1.5px solid var(--k-fg-disabled); }
</style>
