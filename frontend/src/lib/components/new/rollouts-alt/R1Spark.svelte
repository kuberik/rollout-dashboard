<svelte:options runes={true} />

<script lang="ts">
	/**
	 * R1 SPARK (rollouts-alt r1). Role: the 24-hour volume of one state in a Fleet tile, hourly bars, fluid width, 20px tall.
	 * Why not DeployVolumeSparkline: it is a fixed 64px glyph over Rollout[] and one hue; a tile needs a fluid bar row over bucket counts.
	 * Borrows its shape (square 1px-gapped bars, a 20% stub for an empty hour, the tallest bar = the busiest hour). Ink is neutral; only
	 * `success` (Landed) takes the product's one green, as the DeployVolumeSparkline does. Same size at 10 or 1,000 rows: always 24 bars.
	 */
	let { bars, tone = 'neutral', label }: { bars: number[]; tone?: 'neutral' | 'success'; label: string } = $props();
	const max = $derived(Math.max(1, ...bars));
	const total = $derived(bars.reduce((s, n) => s + n, 0));
</script>

<span class="sp" role="img" aria-label={label} title={label} data-spark data-total={total}>
	{#each bars as n, i (i)}
		<span class="b" class:on={n > 0} class:ok={tone === 'success' && n > 0} style="height: {n === 0 ? 15 : Math.max(35, (n / max) * 100)}%"></span>
	{/each}
</span>

<style>
	.sp { display: flex; align-items: flex-end; gap: 2px; height: 20px; width: 100%; min-width: 0; }
	.b { flex: 1 1 0; min-width: 0; background: var(--k-line); }
	.b.on { background: var(--k-fg-subtle); }
	.b.ok { background: var(--k-success-solid); }
</style>
