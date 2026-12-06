/**
 * THE ONE "LANDED, LAST 24 HOURS" WINDOW. Home's Landed count (home-page.ts landedToday), Home's Landed card (home/film/h3/landed.ts)
 * and /changes' "Landed 24h" chip (changes-plumb / changes-scope) all ask this function, so they cannot disagree.
 * A rolling 24 hours back from the page's clock (`NOW`), NOT the display zone's calendar day: a deploy 2 h ago is "landed today" at 01:00
 * as well as at 15:00, and the count never changes at midnight. (Home used to compare UTC calendar days and read 2 where /changes read 4.)
 */
import { NOW } from './data';

export const LANDED_WINDOW_MS = 24 * 3600000;
export const withinDay = (iso: string | null | undefined): boolean => { const t = Date.parse(iso ?? ''); return Number.isFinite(t) && NOW.getTime() - t < LANDED_WINDOW_MS; };
