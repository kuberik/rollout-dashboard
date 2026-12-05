/** Pure view-model of the Delivery pulse and Env pulse: series for the 14 mini bars and the compact neutral value words. */
import type { DeliveryStats } from '$lib/api/delivery-stats';
import type { ActivityBucket } from '$lib/components/charts/ActivityChart.svelte';

/** A day with no figure is `null` (no stub, no sliver); a 0 draws nothing either. */
export type Series = { values: Array<number | null>; failed?: number[] };

/** Bar heights for MiniBars: null for a day that draws nothing (null, 0, non-finite), else 2..height px scaled to the tallest day. */
export function barHeights(values: Array<number | null | undefined>, height: number): Array<number | null> {
	const top = Math.max(Number.EPSILON, ...values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)));
	return values.map((v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.max(2, (v / top) * height) : null));
}

/** The 14 daily buckets ActivityChart draws (today last): count, failed, rolledBack; day = the local day of `date`. */
export function dayBuckets(s: DeliveryStats): ActivityBucket[] {
	return s.days.map((d) => {
		const [y, m, dd] = d.date.split('-').map(Number);
		return { startMs: new Date(y, m - 1, dd).getTime(), endMs: new Date(y, m - 1, dd + 1).getTime(), count: d.deploys, failed: Math.min(d.failed, d.deploys), rolledBack: Math.min(d.rolledBack, Math.max(0, d.deploys - d.failed)) };
	});
}

export const deploysSeries = (s: DeliveryStats): Series => ({ values: s.days.map((d) => d.deploys), failed: s.days.map((d) => Math.min(d.failed, d.deploys)) });
/** failed / deploys per day as a 0..1 fraction; a day with no deploys is null (draws nothing). */
export const failureRateSeries = (s: DeliveryStats): Series => ({ values: s.days.map((d) => (d.deploys > 0 ? d.failed / d.deploys : null)) });
/** merge-to-prod is served only when GitHub data is available for the caller: with no day carrying it, its figure is hidden, not shown as a dash */
export const hasLead = (s: DeliveryStats): boolean => s.days.some((d) => typeof d.leadMinutes === 'number');

/** "since 5 Dec" when the figures cover less than was asked (a rollout keeps only its newest history entries, so `from` is later than
 *  the first day) AND less than 7 days; else null. A full window starts on the first day, so `from` equals its start. `tz`: the display zone. */
export function sinceNote(s: DeliveryStats, tz?: string): string | null {
	if (!s.from || !s.to) return null;
	const from = Date.parse(s.from), to = Date.parse(s.to), first = s.days[0]?.startMs;
	if (!Number.isFinite(from) || !Number.isFinite(to) || to - from >= 7 * 86_400_000) return null;
	if (typeof first === 'number' && from <= first) return null;
	return `since ${new Date(from).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: tz })}`;
}

export const leadSeries = (s: DeliveryStats): Series => ({ values: s.days.map((d) => d.leadMinutes ?? null) });
export const recoverSeries = (s: DeliveryStats): Series => ({ values: s.days.map((d) => d.recoverMinutes) });

export function envSeries(s: DeliveryStats, env: string): Series {
	return { values: s.days.map((d) => d.byEnv[env]?.deploys ?? 0), failed: s.days.map((d) => Math.min(d.byEnv[env]?.failed ?? 0, d.byEnv[env]?.deploys ?? 0)) };
}
export type EnvToday = { env: string; deploys: number; failed: number; series: Series };
export function envToday(s: DeliveryStats): EnvToday[] {
	const t = s.days.at(-1);
	return s.envs.slice(0, 5).map((env) => ({ env, deploys: t?.byEnv[env]?.deploys ?? 0, failed: t?.byEnv[env]?.failed ?? 0, series: envSeries(s, env) }));
}
export const deploysToday = (s: DeliveryStats) => s.days.at(-1)?.deploys ?? 0;

export function median(xs: Array<number | null | undefined>): number | null {
	const v = xs.filter((x): x is number => typeof x === 'number').sort((a, b) => a - b);
	if (!v.length) return null;
	const m = v.length >> 1;
	return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

export const perDay = (s: DeliveryStats): number => (s.days.length ? Math.round(s.days.reduce((n, d) => n + d.deploys, 0) / s.days.length) : 0);
export function failureRate(s: DeliveryStats): number | null {
	const dep = s.days.reduce((n, d) => n + d.deploys, 0);
	return dep > 0 ? s.days.reduce((n, d) => n + d.failed, 0) / dep : null;
}

export const fmtPerDay = (n: number) => n.toLocaleString('en-US');
export const fmtPercent = (f: number | null) => (f == null ? '–' : `${(f * 100).toFixed(1)}%`);
/** 72 -> "1h 12m", 18 -> "18m", 120 -> "2h", 1500 -> "1d 1h" */
export function fmtMinutes(m: number | null): string {
	if (m == null) return '–';
	const t = Math.max(0, Math.round(m));
	if (t < 60) return `${t}m`;
	if (t < 1440) { const h = Math.floor(t / 60), r = t % 60; return r ? `${h}h ${r}m` : `${h}h`; }
	const d = Math.floor(t / 1440), h = Math.round((t % 1440) / 60);
	return h ? `${d}d ${h}h` : `${d}d`;
}

export type PulseCell = { key: 'failure' | 'lead' | 'recover'; label: string; value: string; /** the window the value covers, shown subtle beside it */ window: string; series: Series; aria: string };
export function pulseCells(s: DeliveryStats, tz?: string): PulseCell[] {
	const n = s.days.length;
	const since = sinceNote(s, tz);
	const cells: Omit<PulseCell, 'aria'>[] = [
		{ key: 'failure', label: 'Change failure rate', value: fmtPercent(failureRate(s)), window: since ?? `${n} days`, series: failureRateSeries(s) },
		{ key: 'lead', label: 'Median time to prod', value: fmtMinutes(median(s.days.map((d) => d.leadMinutes))), window: since ?? `${n}-day median`, series: leadSeries(s) },
		{ key: 'recover', label: 'Time to recover', value: fmtMinutes(median(s.days.map((d) => d.recoverMinutes))), window: since ?? `${n}-day median`, series: recoverSeries(s) }
	];
	return cells.filter((c) => c.key !== 'lead' || hasLead(s)).map((c) => ({ ...c, aria: `${c.label}, ${c.window}: ${c.value}` }));
}

/** ?next=pulse (h3c's side slot): three FACTS, each a figure then its words ("204 deploys a day"), never a label:value table (Luka: no tables).
 *  The window ("last N days") is the card's rollup, said once. */
export type PulseFact = { key: 'deploys' | 'failure' | 'lead'; value: string; word: string; series: Series; aria: string };
export function pulseFacts(s: DeliveryStats): PulseFact[] {
	const n = s.days.length;
	const facts: Omit<PulseFact, 'aria'>[] = [
		{ key: 'deploys', value: fmtPerDay(perDay(s)), word: 'deploys a day', series: deploysSeries(s) },
		{ key: 'failure', value: fmtPercent(failureRate(s)), word: 'of deploys failed', series: failureRateSeries(s) },
		{ key: 'lead', value: fmtMinutes(median(s.days.map((d) => d.leadMinutes))), word: 'from merge to prod', series: leadSeries(s) }
	];
	return facts.filter((f) => f.key !== 'lead' || hasLead(s)).map((f) => ({ ...f, aria: `${f.value} ${f.word}, last ${n} days` }));
}
