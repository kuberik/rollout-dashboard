import { ApiError, apiJson } from './errors';
import { apiPath } from './urls';

/**
 * `GET /api/stats/delivery?days=14`: the fleet's daily delivery figures, for Home's Delivery pulse and Env pulse.
 * Served by the hub (main_stats_delivery.go: counted from Rollout status.history) and by the dev mock (src/lib/demo/delivery-stats.ts); a
 * server without the route answers 404, which reads as `null`: the card says "No history yet" and never errors.
 */
export type DeliveryEnvDay = { deploys: number; failed: number };
export type DeliveryDay = {
	/** 'YYYY-MM-DD' (UTC day on the real route) */
	date: string;
	/** the day's start, epoch ms (real route) */
	startMs?: number;
	deploys: number;
	failed: number;
	rolledBack: number;
	/** median merge to prod that day, minutes. The real route omits it unless GitHub data is available for the caller; the UI hides what is absent. */
	leadMinutes?: number | null;
	/** median failed to healthy that day, minutes */
	recoverMinutes: number | null;
	byEnv: Record<string, DeliveryEnvDay>;
};
export type DeliverySlot = { startMs: number; endMs: number; deploys: number; failed: number; rolledBack: number; healthyMinutes?: number | null; byEnv: Record<string, DeliveryEnvDay & { rolledBack?: number; healthyMinutes?: number | null }> };
export type DeliveryStats = {
	/** ISO, the mock clock */
	now: string;
	/** the window the figures actually cover (real route). `from` is later than the first day when a rollout's history was cut by its
	 *  versionHistoryLimit; a window shorter than 7 days reads "since <date>". Absent on the mock = the whole of `days`. */
	from?: string;
	to?: string;
	/** 6-hour UTC slots over the same window (real route), epoch ms; regroup them in the display zone */
	slots?: DeliverySlot[];
	/** tier order, e.g. ['dev', 'staging', 'prod'] */
	envs: string[];
	/** oldest first; the last entry is today (partial) */
	days: DeliveryDay[];
};

export const DELIVERY_STATS_KEY = ['delivery-stats'] as const;

/** null on a 404 (no such endpoint) or any network error: a missing history is not an incident */
export async function fetchDeliveryStats(days = 14): Promise<DeliveryStats | null> {
	try {
		return await apiJson<DeliveryStats>(apiPath(null, `/stats/delivery?days=${days}`));
	} catch (e) {
		if (e instanceof ApiError && e.status === 404) return null;
		return null;
	}
}
