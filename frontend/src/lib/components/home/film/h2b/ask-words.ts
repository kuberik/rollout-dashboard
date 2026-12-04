/** exp/home-h2 (AD r1: "one time-word style throughout"; "the rollup says recovered, never both failing and failed"). */
import type { NeedRow } from '../home-film';

/** "for 12m" / "20m ago" -> "12m": every age on Home's asks in one bare style, the mark says whether it is live or over */
export const bareAge = (age: string | null | undefined): string => (age ?? '').replace(/^for\s+/, '').replace(/\s+ago$/, '');

/** "2 failing · 1 recovered · 3 approvals" (Home counts gates: one Approve each; /changes' "to approve" counts the changes behind them); nothing: "All clear" */
export function asksRollup(needs: readonly Pick<NeedRow, 'failed' | 'recovered'>[]): string {
	const live = needs.filter((n) => n.failed && !n.recovered).length;
	const rec = needs.filter((n) => n.failed && n.recovered).length;
	const ap = needs.length - live - rec;
	const parts = [live ? `${live} failing` : '', rec ? `${rec} recovered` : '', ap ? `${ap} ${ap === 1 ? 'approval' : 'approvals'}` : ''].filter(Boolean);
	return parts.length ? parts.join(' · ') : 'All clear';
}

/**
 * The Spotlight's two text slots, each fact once (Luka 2026-12-04: "#14checkout-worker-prometheus-high-error-rate" over
 * "checkout-worker-prometheus-high-error-rate: error rate 8.9%…" named the check twice). `change` is the title row's words after the ref,
 * `why` the strip's reason. A failure whose reason already names the check: the title row names the change (its title) when there is one;
 * without a title the row keeps the check name and the reason drops its "<check>: " prefix. Otherwise: the cause, else the title.
 */
export function spotlightText(n: Pick<NeedRow, 'failed' | 'cause' | 'title'>, why: string | null): { change: string | null; why: string | null } {
	const cause = n.cause?.trim() || null;
	if (n.failed && cause && why && why.includes(cause)) {
		if (n.title) return { change: n.title, why };
		const bare = why.startsWith(cause) ? why.slice(cause.length).replace(/^\s*[:\-–—]\s*/, '').trim() : why;
		return { change: cause, why: bare || null };
	}
	return { change: cause ?? n.title ?? null, why };
}
