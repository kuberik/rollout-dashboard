/**
 * Formatting helpers for the reader's display timezone. The preference itself
 * (Local / UTC, the navbar toggle) lives in `./timezone.svelte`; these are pure
 * functions over it, kept out of the `.svelte.ts` module so they can build
 * plain `Date`s without tripping `svelte/prefer-svelte-reactivity`.
 */
import { displayTimeZone, timeZonePreference } from './timezone.svelte';
import { formatTimeAgoCompact } from './utils';

/**
 * ⭐ THE ONE CLOCK-TIME FORMATTER. (2026-10-08, D-10/D-17 — "system" lane of
 * the polish pass.) `CLAUDE.md`'s existing "24-hour, no AM/PM" ruling
 * (`schedules.ts`, `ScheduleStatus.svelte`, `DeploymentTimeline.svelte`,
 * `LogsViewer.svelte`, the History tab) was never centralised, so it had
 * to be re-typed at every call site — correctly, four times, and WITHOUT
 * `hour12: false` at three more (`ActivityRail.svelte`'s `hourLabel`,
 * `/activity`'s `clockOf`, `/changes/[...slug]`'s "updated" timestamp),
 * which is why Home/App/Environment activity rows print `07:12 AM` next
 * to History's `Oct 8, 06:49` for the SAME underlying field. At 390 the
 * two-letter suffix is also what D-10 catches wrapping onto its own line
 * ("06:49" / "AM").
 *
 * `formatClockTime` is the one function every call site should hold
 * instead: always 24-hour, always the reader's display zone
 * (`displayTimeZone()`, the Local/UTC toggle), never a locale-dependent
 * AM/PM. Pass `seconds: true` for a log-line-precision reading; the
 * default (minute precision) is every list row and chart tick.
 */
/**
 * ONE FORMATTER PER (locale, options). `toLocaleString(locale, options)` and `new Intl.DateTimeFormat(...)` build a formatter on every
 * call, which costs tens of microseconds; a list page prints hundreds of instants per render and profiled with formatting as its single
 * hottest function. Formatters are immutable, so they are made once and reused. The options carry the zone, so the Local/UTC toggle
 * simply picks another cached formatter.
 */
const formatters = new Map<string, Intl.DateTimeFormat>();
export function dateFormat(locale: string | undefined, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
	const key = `${locale ?? ''}|${JSON.stringify(options)}`;
	let f = formatters.get(key);
	if (!f) {
		f = new Intl.DateTimeFormat(locale, options);
		formatters.set(key, f);
	}
	return f;
}

export function formatClockTime(value: string | number | Date, opts: { seconds?: boolean } = {}): string {
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return '';
	return dateFormat(undefined, {
		hour: '2-digit',
		minute: '2-digit',
		second: opts.seconds ? '2-digit' : undefined,
		hour12: false,
		timeZone: displayTimeZone()
	}).format(d);
}

/**
 * ⭐ RELATIVE TIME HAS TWO SPELLINGS, NOT A CHOICE BETWEEN THEM. `utils.ts`
 * already ships both — `formatTimeAgoCompact` ("1h", "3d", "40d") and
 * `formatTimeAgo` ("1 hour ago", "3 days ago") — sharing one set of unit
 * boundaries (`formatDurationMs`'s), so "1h" and "1 hour ago" can never
 * disagree about where an hour ends. D-17 names that pair as drift
 * ("the version card says '1h'" vs "Recent events says '1 hour ago'");
 * it is not — SHORT is the form for a badge/chip/dense row (`Newer
 * builds`, a rank chip, a card rollup), LONG is the form for a sentence
 * (an events feed, a dialog, a banner's prose). Re-exported here so a
 * call site reaching for "the display-time module" finds the relative
 * pair beside the clock-time and timestamp ones instead of hunting for
 * `utils.ts`, without duplicating the one set of boundaries into a
 * second implementation.
 *
 * ⛔ DO NOT ADD A THIRD SPELLING. If neither reads right, the fix is a
 * call site choosing the wrong one of these two, not a new format.
 */
export { formatTimeAgo as formatRelativeLong, formatTimeAgoCompact as formatRelativeShort } from './utils';

/**
 * Short name of the display zone at `at`: `UTC`, `CEST`, `EDT`, `BST`.
 * en-US only knows abbreviations for US zones (Zurich is `GMT+2` there) and
 * en-GB only for European ones (New York is `GMT-4`), so take whichever of
 * the two names the zone, and fall back to the `GMT±N` offset (`GMT+9` for
 * Tokyo) when neither does.
 */
export function displayTimeZoneName(at: Date = new Date()): string {
	const name = (locale: string) =>
		dateFormat(locale, { timeZone: displayTimeZone(), timeZoneName: 'short' })
			.formatToParts(at)
			.find((p) => p.type === 'timeZoneName')?.value ?? '';
	const us = name('en-US');
	if (us && !us.startsWith('GMT')) return us;
	const gb = name('en-GB');
	if (gb && !gb.startsWith('GMT')) return gb;
	return us || gb || (timeZonePreference.zone === 'utc' ? 'UTC' : '');
}

/** A full timestamp in the display zone, zone named: `10/7/2026, 14:03:12 CEST`. */
export function formatTimestamp(value: string | number | Date): string {
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return '';
	/* the options toLocaleString(undefined, { timeZone }) implies, spelled out so the formatter can be cached */
	const stamp = dateFormat(undefined, { timeZone: displayTimeZone(), year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(d);
	return `${stamp} ${displayTimeZoneName(d)}`;
}

/** Calendar fields of `d` in the display zone (`month` 0-based, like `Date`). */
export function zonedYMD(d: Date): { year: number; month: number; day: number } {
	return timeZonePreference.zone === 'utc'
		? { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate() }
		: { year: d.getFullYear(), month: d.getMonth(), day: d.getDate() };
}

/**
 * Epoch ms of the start of `d`'s calendar day in the display zone. Day buckets
 * (`Today`, `Yesterday`, per-day counts) use this, so a 23:30 UTC deploy is
 * filed under the day the printed clock says, not the browser's day.
 */
export function startOfDayMs(d: Date): number {
	const { year, month, day } = zonedYMD(d);
	return timeZonePreference.zone === 'utc'
		? Date.UTC(year, month, day)
		: new Date(year, month, day).getTime();
}

/**
 * ⭐ THE ONE "WHEN" FORMATTER. (2026-11-30, Luka: "formatting of date is here
 * extremely crude" — a pane said `Deployment initiated at 30/11/2026, 12:10:41
 * CET.`) A moment is read two ways: how long ago (`formatTimeAgoCompact`, the
 * product's relative helper, `44m ago`) and where it sits on the clock.
 *   - `clock`: `12:10` for today, `Nov 29, 12:10` for another day, the year
 *     added (`Nov 29, 2025, 12:10`) only when it is not the current year.
 *     24-hour, minute precision, the reader's display zone, never the
 *     locale's numeric date.
 *   - `relative`: `44m ago`.
 *   - `line`: `44m ago · 12:10`, the one muted line a pane prints.
 *   - `full`: the tooltip, date + time + zone: `Nov 30, 2026, 12:10 CET`.
 * All empty strings for an unparseable value. Not for log lines, which need
 * seconds (`formatTimestamp`), and not for future moments' `relative`.
 */
export function formatWhen(
	value: string | number | Date,
	now: Date = new Date()
): { relative: string; clock: string; line: string; full: string } {
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return { relative: '', clock: '', line: '', full: '' };
	const timeZone = displayTimeZone();
	const parts = (opts: Intl.DateTimeFormatOptions) =>
		dateFormat('en-US', { timeZone, hourCycle: 'h23', ...opts }).format(d);
	const time = parts({ hour: '2-digit', minute: '2-digit' });
	const a = zonedYMD(d);
	const b = zonedYMD(now);
	const sameDay = a.year === b.year && a.month === b.month && a.day === b.day;
	const day = parts({ month: 'short', day: 'numeric' });
	const year = parts({ year: 'numeric' });
	const clock = sameDay
		? time
		: a.year === b.year
			? `${day}, ${time}`
			: `${day}, ${year}, ${time}`;
	const relative = `${formatTimeAgoCompact(d.toISOString(), now)} ago`;
	return {
		relative,
		clock,
		line: `${relative} · ${clock}`,
		full: `${day}, ${year}, ${time} ${displayTimeZoneName(d)}`
	};
}

/**
 * When a window opens, for a chip: `09:00 CET` when that is today, `Mon 09:00 CET` for another day, in the reader's display zone
 * (24-hour, zone named like every printed instant: Luka 2026-12-06 read a New York window as local time). Empty for an unparseable value.
 */
export function formatOpensDay(value: string | number | Date, now: Date = new Date()): string {
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return '';
	const timeZone = displayTimeZone();
	const fmt = (o: Intl.DateTimeFormatOptions) => dateFormat('en-US', { timeZone, hourCycle: 'h23', ...o }).format(d);
	const time = fmt({ hour: '2-digit', minute: '2-digit' });
	const a = zonedYMD(d);
	const b = zonedYMD(now);
	/* the zone is named, as every printed instant is (a New York window read in Zurich must not look like local 14:00) */
	const zone = displayTimeZoneName(d);
	const at = zone ? `${time} ${zone}` : time;
	return a.year === b.year && a.month === b.month && a.day === b.day ? at : `${fmt({ weekday: 'short' })} ${at}`;
}
