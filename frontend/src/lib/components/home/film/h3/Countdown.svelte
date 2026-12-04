<svelte:options runes={true} />

<script lang="ts">
	/**
	 * COUNTDOWN (exp/home-h3). Role: the one live number of an Up next row, 13 tabular neutral ink (sans: mono is only for a sha or a version). It ticks once per second on its own
	 * interval and reads the product's clock (NOW, home-data.ts), so nothing above it re-derives. `down` counts to `at`; at 0 it shows
	 * `done` until the next data poll drops the row (no invented state). `up` counts a wait since `at`.
	 */
	import { NOW } from '$lib/components/home/sketch/home-data';
	let { at, dir = 'down', done = 'Now' }: { at: number; dir?: 'down' | 'up'; done?: string } = $props();
	let t = $state(NOW.getTime());
	$effect(() => {
		t = NOW.getTime();
		const id = setInterval(() => { t = NOW.getTime(); }, 1000);
		return () => clearInterval(id);
	});
	/** "in 2m 56s" under an hour, "in 1h 12m" under a day, "in 2d 4h" beyond */
	export function clock(ms: number): string {
		const s = Math.floor(Math.max(0, ms) / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
		if (d > 0) return `in ${d}d ${h}h`;
		return h > 0 ? `in ${h}h ${m}m` : m > 0 ? `in ${m}m ${s % 60}s` : `in ${s % 60}s`;
	}
	const left = $derived(dir === 'down' ? at - t : t - at);
	const text = $derived(dir === 'down' && left <= 0 ? done : dir === 'down' ? clock(left) : clock(left).replace(/^in /, ''));
</script>

<span class="cd" data-countdown={dir}>{text}</span>

<style>
	/* identity (exp/identity): mono is for a sha and a version only; a countdown is the sans face with tabular figures */
	.cd { font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; color: var(--k-fg); white-space: nowrap; }
</style>
