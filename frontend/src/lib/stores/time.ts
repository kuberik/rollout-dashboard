import { readable } from 'svelte/store';

export const now = readable<Date>(new Date(), (set) => {
    const interval = setInterval(() => set(new Date()), 100);
    return () => clearInterval(interval);
});

/**
 * A ONE-SECOND clock for things that only need to move visibly once a second (a progress pie filling over minutes).
 * `now` above ticks at 10 Hz and every subscriber re-renders at that rate; a pie never needs that.
 */
export const nowSecond = readable<Date>(new Date(), (set) => {
    const interval = setInterval(() => set(new Date()), 1000);
    return () => clearInterval(interval);
});
