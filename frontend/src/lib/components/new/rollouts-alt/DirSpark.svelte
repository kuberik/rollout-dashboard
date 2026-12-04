<svelte:options runes={true} />

<script lang="ts">
	/**
	 * DIR SPARK (rollouts-alt r4/r5). Role: one rollout's last 7 calendar days of deploys, in the Directory row and the r5 cards, a fixed 56x16 glyph.
	 * Why not R1Spark / DeployVolumeSparkline: R1Spark is a fluid 24-bar tile row; this is the row-sized one. It borrows R3Cadence's bars exactly
	 * (square, 2px gap, an empty day is a 2px stub, the busiest day = full height, a quiet day at least 30%) so the two read as one family. Neutral
	 * ink only: a deploy is not good or bad news. Always 7 bars, so a row is the same size at 10 or 1,000 rollouts.
	 */
	let { bars, class: className = '' }: { bars: number[]; class?: string } = $props();
	const n7 = $derived(Array.from({ length: 7 }, (_, i) => bars[bars.length - 7 + i] ?? 0));
	const max = $derived(Math.max(1, ...n7));
	const total = $derived(n7.reduce((s, n) => s + n, 0));
	const label = $derived(`${total} deploy${total === 1 ? '' : 's'} in 7 days`);
</script>

<span class="ds {className}" role="img" aria-label={label} title={label} data-spark data-total={total}>
	{#each n7 as c, i (i)}
		<span class="b" class:on={c > 0} style="height: {c === 0 ? '2px' : `${Math.max(30, (c / max) * 100)}%`}"></span>
	{/each}
</span>

<style>
	.ds { display: inline-flex; align-items: flex-end; gap: 2px; width: 56px; height: 16px; flex: none; }
	.b { flex: 1 1 0; min-width: 0; background: var(--k-line-strong, var(--k-line)); }
	.b.on { background: var(--k-fg-subtle); }
</style>
