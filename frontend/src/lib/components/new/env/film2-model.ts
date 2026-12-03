/**
 * ?opt=film2, STAGE CARDS. Pure view-model over `environmentsPipeline`: one card per column (Dev, Test, Staging, Prod, or Prod's waves),
 * each with the SAME slots so the cards read as one grid: a summary line, `SLOTS` app rows (worst first, blank-padded), a footer.
 * Nothing here invents data; every line is the pipeline's own `AppLine`.
 */
import type { AppLine, CountPart, Pipeline } from './pipeline';
import { TIER_NAME, type TierKey } from '../data';

/** the least slots every card has; failing, held and rolled-back rows are never folded (round 5), so the grid grows to the most such rows in any card */
export const SLOTS = 3;

export type StageCard = {
	key: string;
	tier: TierKey;
	wave: number | null;
	/** "Dev", "Staging", "Prod", or "Prod · Wave 2" */
	title: string;
	/** the environment page this card opens */
	href: string;
	/** the column's needs-a-look counts ("1 failing · 2 held"); healthy is the footer's, never repeated here */
	summary: CountPart[];
	/** nothing here needs a look */
	allHealthy: boolean;
	/** the same number of entries in every card (>= SLOTS), the rows then null (blank slots) */
	slots: (AppLine | null)[];
	/** in-progress rows beyond the slots (the only rows that fold) */
	more: number;
	healthy: number;
	healthyHref: string;
};

export const stageTitle = (tier: TierKey, wave: number | null): string => `${TIER_NAME[tier] ?? tier}${wave ? ` · Wave ${wave}` : ''}`;

export function stageCards(P: Pipeline): StageCard[] {
	const cols = P.stages.flatMap((st) => st.cols.map((c) => ({ st, c })));
	/** failing, held, rolled back (and anything not in progress) always show; only in-progress rows may fold */
	const fixed = (c: Pipeline['stages'][number]['cols'][number]) => c.look.filter((l) => l.look !== 'moving');
	const n = Math.max(SLOTS, ...cols.map(({ c }) => fixed(c).length));
	return cols.map(({ st, c }): StageCard => {
		const must = fixed(c);
		const moving = c.look.filter((l) => l.look === 'moving');
		const room = Math.max(0, n - must.length);
		const top = [...must, ...moving.slice(0, room)];
		return {
			key: c.key, tier: c.tier, wave: c.wave,
			title: stageTitle(c.tier, c.wave),
			href: st.href,
			summary: c.counts.filter((p) => !/ healthy$/.test(p.text)),
			allHealthy: c.look.length === 0,
			slots: Array.from({ length: n }, (_, i) => top[i] ?? null),
			more: Math.max(0, moving.length - room),
			healthy: c.healthy.length,
			healthyHref: c.healthyHref
		};
	});
}

/** cards per row at each container step (phone 1, small 2, mid, wide = all in one row, max 6); four cards fit one mid row */
export function perRow(n: number, step: 'phone' | 'small' | 'mid' | 'wide'): number {
	if (n <= 0) return 1;
	if (step === 'phone') return 1;
	if (step === 'small') return Math.min(2, n);
	if (step === 'mid') return n === 4 ? 4 : Math.min(3, n);
	return Math.min(6, n);
}

/** the cause's subject for a hold: "Held by payments-svc" → "payments-svc"; a cause that is not "Held by …" (approval) is the word itself, so null */
export const causeSubject = (l: Pick<AppLine, 'cause'>): string | null => (l.cause && /^Held by /.test(l.cause) ? l.cause.replace(/^Held by /, '') : null);
