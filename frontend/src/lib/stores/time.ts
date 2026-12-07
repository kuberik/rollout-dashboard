import { readable } from 'svelte/store';

/**
 * THE ONE CLOCK, ONCE A SECOND, ON THE SECOND. It used to tick at 10 Hz, and every subscriber (37 components: ages, countdowns, the
 * timeline's "now" line, every page that derives "how long ago") re-rendered ten times a second for text that changes at most once a
 * second: measured idle on /apps, 18% of a core (1 Hz: 6%). Ticks are aligned to the wall-clock second so a countdown never shows a
 * second late, and a hidden tab does not tick at all; it catches up the moment it is visible again.
 */
function secondClock() {
	return readable<Date>(new Date(), (set) => {
		let timer: ReturnType<typeof setTimeout> | null = null;
		const schedule = () => {
			timer = setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
		};
		const tick = () => {
			timer = null;
			if (typeof document !== 'undefined' && document.hidden) return; /* resumed by visibilitychange */
			set(new Date());
			schedule();
		};
		const onVisible = () => {
			if (document.hidden || timer !== null) return;
			set(new Date());
			schedule();
		};
		if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
		set(new Date()); /* the first subscriber reads the real time, not the module's load time */
		schedule();
		return () => {
			if (timer !== null) clearTimeout(timer);
			if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
		};
	});
}

export const now = secondClock();

/** Kept for its callers (a progress pie filling over minutes); the same once-a-second clock as `now`. */
export const nowSecond = now;
