/**
 * DELIVERY STATS, MOCK ONLY (Home h3, lane M). Serves `GET /api/stats/delivery?days=14` from the dev mock (dev-mock-api.ts); there is
 * no backend route yet, so the dashboard's client (`$lib/api/delivery-stats.ts`) reads null on any other server and shows "No history yet".
 *
 * WHERE EACH NUMBER COMES FROM
 *
 *  TODAY (the last entry of `days`) is COUNTED, not invented. It is computed from the very rollouts `GET /api/rollouts` serves (the same
 *  fixtures, stress included), the way /activity counts: every rollout's newest 30 `status.history` entries, an entry belonging to the
 *  day its `timestamp` falls on (the server's local day, which is the browser's on a dev host; /activity buckets by the display zone).
 *    deploys       entries with a timestamp today (every history entry is a deploy, as in /activity's feed)
 *    failed        those with bakeStatus 'Failed' (/activity's isFailed)
 *    rolledBack    those that are NOT failed and are an automatic rollback or carry `rollbackOf` (/activity's isRolledBack)
 *    leadMinutes   median, per release (app::version), of "first deploy anywhere today" -> "first prod deploy today" in minutes;
 *                  a release whose first deploy already is a prod deploy has no transit time and is left out, rollbacks are skipped
 *                  (view-models/activity-time-to-prod.ts, the "Median time to prod" tile); null when no release crossed today
 *    recoverMinutes median of: a Failed entry today -> the next NEWER Succeeded entry of the same rollout (a rollback counts); null if none
 *    byEnv         the same counts per tier of the rollout's `metadata.labels.environment` (prod-eu-west and prod-us-east both count as prod)
 *  Because it is a count of the served history, it cannot contradict /activity's "Deploys" for the same window.
 *
 *  EARLIER DAYS are SEEDED, deterministic (the date string is the seed), around the SAME pace as today's real count, so the bars
 *  and the "today" figure never contradict each other. pace = today's deploys / elapsed fraction of the day (clamped to 0.25..1, so
 *  a count taken at 01:00 is not multiplied by 24).
 *    deploys       pace * jitter 0.85..1.15 on a weekday, pace * 0.30..0.40 on a weekend day
 *    failed        2-6% of deploys; rolledBack 30% of failed; lead 35-85 min (null on weekends); recover 12-42 min (null with no failure)
 *    byEnv         deploys split by TODAY'S per-tier shares (the weights fall back to dev 45 / staging 30 / prod 25 when today has none), so the
 *                  per-env bars keep the same proportions as today; failed split likewise
 *  perPlace(N) below is only the fallback pace for an estate with no deploys today at all.
 *
 *  TIERS: only dev, test, staging and prod appear in `envs` and `byEnv`. A rollout whose environment label matches none of them
 *  ('other') is FOLDED INTO staging (the tier tierOf ranks just below it), never shown as a tier of its own; the doc and the counts agree.
 */

export type DeliveryEnvDay = { deploys: number; failed: number };
export type DeliveryDay = {
	date: string;
	deploys: number;
	failed: number;
	rolledBack: number;
	leadMinutes: number | null;
	recoverMinutes: number | null;
	byEnv: Record<string, DeliveryEnvDay>;
};
export type DeliveryStats = { now: string; envs: string[]; days: DeliveryDay[] };

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const TIER_ORDER = ['dev', 'test', 'staging', 'prod'];
const FOLD_INTO = 'staging';
const WEIGHT: Record<string, number> = { dev: 0.45, test: 0.3, staging: 0.3, prod: 0.25 };

const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function mulberry32(seed: number) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

/** split `total` over `weights` so the parts are integers that add up to `total` (largest remainder) */
export function apportion(total: number, weights: number[]): number[] {
	const sum = weights.reduce((a, b) => a + b, 0) || 1;
	const raw = weights.map((w) => (total * w) / sum);
	const out = raw.map(Math.floor);
	let left = total - out.reduce((a, b) => a + b, 0);
	const order = raw.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
	for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k][1]]++;
	return out;
}

/** deploys a seeded day holds per place served: 0.5 (demo fleet) rising to 1.3 for a stress estate */
export const perPlace = (places: number): number => 0.5 + 0.8 * Math.min(1, Math.max(0, (places - 150) / 620));

const median = (xs: number[]): number | null => {
	if (!xs.length) return null;
	const s = [...xs].sort((a, b) => a - b);
	const mid = Math.floor(s.length / 2);
	return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/** the tier of a rollout's environment label: `prod-eu-west` and `production` fold to `prod`, so `envs` stays the short tier list */
const envOf = (r: Obj): string => {
	const e = String(r.metadata?.labels?.environment ?? 'other').toLowerCase();
	return TIER_ORDER.find((t) => e === t || e.startsWith(t + '-') || (t === 'prod' && e.startsWith('prod'))) ?? FOLD_INTO;
};
const isRollback = (h: Obj): boolean => h.deployKind === 'AutoRollback' || h.deployKind === 'Rollback' || h.rollbackOf != null;

/** the envs present, in tier order (dev, test, staging, prod, then any other by name) */
export function envsOf(rollouts: Obj[]): string[] {
	const seen = new Set(rollouts.map(envOf));
	const rank = (e: string) => (TIER_ORDER.includes(e) ? TIER_ORDER.indexOf(e) : 99);
	return [...seen].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** TODAY, counted from the served history (see the doc comment above) */
function countToday(rollouts: Obj[], now: Date, envs: string[]): DeliveryDay {
	const start = new Date(now);
	start.setHours(0, 0, 0, 0);
	const t0 = start.getTime();
	const tNow = now.getTime();
	const byEnv: Record<string, DeliveryEnvDay> = Object.fromEntries(envs.map((e) => [e, { deploys: 0, failed: 0 }]));
	let deploys = 0, failed = 0, rolledBack = 0;
	const rel = new Map<string, { first: number; prod: number | null }>();
	const recover: number[] = [];
	for (const r of rollouts) {
		const env = envOf(r);
		const hist: Obj[] = (r.status?.history ?? []).slice(0, 30);
		hist.forEach((h, j) => {
			const t = Date.parse(h.timestamp);
			if (!(t >= t0 && t <= tNow)) return;
			deploys++;
			byEnv[env].deploys++;
			const bad = h.bakeStatus === 'Failed';
			if (bad) {
				failed++;
				byEnv[env].failed++;
				const fix = hist.slice(0, j).reverse().find((n) => n.bakeStatus === 'Succeeded' && Date.parse(n.timestamp) > t);
				if (fix) recover.push((Date.parse(fix.timestamp) - t) / 60_000);
			} else if (isRollback(h)) rolledBack++;
			if (isRollback(h)) return;
			const key = `${r.metadata?.name}::${h.version?.version ?? h.version?.tag}`;
			const rec = rel.get(key) ?? { first: t, prod: null };
			if (t < rec.first) rec.first = t;
			if (env === 'prod' && (rec.prod === null || t < rec.prod)) rec.prod = t;
			rel.set(key, rec);
		});
	}
	const lead = [...rel.values()].filter((x) => x.prod !== null && x.prod > x.first).map((x) => (x.prod! - x.first) / 60_000);
	const round = (x: number | null) => (x === null ? null : Math.max(1, Math.round(x)));
	return { date: dateKey(now), deploys, failed, rolledBack, leadMinutes: round(median(lead)), recoverMinutes: round(median(recover)), byEnv };
}

/** one SEEDED earlier day, around `pace` (today's projected full-day deploys), split like today (`shares`) */
function seededDay(date: Date, pace: number, envs: string[], shares: number[]): DeliveryDay {
	const key = dateKey(date);
	const rnd = mulberry32(hash(key));
	const dow = date.getDay();
	const weekend = dow === 6 || dow === 0;
	const deploys = Math.round(pace * (weekend ? 0.3 + 0.1 * rnd() : 0.85 + 0.3 * rnd()));
	const failed = Math.round(deploys * (0.02 + 0.04 * rnd()));
	const rolledBack = Math.round(failed * 0.3);
	const lead = weekend ? (rnd(), null) : Math.round(35 + 50 * rnd());
	const rec = failed > 0 ? Math.round(12 + 30 * rnd()) : (rnd(), null);
	const d = apportion(deploys, shares);
	const f = apportion(failed, shares);
	return { date: key, deploys, failed, rolledBack, leadMinutes: lead, recoverMinutes: rec, byEnv: Object.fromEntries(envs.map((e, i) => [e, { deploys: d[i], failed: Math.min(f[i], d[i]) }])) };
}

/** the contract: `days` entries, oldest first, the last one today (partial). `rollouts` are the items `GET /api/rollouts` serves. */
export function computeDeliveryStats(rollouts: Obj[], now: Date, days = 14): DeliveryStats {
	const n = Math.min(60, Math.max(1, Math.floor(days) || 14));
	const envs = envsOf(rollouts);
	const today = countToday(rollouts, now, envs);
	const start = new Date(now);
	start.setHours(0, 0, 0, 0);
	const frac = Math.min(1, Math.max(0.25, (now.getTime() - start.getTime()) / 86_400_000));
	const pace = today.deploys > 0 ? today.deploys / frac : rollouts.length * perPlace(rollouts.length);
	const todayShares = envs.map((e) => today.byEnv[e].deploys);
	const shares = todayShares.some((x) => x > 0) ? todayShares : envs.map((e) => WEIGHT[e] ?? 0.2);
	const out: DeliveryDay[] = [];
	for (let k = n - 1; k >= 1; k--) {
		const d = new Date(now);
		d.setHours(12, 0, 0, 0);
		d.setDate(d.getDate() - k);
		out.push(seededDay(d, pace, envs, shares));
	}
	out.push(today);
	return { now: now.toISOString(), envs, days: out };
}

/** the dev server's route: `rolloutsBody` is the JSON body of the served `/api/rollouts` */
export function deliveryStatsFromBody(rolloutsBody: string | undefined, now: Date, days = 14): DeliveryStats {
	const items = (JSON.parse(rolloutsBody ?? '{}')?.rollouts?.items ?? []) as Obj[];
	return computeDeliveryStats(items, now, days);
}
