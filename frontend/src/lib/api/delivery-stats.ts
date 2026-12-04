import { ApiError, apiJson } from './errors';
import { apiPath } from './urls';

/**
 * `GET /api/stats/delivery?days=14`: the fleet's daily delivery figures, for Home's Delivery pulse and Env pulse.
 * Today only the dev mock serves it (src/lib/demo/delivery-stats.ts documents where each number comes from); every other server
 * answers 404, which reads as `null`: the card says "No history yet" and never errors.
 */
export type DeliveryEnvDay = { deploys: number; failed: number };
export type DeliveryDay = {
	/** 'YYYY-MM-DD' */
	date: string;
	deploys: number;
	failed: number;
	rolledBack: number;
	/** median merge to prod that day, minutes */
	leadMinutes: number | null;
	/** median failed to healthy that day, minutes */
	recoverMinutes: number | null;
	byEnv: Record<string, DeliveryEnvDay>;
};
export type DeliveryStats = {
	/** ISO, the mock clock */
	now: string;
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
