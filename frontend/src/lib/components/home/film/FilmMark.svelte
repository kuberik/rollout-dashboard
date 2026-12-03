<svelte:options runes={true} />

<script lang="ts">
	/**
	 * FILM MARK (exp/home-film). Role: the one 16px state slot of a Home film row or track stop. It maps home-film.ts's `Mark` onto the
	 * product's StatusMark for every live state, and draws the film's two quiet marks itself: `done` is film5.js's healthy dot (r 3 in the
	 * 16 slot, the success solid, as EnvRow--film draws it), `notreached` the film's hollow waiting ring. Why not StatusMark alone: it has no
	 * `done` dot and its `none` is not a ring. Hue lives only here (FILM-BAR §5a).
	 */
	import StatusMark from '$lib/components/StatusMark.svelte';
	import type { Mark } from './home-film';
	let { mark, recovered = false, label }: { mark: Mark; recovered?: boolean; label?: string } = $props();
</script>

<span class="fm" data-film-mark={mark} aria-label={label} role={label ? 'img' : undefined}>
	{#if mark === 'done'}<span class="fm-dot"></span>
	{:else if mark === 'notreached'}<span class="fm-ring"></span>
	{:else if mark === 'approval-yours'}<StatusMark state="approval" yours />
	{:else if mark === 'approval'}<StatusMark state="approval" />
	{:else}<StatusMark state={mark} {recovered} />{/if}
</span>

<style>
	.fm { display: inline-grid; place-items: center; width: 16px; height: 16px; flex: none; }
	.fm-dot { width: 6px; height: 6px; border-radius: 999px; background: var(--k-success-solid); }
	.fm-ring { width: 8px; height: 8px; border-radius: 999px; border: 1.5px solid var(--k-fg-disabled); }
</style>
