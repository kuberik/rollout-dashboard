<svelte:options runes={true} />

<script lang="ts">
	/**
	 * MINI BARS: n small bars, ActivityChart's bars without axes. Same geometry (slot * 0.5 wide, capped at 22; 3px rounded top via the shared
	 * `barPath`), same fills (`ac-ok`: --k-fg-subtle 65% on surface). Neutral only: failures are told by the count and its mark, never a red cap. A zero day is a 2px stub. Today's (last) bar is one step stronger neutral ink, not a hue. No gridlines, axes or numbers.
	 */
	import { barPath } from '$lib/components/charts/ActivityChart.svelte';
	let { values, height = 32, label }: { values: number[]; height?: number; label: string } = $props();

	let width = $state(0);
	const W = $derived(Math.max(40, width));
	const n = $derived(Math.max(1, values.length));
	const slot = $derived(W / n);
	const barW = $derived(Math.max(2, Math.min(22, slot * 0.5)));
	const top = $derived(Math.max(Number.EPSILON, ...values));
	const hOf = (v: number) => (v <= 0 ? 0 : Math.max(2, (v / top) * height));
</script>

<div class="mb" style="height: {height}px" bind:clientWidth={width}>
	<svg width={W} {height} viewBox="0 0 {W} {height}" class="block" role="img" aria-label={label}>
		{#each values as v, i (i)}
			{@const h = v <= 0 ? 2 : hOf(v)}
			{@const cx = slot * i + slot / 2}
			<path class="mb-bar" class:mb-now={i === values.length - 1} d={barPath(cx - barW / 2, height - h, barW, h, Math.min(3, barW / 2))} />
		{/each}
	</svg>
</div>

<style>
	.mb { width: 100%; min-width: 0; }
	.mb-bar { fill: color-mix(in oklab, var(--k-fg-subtle) 65%, var(--k-surface)); }
	.mb-now { fill: color-mix(in oklab, var(--k-fg-subtle) 90%, var(--k-surface)); }
</style>
