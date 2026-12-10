/**
 * SHIPPED: the change ledger's view-model (deploy-history, c-redesign r1). ROLE: one row per change (PR) with how far it got, over a RECORDED
 * deploy store, for three pages that draw the same row: /changes/shipped (everyone), the incident cut (prod, before a time) and the app
 * page's History tab. Everything below is pure (no clock, no fetch): the page passes `now`; the store is an argument.
 *
 * THE STORE. There is none: shipped-fleet.ts derives one `ShipRow` per change (the furthest env it reached and when) from the GitHub change
 * records and each rollout's own kept deploy history. `Recorded.since` is where that history starts (the latest of the places' oldest kept
 * deploys); a range that starts before it draws "History starts" and a thin mark, never zeros.
 *
 * Paging is by time cursor: day groups newest first, a page is `PAGE_DAYS` calendar days, a group shows `DAY_CAP` rows then folds. The
 * chart always draws 24 to 90 buckets whatever the volume, so no component grows with the fleet.
 */
export type ShipEnv = 'dev' | 'test' | 'staging' | 'prod';
/** the one word of the furthest env: prod all regions, a part of the prod regions, rolled back at prod, still deploying there, waiting to go on */
export type ShipState = 'prod' | 'partial' | 'rolledback' | 'deploying' | 'waiting';
/** a CHANGE (a merged PR, one row however many envs it reached) or a prod deploy event with no PR of its own: a ROLLBACK, or a MANUAL deploy
 *  (a direct commit, a pin, an image bump). Events are rows only where the question is "what changed in prod" (the incident cut, an app's History);
 *  /changes/shipped is a list of changes and leaves them out. */
export type ShipKind = 'change' | 'rollback' | 'manual';
export type ShipRow = {
	id: string; kind: ShipKind; pr: number | null; /** the commit of a deploy with no PR */ sha: string | null; title: string; repo: string;
	/** GitHub login; null for an automatic rollback */ author: string | null; you: boolean;
	/** the apps the change touches; the first is the one the row names */
	apps: string[]; far: ShipEnv; state: ShipState;
	/** a change part-way through its prod regions: the regions it reached, the ones it has not, of how many */
	regions: { names: string[]; missing: string[]; of: number } | null;
	/** the env chain of the app (its own: dev, test, staging, prod, whichever it has), in order; absent = dev, staging, prod. The LAST env is where a
	 *  change has landed (R6-UX-1): an app without prod is landed at staging, never "reached prod" */
	chain?: ShipEnv[];
	/** the change runs at `far` (false: it is held or waiting for approval at the env, nothing has deployed yet); absent = true */
	runs?: boolean;
	/** the state word the CHANGE PAGE prints for this change (shipped-fleet.ts reads it from the page's own model, R6-UX-3); null = none (landed is not a state);
	 *  absent = the ledger's own word for `state` */
	word?: string | null; wordTitle?: string | null;
	/** a change that ships as several apps: how many of them have it at the end of their chain ("2 of 4 apps") */
	appsOf?: { n: number; of: number } | null;
	/** when it reached `far` (ms) and when it was merged */
	at: number; mergedAt: number; href: string;
	/** rolled back at this time (ms), else null */ rolledBackAt?: number | null;
};
export type Recorded = { rows: ShipRow[]; /** where the kept history starts (ms): the earliest of the apps' starts (an app's own start is the latest of its places' oldest kept deploys) */ since: number; /** each app's own start (ms), when apps keep different depths */ appSince?: Record<string, number>; /** apps keep different depths: `since` is the earliest */ partial?: boolean; now: number; /** each app's own env chain */ chains?: Record<string, ShipEnv[]> };
export type Range = '24h' | '7d' | '30d' | '90d' | 'all';
export const RANGES: readonly Range[] = ['24h', '7d', '30d', '90d', 'all'];
export const RANGE_LABEL: Record<Range, string> = { '24h': '24h', '7d': '7d', '30d': '30d', '90d': '90d', all: 'All' };
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export const PAGE_DAYS = 7;
export const DAY_CAP = 6;
/** a day folds only when the fold would hide at least this many rows (R4-DES-15) */
export const FOLD_MIN = 3;
export const INCIDENT_HOURS = 6;

/** an app with no chain of its own (the fake store) draws dev, staging, prod */
export const DEFAULT_CHAIN: readonly ShipEnv[] = ['dev', 'staging', 'prod'];
export const TRACK_ENVS = DEFAULT_CHAIN;

/* ------------------------------------------------------------------ selecting */
export type Query = {
	range: Range;
	/** only changes that touch this app (the app page's History tab) */
	app?: string | null;
	/** include prod deploys with no PR (rollbacks, manual deploys): the incident cut and an app's History */
	events?: boolean;
	repo?: string[]; author?: string[]; apps?: string[]; /** furthest env filter */ reached?: ShipEnv[];
	/** the env a change must reach to count (prod; the last env of an app that has no prod) */ end?: ShipEnv;
	mine?: boolean; quick?: 'prod' | 'notprod' | 'rolledback' | null; text?: string;
	/** incident cut: only changes that reached prod at or before this time (ms) */
	before?: number | null;
};
export const chainOf = (r: Pick<ShipRow, 'chain'>): readonly ShipEnv[] => r.chain ?? DEFAULT_CHAIN;
export const runsAt = (r: Pick<ShipRow, 'runs'>) => r.runs !== false;
/** REACHED the end env (prod, or the last env of an app that has no prod): it ran there, even if it was rolled back since. A change held at a gate has not. */
export const reached = (r: ShipRow, end: ShipEnv = 'prod') => r.far === end && (r.state === 'rolledback' || runsAt(r));
export const reachedProd = (r: ShipRow) => reached(r, 'prod');
/** ROLLED BACK from prod, ever: no prod place runs the change now (state), or the change page's own history holds a prod rollback of it (`rolledBackAt`, R7-UX-1).
 *  One test for the chip, the stats and the chart's cap, so the ledger and the change page cannot count two different rollbacks. */
export const rolledBackOf = (r: Pick<ShipRow, 'state' | 'rolledBackAt'>) => r.state === 'rolledback' || r.rolledBackAt != null;
/** a rollback event is the same change as its rolled-back row; counts never take it twice */
const counted = (r: ShipRow) => r.kind !== 'rollback';
/** IN PROD means ANY prod region runs it now (R6-UX-2): chips, day headers, stats and the chart all say it. A part of the regions is still marked "N of M regions"
 *  on its row; only rolled back, or held before prod, is not in prod. */
export const inProd = (r: ShipRow, end: ShipEnv = 'prod') => r.kind !== 'rollback' && r.far === end && runsAt(r) && r.state !== 'rolledback';

/** the window starts on a calendar boundary of the viewer's own clock (R6-UX-4): the last 7, 30 or 90 calendar days (today included), or the last 24 clock hours;
 *  the chart's bars and the list's day groups are the same days, so a bar and its group never disagree */
export function windowStart(range: Range, now: number, since: number): number {
	if (range === '24h') return startOfHour(now) - 23 * HOUR;
	if (range === '7d') return addDays(startOfDay(now), -6);
	if (range === '30d') return addDays(startOfDay(now), -29);
	if (range === '90d') return addDays(startOfDay(now), -89);
	return Math.min(since, addDays(startOfDay(now), -29));
}
const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const startOfHour = (t: number) => { const d = new Date(t); d.setMinutes(0, 0, 0); return d.getTime(); };
const addDays = (t: number, n: number) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };

/** a range is OFF when the range before it already reaches back to the recording's start: it would draw the same days again */
export function rangeOff(range: Range, rec: { now: number; since: number }): boolean {
	const i = RANGES.indexOf(range);
	return i > 0 && windowStart(RANGES[i - 1], rec.now, rec.since) <= rec.since;
}

export function select(rec: Recorded, q: Query): ShipRow[] {
	const from = windowStart(q.range, rec.now, rec.since);
	const words = (q.text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
	const cut = q.before ?? null;
	const out = rec.rows.filter((r) => {
		/* a rollback event is a row only where the question is "what changed in prod"; a direct commit is a change like any other (R5-UX-1) */
if (r.kind === 'rollback' && !(q.events || cut !== null)) return false;
if (cut === null ? r.at < from : false) return false;
/* the cut lists every prod deploy up to it, whatever the chart's range: the page lists the hours it names and folds the rest (R5-DES-1) */
if (cut !== null && (!reached(r, q.end ?? 'prod') || r.at > cut || r.at < rec.since)) return false;
		if (q.app && !r.apps.includes(q.app)) return false;
		if (q.repo?.length && !q.repo.includes(r.repo)) return false;
		if (q.author?.length && !q.author.includes(r.you ? 'me' : (r.author ?? 'automatic')) && !q.author.includes(r.author ?? 'automatic')) return false;
		if (q.apps?.length && !r.apps.some((a) => q.apps!.includes(a))) return false;
		if (q.reached?.length && !q.reached.includes(r.far)) return false;
		if (q.mine && !r.you) return false;
		if (q.quick === 'prod' && !inProd(r, q.end)) return false;
		if (q.quick === 'notprod' && inProd(r, q.end)) return false;
		if (q.quick === 'rolledback' && !rolledBackOf(r)) return false;
		if (words.length) { const hay = `${r.title} ${r.repo} ${r.pr ? `#${r.pr}` : r.sha ?? ''} ${r.apps.join(' ')} ${r.author ?? ''}`.toLowerCase(); if (!words.every((w) => hay.includes(w))) return false; }
		return true;
	});
	/* ONE ROW PER CHANGE (R2-UX-16): a rollback whose change is listed folds into that row ("Rolled back"); listed alone (its change
	   reached prod before the window), it stands as that change's row, its #PR in the meta line */
	const ids = new Set(out.map((r) => r.id));
	return out.filter((r) => !(r.kind === 'rollback' && ids.has(r.id.slice(3)))).sort((a, b) => b.at - a.at);
}

export type Summary = { reachedProd: number; rolledBack: number; medianMs: number | null };
export function summary(rows: ShipRow[], end: ShipEnv = 'prod'): Summary {
	/* rows come from `select`, one per change (a rollback whose change is listed is already folded), so every row counts: a deploy with no PR is a change too */
	const prod = rows.filter((r) => reached(r, end));
	const d = prod.map((r) => r.at - r.mergedAt).sort((a, b) => a - b);
	return { reachedProd: prod.length, rolledBack: prod.filter(rolledBackOf).length, medianMs: d.length ? d[Math.floor(d.length / 2)] : null };
}
export function span(ms: number): string {
	const m = Math.round(ms / 60_000);
	if (m < 60) return `${m}m`;
	const h = Math.floor(m / 60), r = m % 60;
	if (h < 24) return r ? `${h}h ${String(r).padStart(2, '0')}m` : `${h}h`;
	const d = Math.floor(h / 24); return `${d}d ${h % 24}h`;
}

/** the busiest repos of the selection (changes that reached prod), capped: the chart card's foot */
export function busiest(rows: ShipRow[], cap = 4, end: ShipEnv = 'prod'): { repo: string; n: number }[] {
	const m = new Map<string, number>();
	for (const r of rows.filter((x) => reached(x, end))) m.set(r.repo, (m.get(r.repo) ?? 0) + 1);
	return [...m].map(([repo, n]) => ({ repo, n })).sort((a, b) => b.n - a.n || a.repo.localeCompare(b.repo)).slice(0, cap);
}

/* ------------------------------------------------------------------ the chart */
export type Bar = { n: number; rb: number; start: number; end: number };
export type Buckets = { bars: Bar[]; unit: 'hour' | 'day' | 'week'; from: number; /** the end of the last bar (the end of today, or of this hour) */ end: number; /** the axis starts where recording began (the window reaches before it): a thin mark and a caption, never a painted gap (R2-DES-11) */ startsAtRecording: boolean; max: number };
/** bars are LOCAL calendar days (clock hours for 24h, weeks for a very long "All"): the same days the list groups by (R6-UX-4) */
export function buckets(rows: ShipRow[], range: Range, rec: { now: number; since: number }, to = rec.now, end: ShipEnv = 'prod'): Buckets {
	const asked = windowStart(range, to, rec.since);
	const startsAtRecording = asked < rec.since;
	const from0 = Math.max(asked, rec.since);
	const unit: Buckets['unit'] = range === '24h' ? 'hour' : range === 'all' && to - from0 > 120 * DAY ? 'week' : 'day';
	const starts: number[] = [];
	if (unit === 'hour') { const h = startOfHour(to); for (let i = 23; i >= 0; i--) starts.push(h - i * HOUR); }
	else if (unit === 'day') { for (let t = startOfDay(from0); t <= to; t = addDays(t, 1)) starts.push(t); }
	else { const d = new Date(startOfDay(from0)); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); for (let t = d.getTime(); t <= to; t = addDays(t, 7)) starts.push(t); }
	const stepEnd = (t: number) => (unit === 'hour' ? t + HOUR : addDays(t, unit === 'week' ? 7 : 1));
	const bars: Bar[] = starts.map((t) => ({ n: 0, rb: 0, start: t, end: stepEnd(t) }));
	for (const r of rows) {
		if (!reached(r, end)) continue;
		let i = bars.length - 1;
		while (i >= 0 && bars[i].start > r.at) i--;
		if (i < 0 || r.at >= bars[i].end) continue;
		bars[i].n++; if (rolledBackOf(r)) bars[i].rb++;
	}
	/* a floor of 3: a quiet app's one change is a short bar, not a wall */
	return { bars, unit, from: bars[0].start, end: bars[bars.length - 1].end, startsAtRecording, max: Math.max(3, ...bars.map((b) => b.n)) };
}
/** where a time sits on the plot (0 to 1): by bar, so a bar's own hours map to its own column */
export function plotFrac(B: Pick<Buckets, 'bars'>, t: number): number {
	const n = B.bars.length;
	if (t <= B.bars[0].start) return 0;
	if (t >= B.bars[n - 1].end) return 1;
	let i = n - 1;
	while (i > 0 && B.bars[i].start > t) i--;
	return (i + (t - B.bars[i].start) / (B.bars[i].end - B.bars[i].start)) / n;
}
/** a click at x (0 to 1) on the plot cuts at the END of the bar under it, never past now: "Dec 5" cuts at Dec 5 23:59 (R6-UX-4) */
export function cutOfBar(B: Pick<Buckets, 'bars'>, f: number, now: number): number {
	const bar = B.bars[Math.min(B.bars.length - 1, Math.max(0, Math.floor(f * B.bars.length)))];
	return Math.min(now, bar.end - 60_000);
}

/** a click on a bar shows THAT bar: the cut is its end and the window its whole span, so the list holds what the bar drew (R7-DES-2). A bar that reaches
 *  past now is cut at now, its window running from its own start. */
export function barCut(B: Pick<Buckets, 'bars'>, f: number, now: number): { cut: number; hours: number } {
	const bar = B.bars[Math.min(B.bars.length - 1, Math.max(0, Math.floor(f * B.bars.length)))];
	const cut = Math.min(now, bar.end - 60_000);
	return { cut, hours: Math.max(1, Math.ceil((cut - bar.start) / HOUR)) };
}

/* ------------------------------------------------------------------ day groups and paging */
export type DayGroup = { key: number; label: string; date: string; rows: ShipRow[]; /** changes (PRs) that day, and of those the ones in prod now */ changes: number; inProd: number; /** prod deploys with no PR */ events: number };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dateWord = (t: number) => { const d = new Date(t); return `${MON[d.getMonth()]} ${d.getDate()}`; };
export function dayGroups(rows: ShipRow[], now: number, end: ShipEnv = 'prod'): DayGroup[] {
	const out = new Map<number, DayGroup>();
	const today = startOfDay(now);
	for (const r of rows) {
		const k = startOfDay(r.at);
		let g = out.get(k);
		if (!g) { const diff = Math.round((today - k) / DAY); g = { key: k, label: diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(k).getDay()], date: dateWord(k), rows: [], changes: 0, inProd: 0, events: 0 }; out.set(k, g); }
		g.rows.push(r);
		g.changes++; if (inProd(r, end)) g.inProd++;
	}
	return [...out.values()].sort((a, b) => b.key - a.key);
}
/** a quiet list (fewer than 2 rows a day) groups by WEEK, so one change is not one strip; the row's time then carries its weekday */
export function weekGroups(rows: ShipRow[], now: number, end: ShipEnv = 'prod'): DayGroup[] {
	const monday = (t: number) => { const d = new Date(startOfDay(t)); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
	const out = new Map<number, DayGroup>();
	const thisWeek = monday(now);
	for (const r of rows) {
		const k = monday(r.at);
		let g = out.get(k);
		if (!g) { const w = Math.round((thisWeek - k) / (7 * DAY)); g = { key: k, label: w === 0 ? 'This week' : w === 1 ? 'Last week' : `Week of ${dateWord(k)}`, date: w === 0 ? `${dateWord(k)} \u2013 today` : w === 1 ? `${dateWord(k)} \u2013 ${dateWord(k + 6 * DAY)}` : '', rows: [], changes: 0, inProd: 0, events: 0 }; out.set(k, g); }
		g.rows.push(r);
		g.changes++; if (inProd(r, end)) g.inProd++;
	}
	return [...out.values()].sort((a, b) => b.key - a.key);
}
export const quiet = (days: DayGroup[]) => days.length > 2 && days.reduce((n, g) => n + g.rows.length, 0) / days.length < 2;
export const weekday = (t: number) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(t).getDay()];

/** the groups inside the first `pages` pages of PAGE_DAYS calendar days (the first page is two days: the answer to "what shipped lately") and the cursor label of the next page */
export function pageOf(groups: DayGroup[], now: number, pages: number): { shown: DayGroup[]; olderLabel: string | null } {
	if (!groups.length) return { shown: [], olderLabel: null };
	/* page 0: the newest two days with changes, then on until ~8 rows are on screen (a quiet app opens on its last changes, not on an empty Today);
	   every next page is PAGE_DAYS more calendar days, by time cursor */
	let n = 0, rows = 0;
	while (n < groups.length && (n < 2 || rows < 8)) rows += groups[n++].rows.length;
	const edge = groups[n - 1].key - pages * PAGE_DAYS * DAY;
	const shown = groups.filter((g, i) => i < n || g.key >= edge);
	const rest = groups.filter((g, i) => i >= n && g.key < edge);
	if (!rest.length) return { shown, olderLabel: null };
	const hi = rest[0].key, lo = Math.max(rest[rest.length - 1].key, edge - PAGE_DAYS * DAY);
	return { shown, olderLabel: dateWord(lo) === dateWord(hi) ? dateWord(hi) : `${dateWord(lo)} \u2013 ${dateWord(hi)}` };
}

/* ------------------------------------------------------------------ the incident cut */
export const clock = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export const beforeWord = (at: number, cut: number) => `${span(cut - at)} before`;
export function parseCut(v: string | null): number | null { if (!v) return null; const t = Date.parse(v); return Number.isFinite(t) ? t : null; }
export const cutValue = (t: number) => { const d = new Date(t); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
/** what an operator types for the cut (R3-UX-08), read on the page's own 24-hour clock in the display zone:
 *  "03:15" / "3:15" / "0315" (today, or yesterday when that is still ahead), "3pm" / "3:15 am", "today 03:15", "yesterday 22:00",
 *  "Dec 9 03:15" / "Dec 9, 03:15" (the chip's own spelling), "2026-12-09 03:15" / "2026-12-09T03:15". null when it cannot be read. */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function bareDay(s: string, now: number): number | null {
	const end = (y: number, mo: number, d: number) => { const t = new Date(y, mo, d, 23, 59, 0, 0); return t.getMonth() === mo && t.getDate() === d ? t.getTime() : null; };
	const cap = (t: number | null) => (t === null ? null : Math.min(t, now));
	const n = new Date(now);
	if (s === 'today') return cap(end(n.getFullYear(), n.getMonth(), n.getDate()));
	if (s === 'yesterday') { const y = new Date(now - 24 * 3600_000); return cap(end(y.getFullYear(), y.getMonth(), y.getDate())); }
	const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
	if (iso) return cap(end(+iso[1], +iso[2] - 1, +iso[3]));
	const word = s.match(/^([a-z]{3})[a-z]*\.? (\d{1,2})$/);
	const num = s.match(/^(\d{1,2}) ([a-z]{3})[a-z]*\.?$/);
	const m2 = word ? [word[1], word[2]] : num ? [num[2], num[1]] : null;
	if (!m2) return null;
	const mo = MONTHS.indexOf(m2[0]);
	if (mo < 0) return null;
	const t = end(n.getFullYear(), mo, +m2[1]);
	return t !== null && t > now + 24 * 3600_000 ? cap(end(n.getFullYear() - 1, mo, +m2[1])) : cap(t);
}
/** a typed bare day is the WHOLE day, exactly like a click on its bar (R8-DES-1): the cut and the hours the bar would give. null when the text is a time */
export function readDayCut(text: string, now: number): { cut: number; hours: number } | null {
	const s = text.trim().toLowerCase().replace(/,/g, ' ').replace(/\s+/g, ' ');
	const cut = s ? bareDay(s, now) : null;
	return cut === null ? null : { cut, hours: Math.max(1, Math.ceil((cut - startOfDay(cut)) / HOUR)) };
}
export function readCut(text: string, now: number): number | null {
	const s = text.trim().toLowerCase().replace(/,/g, ' ').replace(/\s+/g, ' ');
	if (!s) return null;
	/* a bare day ("Dec 5", "yesterday", "2026-11-19") is the whole day: the cut is its last minute, the same as a click on its bar (R7-UX-5) */
	const bare = bareDay(s, now);
	if (bare !== null) return bare;
	const tm = s.match(/(?:^|[ t])(\d{1,2})(?::?(\d{2}))?\s*(am|pm)?$/);
	if (!tm) return null;
	let h = +tm[1];
	const mi = tm[2] ? +tm[2] : 0;
	if (!tm[2] && !tm[3]) return null;
	if (tm[3]) { if (h < 1 || h > 12) return null; h = (h % 12) + (tm[3] === 'pm' ? 12 : 0); }
	if (h > 23 || mi > 59) return null;
	const day = s.slice(0, tm.index!).trim();
	const at = (y: number, mo: number, d: number) => { const t = new Date(y, mo, d, h, mi, 0, 0); return t.getMonth() === mo && t.getDate() === d ? t.getTime() : null; };
	const n = new Date(now);
	if (!day || day === 'today') {
		const t = at(n.getFullYear(), n.getMonth(), n.getDate());
		/* a bare time still ahead of now means the last one: an incident is in the past */
		return t !== null && !day && t > now ? t - 24 * 3600_000 : t;
	}
	if (day === 'yesterday') { const y = new Date(now - 24 * 3600_000); return at(y.getFullYear(), y.getMonth(), y.getDate()); }
	const iso = day.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
	if (iso) return at(+iso[1], +iso[2] - 1, +iso[3]);
	const word = day.match(/^([a-z]{3})[a-z]*\.? (\d{1,2})$/);
	const num = day.match(/^(\d{1,2}) ([a-z]{3})[a-z]*\.?$/);
	const m2 = word ? [word[1], word[2]] : num ? [num[2], num[1]] : null;
	if (m2) {
		const mo = MONTHS.indexOf(m2[0]);
		if (mo < 0) return null;
		/* no year: the latest such date not after today */
		const t = at(n.getFullYear(), mo, +m2[1]);
		return t !== null && t > now + 24 * 3600_000 ? at(n.getFullYear() - 1, mo, +m2[1]) : t;
	}
	return null;
}
/** the cut's own line: how many prod deploys came after the cut until now (they are not on this list; the line says so once) */
export const afterCut = (rec: Recorded, cut: number, scope: (r: ShipRow) => boolean, end: ShipEnv = 'prod') => rec.rows.filter((r) => counted(r) && reached(r, end) && r.at > cut && scope(r)).length;
/** the state word: ONE word per row (R2-DES-12). The no-PR fact is the meta line's sha. A partial reach spells its count (R4-UX-10: "Partial"
 *  said neither how much nor what is missing): "2 of 3 regions", and `missingWord` names the prod regions it has not reached */
export function stateWord(r: ShipRow): string {
	if (r.kind === 'rollback') return 'Rolled back';
	if (r.word !== undefined) return r.word ?? '';
	if (r.state === 'partial' && r.regions) return `${r.regions.names.length} of ${r.regions.of} regions`;
	return STATE_WORD[r.state] ?? '';
}
/** the prod places a partial change has not reached yet, for the word's hover and the track's label */
export const missingWord = (r: ShipRow) => (r.state === 'partial' && r.regions?.missing.length ? `Not yet in ${r.regions.missing.join(', ')}` : null);
/** the env tag is HOLLOW for one meaning only: rolled back out of it (R2-UX-15). A partial reach runs in prod, so its tag stays solid and
 *  its half dot + "2 of 3 regions" say how much */
export const tagReached = (r: ShipRow) => !(r.state === 'rolledback' || r.kind === 'rollback');

/** the reach track: one dot per env of the app's OWN chain up to the furthest, the rest still to go. A change held at a gate has not reached `far`: its dot is still to go. */
export type Dot = 'done' | 'active' | 'todo' | 'part' | 'rolled';
export function reachTrack(r: Pick<ShipRow, 'far' | 'state'> & { chain?: ShipEnv[]; runs?: boolean; kind?: ShipKind }): Dot[] {
	const chain = chainOf(r);
	const i = chain.indexOf(r.far);
	return chain.map((_, k) => {
		if (k < i) return 'done';
		if (k > i) return 'todo';
		if (r.kind === 'rollback' || r.state === 'rolledback') return 'rolled';
		if (r.runs === false) return 'todo';
		return r.state === 'deploying' ? 'active' : r.state === 'waiting' ? 'done' : r.state === 'partial' ? 'part' : 'done';
	}).map((d, k) => (r.state === 'waiting' && r.runs !== false && k === i + 1 ? 'todo' : d)) as Dot[];
}
export const STATE_WORD: Partial<Record<ShipState, string>> = { deploying: 'Deploying', waiting: 'Waiting', rolledback: 'Rolled back', partial: 'Partial' };

/* ------------------------------------------------------------------ the cut and its chart (R5) */
/** the smallest enabled range that holds the cut AND the hours before it that the list names (R5-DES-1): never a 24h chart of today for a cut on Dec 5 */
export function rangeForCut(cut: number, hours: number, rec: { now: number; since: number }): Range {
	const need = cut - hours * HOUR;
	for (const r of RANGES) if (!rangeOff(r, rec) && windowStart(r, rec.now, rec.since) <= need) return r;
	const on = RANGES.filter((r) => !rangeOff(r, rec));
	return on[on.length - 1];
}
export const rangeRank = (r: Range) => RANGES.indexOf(r);
/** the cut lies before the first recorded deploy, or its window starts there and holds nothing: "Not recorded", never a zero (R5-UX-3) */
export const unrecordedCut = (cut: number, hours: number, rec: { since: number }, listed: number) => cut <= rec.since || (listed === 0 && cut - hours * HOUR < rec.since);
/** the cut's window starts before the first recorded deploy but the cut itself is inside the recording: an empty list says "None since recording began" (R7-UX-6) */
export const straddlesStart = (cut: number, hours: number, rec: { since: number }) => cut > rec.since && cut - hours * HOUR < rec.since;
/** a rolled-back row in the cut list says where the rollback falls against the cut: the operator needs to know whether it was live then (R5-UX-7) */
export function rollbackWord(r: Pick<ShipRow, 'rolledBackAt'>, cut: number): string | null {
	if (r.rolledBackAt == null) return null;
	return r.rolledBackAt > cut ? 'Rolled back after the cut' : `Rolled back ${span(cut - r.rolledBackAt)} before`;
}
/** the hover of a rolled-back row under a cut: whether it was live at the cut (R5-UX-7); the row's word stays one word (R6-DES-1) */
export function rollbackTitle(r: Pick<ShipRow, 'rolledBackAt'>, cut: number): string | null {
	if (r.rolledBackAt == null) return null;
	return r.rolledBackAt > cut ? `Rolled back at ${clock(r.rolledBackAt)}, after the cut: live at the cut` : `Rolled back at ${clock(r.rolledBackAt)}, ${span(cut - r.rolledBackAt)} before the cut`;
}
/** a bar's own span, in the words of the list's day groups: "Saturday · Dec 5", "Today 14:00", "Nov 30 \u2013 Dec 6" (R6-UX-4) */
export function binWord(start: number, unit: 'hour' | 'day' | 'week', now: number): string {
	if (unit === 'week') return `${dateWord(start)} \u2013 ${dateWord(addDays(start, 6))}`;
	const diff = Math.round((startOfDay(now) - startOfDay(start)) / DAY);
	const day = diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : `${WEEKDAYS[new Date(start).getDay()]} \u00b7 ${dateWord(start)}`;
	return unit === 'hour' ? `${diff <= 1 ? day : dateWord(start)} ${clock(start)}` : day;
}
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** the row's time under a cut (R6-DES-1): a clock time, with the date when it is not the cut's own day; "before" is the header's word */
export const cutClock = (at: number, cut: number) => (startOfDay(at) === startOfDay(cut) ? clock(at) : `${dateWord(at)} ${clock(at)}`);
