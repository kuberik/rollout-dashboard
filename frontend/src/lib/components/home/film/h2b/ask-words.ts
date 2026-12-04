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
