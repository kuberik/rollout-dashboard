/** Pure view-model of the Delivery pulse and Env pulse: series for the 14 mini bars and the compact neutral value words. */
import type { DeliveryStats } from '$lib/api/delivery-stats';

export type Series = { values: number[]; failed?: number[] };

const nz = (n: number | null | undefined) => (n == null ? 0 : n);

export const deploysSeries = (s: DeliveryStats): Series => ({ values: s.days.map((d) => d.deploys), failed: s.days.map((d) => Math.min(d.failed, d.deploys)) });
/** failed / deploys per day as a 0..1 fraction; a day with no deploys is 0 (null-safe). */
export const failureRateSeries = (s: DeliveryStats): Series => ({ values: s.days.map((d) => (d.deploys > 0 ? d.failed / d.deploys : 0)) });
export const leadSeries = (s: DeliveryStats): Series => ({ values: s.days.map((d) => nz(d.leadMinutes)) });
export const recoverSeries = (s: DeliveryStats): Series => ({ values: s.days.map((d) => nz(d.recoverMinutes)) });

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

export type PulseCell = { key: 'deploys' | 'failure' | 'lead' | 'recover'; label: string; value: string; series: Series; aria: string };
export function pulseCells(s: DeliveryStats): PulseCell[] {
	const cells: Omit<PulseCell, 'aria'>[] = [
		{ key: 'deploys', label: 'Deploys / day', value: fmtPerDay(perDay(s)), series: deploysSeries(s) },
		{ key: 'failure', label: 'Change failure rate', value: fmtPercent(failureRate(s)), series: failureRateSeries(s) },
		{ key: 'lead', label: 'Median time to prod', value: fmtMinutes(median(s.days.map((d) => d.leadMinutes))), series: leadSeries(s) },
		{ key: 'recover', label: 'Time to recover', value: fmtMinutes(median(s.days.map((d) => d.recoverMinutes))), series: recoverSeries(s) }
	];
	return cells.map((c) => ({ ...c, aria: `${c.label}, last ${s.days.length} days: ${c.value}` }));
}
