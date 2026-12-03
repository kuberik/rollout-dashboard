<svelte:options runes={true} />

<script lang="ts">
	/**
	 * COUNTDOWN (exp/home-h3). Role: the one live number of an Up next row, mono 13 tabular neutral ink. It ticks once per second on its own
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
	const p2 = (n: number) => String(n).padStart(2, '0');
	/** 42:07 under an hour, 3:05:09 under a day, 2d 4h beyond */
	export function clock(ms: number): string {
		const s = Math.floor(Math.max(0, ms) / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
		if (d > 0) return `${d}d ${h}h`;
		return h > 0 ? `${h}:${p2(m)}:${p2(s % 60)}` : `${p2(m)}:${p2(s % 60)}`;
	}
	const left = $derived(dir === 'down' ? at - t : t - at);
	const text = $derived(dir === 'down' && left <= 0 ? done : clock(left));
</script>

<span class="cd" data-countdown={dir}>{text}</span>

<style>
	.cd { font-family: var(--font-mono, ui-monospace, monospace); font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; color: var(--k-fg); white-space: nowrap; }
</style>
