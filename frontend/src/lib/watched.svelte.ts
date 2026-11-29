/**
 * ANIMATE ONLY WHAT YOU WATCH HAPPEN (owner, 2026-11-28; ported by hand from r3's `lib/film/watched.svelte.ts`, trimmed: no film flag,
 * no replay bypass). The one gate the rollout Overview uses to decide whether a state change may play its entrance (a mark popping in,
 * the selection bar sliding, a connector filling).
 *
 *   A change animates only when it arrives LIVE while the page is open (a poll or stream patch of data already on screen).
 *   First render, navigation, refresh, a remounted tab and data arriving from a first fetch all draw the settled state, still.
 *   Progress that is actually happening (the turning arc of a deploying step, a check timer's bar) is not an entrance and keeps moving.
 *
 * Usage, during component init (it registers an effect):
 *   const w = watched(() => key);        // w.on is true only right after a LIVE change of `key`
 *   <div class:x-live={w.on}>            // entrance CSS hangs off `.x-live`, never off first paint
 *
 * `w.on` needs both: this instance saw the value CHANGE after it mounted (a remount starts settled), and the page is not settling
 * (`liveOpen()`: no query waiting for its first data, SETTLE_MS after the last one landed, NAV_MS after a navigation).
 * `initSettle(queryClient)` installs the query-cache listener; `holdSettle()` is called on every navigation (rollout +layout.svelte).
 */
import { untrack } from 'svelte';
import type { QueryClient } from '@tanstack/svelte-query';

export const SETTLE_MS = 600;
export const NAV_MS = 900;
export const BOOT_MS = 1500;

const clock = (): number => (typeof performance !== 'undefined' ? performance.now() : 0);
let holdUntil = clock() + BOOT_MS;
let firstFetches = 0;

/** keep the gate closed for `ms` more (a navigation, a tab coming back, first data landing) */
export function holdSettle(ms: number = NAV_MS): void {
	holdUntil = Math.max(holdUntil, clock() + ms);
}

/** true when a change happening now is one the person is watching arrive */
export function liveOpen(): boolean {
	return firstFetches === 0 && clock() >= holdUntil;
}

/** test hook: open (or close) the gate now */
export function _resetSettle(open = true): void {
	firstFetches = 0;
	holdUntil = open ? 0 : clock() + 1e9;
}

/** hold the gate while any query is waiting for its FIRST data, and SETTLE_MS after the last one lands. Returns the unsubscribe. */
export function initSettle(qc: QueryClient): () => void {
	if (typeof window === 'undefined') return () => {};
	const count = () => qc.getQueryCache().getAll().filter((q) => q.state.data === undefined && q.state.fetchStatus === 'fetching').length;
	const onVis = () => {
		if (!document.hidden) holdSettle(1200);
	};
	document.addEventListener('visibilitychange', onVis);
	const unsub = qc.getQueryCache().subscribe(() => {
		const was = firstFetches;
		firstFetches = count();
		if (was > 0 && firstFetches === 0) holdSettle(SETTLE_MS);
	});
	return () => {
		unsub();
		document.removeEventListener('visibilitychange', onVis);
	};
}

/** `on` flips true when `read()` changes after this instance mounted AND the page is live; a later change while settling clears it */
export function watched<T>(read: () => T, eq: (a: T, b: T) => boolean = Object.is): { readonly on: boolean } {
	let prev = untrack(read);
	let on = $state(false);
	$effect.pre(() => {
		const v = read();
		untrack(() => {
			if (eq(v, prev)) return;
			prev = v;
			on = liveOpen();
		});
	});
	return {
		get on() {
			return on;
		}
	};
}
