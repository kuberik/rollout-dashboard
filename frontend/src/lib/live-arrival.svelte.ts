/**
 * A ROW THAT ARRIVES LIVE GETS ONE LIGHT PASS (Luka 2026-12-07; the landing film's sweep). Which keys appeared since the last read,
 * but only for a change the person is watching: first render, navigation back, skeleton to data and a remounted tab draw settled
 * rows (`liveOpen()`, the same gate `watched` uses). Rows are keyed (a build's revision), so a reorder or a fold never plays it.
 *
 * Usage, during component init (it registers an effect):
 *   const arrivals = liveArrivals(() => builds.map((b) => b.revision ?? b.tag));
 *   <li class:arrive-live={arrivals.has(key)}>{#if arrivals.has(key)}<span class="arrive-clip" aria-hidden="true"><span class="arrive-band"></span></span>{/if}
 * The look lives in app.css (`.arrive-clip`, `.arrive-band`). `has` stays true for ARRIVE_MS, a little over the 650 ms pass.
 */
import { untrack } from 'svelte';
import { liveOpen } from '$lib/watched.svelte';

export const ARRIVE_MS = 800;

export function liveArrivals(keys: () => string[]): { has: (key: string) => boolean } {
	let seen: Set<string> | null = null;
	let fresh = $state<Set<string>>(new Set());
	const timers = new Set<ReturnType<typeof setTimeout>>();
	$effect.pre(() => {
		const cur = keys();
		untrack(() => {
			const was = seen;
			seen = new Set(cur);
			if (!was) return;
			const added = cur.filter((k) => !was.has(k));
			if (!added.length || !liveOpen()) return;
			fresh = new Set([...fresh, ...added]);
			const t = setTimeout(() => {
				timers.delete(t);
				const next = new Set(fresh);
				for (const k of added) next.delete(k);
				fresh = next;
			}, ARRIVE_MS);
			timers.add(t);
		});
	});
	$effect(() => () => timers.forEach(clearTimeout));
	return { has: (key) => fresh.has(key) };
}
