/**
 * /rollouts IMPROVED IN PLACE (exp/rollouts-improve, 2026-12-04). Luka 2026-11-30: "the messages are pretty weird, i guess it's not clear that it's
 * related to a change. also what happens when it's rolling out more than one change?" and (2026-12-04, from his screenshot) "one row per change".
 *
 * The page keeps its structure (banner -> one list: Also failing / In flight / Waiting / Held / At rest). This model only re-cuts the rows:
 *   - ONE ROW PER CHANGE: the places one app moves the same change through (basket-api us-east-1 + us-east-2, billing-edge staging + prod) are one row;
 *     each place keeps its own state mark (`places`), the row mark is the most urgent of them.
 *   - NO STEP STRAND: the per-place two-dot strand said little, and a strand may not stand for environments (lib/CLAUDE.md); the env chips are where
 *     the change is.
 *   - SHORT REASONS: a failing row says "1 test failed" / "High error rate", never the raw check name (kept for the hover title).
 *   - AT REST: one row per app (its places behind a quiet count), the laggards first, capped so the list is the same size at any volume.
 * No fact is invented: every word comes from the rows `rolloutsList` already built (rollouts-page.ts).
 */
import { causeText, mapPlain } from '$lib/view-models/gate-label';
import type { MarkState } from '../rollout-view';
import type { RestRow, RolloutsPage, StrandRow } from '../rollouts-page';
import { TIER_RANK } from '$lib/view-models/sites-waves';

export type PlaceTok = { key: string; href: string; tier: string; place: string | null; mark: MarkState; word: string };
export type ChangeRow = StrandRow & {
	/** the places this change row covers, in tier order (one or more) */
	places: PlaceTok[];
	/** the full check + message a short reason stands for (hover title) */
	why?: string | null;
	/** a held row that also needs an approval: drawn as the approval mark after the state word (undefined = none; true = the viewer's) */
	alsoYours?: boolean;
};
export type AppRest = {
	key: string; app: string; href: string; places: RestRow[];
	/** one sentence for the app: "On the newest", "2 behind", "Up to 5 behind", "Rolled back" */
	sentence: string;
	/** the build when every place runs the same one */
	code: string | null;
	age: string;
	/** the places as quiet words: "dev, staging, 6 prod regions" */
	where: string;
	rolledBack: boolean;
	/** the largest lag (for ordering) */
	lag: number;
};

const URGENCY: Record<MarkState, number> = { failed: 0, approval: 1, held: 2, deploying: 3, checking: 4 };
const tierRank = (t: string) => (TIER_RANK as Record<string, number>)[t] ?? 9;

/** "search-indexer-kustomization-health-check" -> "Kustomization health check"; "shipping-api-high-error-rate" -> "High error rate" */
export function checkWords(check: string, app: string): string {
	let s = check.startsWith(`${app}-`) ? check.slice(app.length + 1) : check;
	s = s.replace(/^(prometheus|datadog)-/, '');
	if (/[A-Z]/.test(s) && !/[-_ ]/.test(s)) s = s.replace(/([a-z])([A-Z])/g, '$1 $2');
	s = s.replace(/[-_]+/g, ' ').trim().toLowerCase();
	return s ? s[0].toUpperCase() + s.slice(1) : check;
}
const GENERIC = /(kustomization|helm)?\s*health check$|^health$|^check$/i;
/** the one short reason of a failing row: the check's own words, or its message when the check is a generic health check */
export function shortReason(app: string, check: string | null | undefined, message: string | null | undefined): string {
	const words = check ? checkWords(check, app) : '';
	const msg = (message ?? '').split(/[;.]\s/)[0].trim();
	if (words && !GENERIC.test(words)) return words;
	const tight = msg.replace(/^(\d+) of (\d+) resources unhealthy$/, '$1 of $2 unhealthy');
	if (tight && tight.split(/\s+/).length <= 5) return tight[0].toUpperCase() + tight.slice(1);
	return words || msg;
}

/** the merge key: one app moving one change (its lead title; the build when no title is known) */
const changeKey = (r: StrandRow) => `${r.app}|${r.change?.title ?? r.row.version ?? r.key}`;

/** the group's rows, one per change; order = first appearance (the group's own order) */
export function mergeByChange(rows: StrandRow[]): ChangeRow[] {
	const by = new Map<string, StrandRow[]>();
	for (const r of rows) {
		const k = changeKey(r);
		const g = by.get(k);
		if (g) g.push(r); else by.set(k, [r]);
	}
	return [...by.values()].map((rs) => {
		const lead = [...rs].sort((a, b) => URGENCY[a.mark] - URGENCY[b.mark])[0];
		const places: PlaceTok[] = rs
			.map((r) => ({ key: r.key, href: r.href, tier: r.tier, place: r.place, mark: r.mark, word: causeText(r.lead) }))
			.sort((a, b) => tierRank(a.tier) - tierRank(b.tier) || (a.place ?? '').localeCompare(b.place ?? ''));
		const failing = lead.row.group === 'failed';
		const reason = failing ? shortReason(lead.app, lead.check ?? null, lead.rest) : null;
		const why = failing && lead.check ? `${lead.check}: ${lead.rest}` : null;
		/* "· also needs your approval" is a second ASK: the approval mark after the state word says it (title + label carry the words), so the cause stays one line */
		const also = rs.find((r) => r.row.alsoApproval)?.row.alsoApproval;
		const lead2 = also ? mapPlain(lead.lead, (x) => x.replace(/ · also needs (your )?approval/, '')) : lead.lead;
		return { ...lead, lead: lead2, ...(also ? { alsoYours: !!also.yours } : {}), key: rs.map((r) => r.key).join('+'), places, why, check: null, ...(failing ? { detail: reason ?? '', rest: reason ?? '' } : {}) };
	});
}

const lagOf = (s: string) => { const m = /^(\d+) behind/.exec(s); return m ? +m[1] : 0; };

/** At rest, one row per app; laggards (and rollbacks) first, then by name */
export function restByApp(rest: RestRow[]): AppRest[] {
	const by = new Map<string, RestRow[]>();
	for (const r of rest) { const g = by.get(r.app); if (g) g.push(r); else by.set(r.app, [r]); }
	const out = [...by.entries()].map(([app, ps]) => {
		const lags = ps.map((p) => lagOf(p.sentence));
		const lag = Math.max(0, ...lags);
		const rolledBack = ps.some((p) => p.rolledBack);
		const allSame = new Set(ps.map((p) => p.sentence)).size === 1;
		const sentence = rolledBack ? 'Rolled back' : allSame ? ps[0].sentence : lag > 0 ? `Up to ${lag} behind` : ps.find((p) => !lagOf(p.sentence))?.sentence ?? ps[0].sentence;
		const codes = new Set(ps.map((p) => p.code).filter(Boolean));
		const where = whereOf(ps);
		const ageMin = [...ps].sort((a, b) => ageSecs(a.age) - ageSecs(b.age))[0]?.age ?? '';
		return { key: `rest|${app}`, app, href: `/apps/${encodeURIComponent(app)}`, places: ps, sentence, code: codes.size === 1 ? [...codes][0] : null, age: ageMin, where, rolledBack, lag };
	});
	return out.sort((a, b) => Number(b.rolledBack) - Number(a.rolledBack) || b.lag - a.lag || a.app.localeCompare(b.app));
}
/** the places of an app at rest, as words in tier order: "dev, staging, 6 prod regions" / "prod · eu-west-1" */
function whereOf(ps: RestRow[]): string {
	const by = new Map<string, number>();
	for (const p of ps) by.set(p.tier, (by.get(p.tier) ?? 0) + 1);
	const tiers = [...by.keys()].sort((a, b) => tierRank(a) - tierRank(b));
	if (ps.length === 1) return ps[0].place;
	return tiers.map((t) => (by.get(t)! > 1 ? `${by.get(t)} ${t} regions` : t)).join(', ');
}
/** "11m" / "2h" / "3d" -> seconds (ordering only) */
export function ageSecs(a: string): number {
	const m = /^(\d+)\s*([smhdw])/.exec(a);
	if (!m) return Infinity;
	return +m[1] * ({ s: 1, m: 60, h: 3600, d: 86400, w: 604800 } as Record<string, number>)[m[2]];
}

export type ChangesPage = RolloutsPage & { cgroups: { key: RolloutsPage['groups'][number]['key']; word: string; rows: ChangeRow[]; places: number }[]; restByApp: AppRest[] };
/** the improved list: the same groups, one row per change; At rest one row per app */
export function changesList(P: RolloutsPage): ChangesPage {
	const cgroups = P.groups.map((g) => ({ key: g.key, word: g.word, rows: mergeByChange(g.rows), places: g.rows.length }));
	return { ...P, cgroups, restByApp: restByApp(P.rest) };
}

/** the banner's check line: ONE short reason, said once (truth r1 #4: "Error rate 8.9% over 1%", not "High error rate · error rate 8.9% over a 1% budget").
 *  The message wins when it restates the check (or the check is a generic health check); otherwise the check's own words. */
export function shortCheck<T extends { name?: string; message?: string }>(app: string, c: T | null | undefined): T | null | undefined {
	if (!c?.name) return c;
	const words = checkWords(c.name, app);
	const msg = (c.message ?? '').split(/;\s/)[0].trim().replace(/ over an? (\S+) budget$/i, ' over $1');
	const restates = !!msg && words.toLowerCase().split(/\s+/).filter((w) => w.length > 3).some((w) => msg.toLowerCase().includes(w));
	if (msg && (GENERIC.test(words) || restates) && msg.split(/\s+/).length <= 8) return { ...c, name: msg[0].toUpperCase() + msg.slice(1), message: undefined };
	return { ...c, name: words, message: undefined };
}

export type Landed = { key: string; app: string; href: string; tier: string; place: string; code: string; age: string; rolledBack: boolean };
/** the aside's "Recent deploys": the places that LANDED most recently (at rest, newest first), one line each. Only at-rest places, so nothing in it is
 *  a row of Also failing / In flight / Waiting / Held above (craft r1 #2, truth r1 #9: the aside shows only what the list can't). */
export function recentLanded(rest: RestRow[], n = 8): { rows: Landed[]; today: number } {
	const sorted = [...rest].sort((a, b) => ageSecs(a.age) - ageSecs(b.age));
	const rows = sorted.slice(0, n).map((r) => ({ key: r.key, app: r.app, href: r.href, tier: r.tier, place: r.place, code: r.code, age: r.age, rolledBack: !!r.rolledBack }));
	return { rows, today: rest.filter((r) => ageSecs(r.age) < 86400).length };
}
