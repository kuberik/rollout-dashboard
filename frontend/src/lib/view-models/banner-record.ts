/**
 * BANNER v2 DETAILS (Luka 2026-12-04 14:28: "details section that is expanded could be styled / designed way better").
 *
 * Role: what a banner's opened Details says, as data the shell draws (`Banner` `record`): the checks behind the statement (human
 * name, state, the figure against its budget or the provider's one line, since when), a few label/value facts (what to do, the
 * object, the rule), and one way out. Pure: callers map their own models (CheckView pool, verdict rows, refusal) into it.
 * Reference: the film's inner row boxes and the Gates tab's record rows. Nothing here repeats the facts row: callers pass only what
 * the collapsed banner does not say.
 */
import type { HealthObservation } from '../../types';
import type { CheckView } from './health-failures';
import type { VerdictRow } from './auto-rollback';
import { shortRef } from './auto-rollback';

export type RecordState = 'failing' | 'warning' | 'recovered' | 'pending' | 'passing';

/** a measured value against its budget, ready to draw as text and as a tiny bar */
export interface RecordFigure {
	/** "8.9%" */
	value: string;
	/** "1%" */
	limit: string;
	/** the bar: value / limit (>1 = over the budget when bad is Above) */
	ratio: number;
	/** which side of the limit is bad */
	bad: 'above' | 'below';
}

export interface RecordCheck {
	key: string;
	/** the human name (display-name annotation), never the raw ref when a better one exists */
	name: string;
	state: RecordState;
	/** one neutral word: Failing, Warning, Recovered, Pending */
	word: string;
	figure?: RecordFigure | null;
	/** the provider's one line when there is no figure ("POST /cart returned 500 for 3 of 3 attempts") */
	message?: string | null;
	/** "17m" */
	since?: string | null;
}

export interface RecordFact {
	label: string;
	value: string;
	/** an identifier (a rule id, a field path): drawn in the code role */
	mono?: boolean;
	/** an environment tier: drawn as the env chip */
	env?: boolean;
}

/** a rollback drawn as what happened: [from] deployed → check failed → rolled back (automatically) to [to] · when */
export interface RecordSequence {
	from: string;
	to: string;
	/** the check that failed (human name) */
	check?: string | null;
	auto: boolean;
	/** "12m" */
	at?: string | null;
}

export interface BannerRecord {
	/** failing checks drawn as rich lines (mark, name, since, the measurement as a threshold bar); worst first, at most 3 */
	checks?: RecordCheck[];
	/** a rollback drawn as one sequence line */
	sequence?: RecordSequence | null;
	/** the provider's own words, verbatim, in a quiet excerpt card */
	excerpt?: string | null;
	/** short sentences (never label: value) */
	notes?: string[];
	/** label/value facts: only the held and refused records keep them (coordinator 2026-12-04: Held is the reference, unchanged) */
	facts?: RecordFact[];
	link?: { label: string; href: string } | null;
}

const WORD: Record<RecordState, string> = { failing: 'Failing', warning: 'Warning', recovered: 'Recovered', pending: 'Pending', passing: 'Passing' };
const tight = (u: string) => u === '%' || u === '‰';
const unitOf = (v: string, u?: string) => (u ? (tight(u) ? `${v}${u}` : `${v} ${u}`) : v);
const dec = (s?: string) => (s != null && s !== '' && Number.isFinite(Number(s)) ? Number(s) : null);
const num = (n: number) => (Math.abs(n) >= 100 ? String(Math.round(n)) : String(Number(n.toPrecision(3))));

/** a Threshold observation → value vs budget; anything else has no bar */
export function figureOfObs(o: HealthObservation | null | undefined): RecordFigure | null {
	if (!o || o.kind !== 'Threshold') return null;
	const v = dec(o.value), l = dec(o.limit);
	if (v == null || l == null || l === 0 || (o.direction !== 'Above' && o.direction !== 'Below')) return null;
	return { value: unitOf(num(v), o.unit), limit: unitOf(num(l), o.unit), ratio: v / l, bad: o.direction === 'Above' ? 'above' : 'below' };
}

/** a health check of the pool → a record row (failing and recovered first; passing ones are not news) */
export function recordChecksOfPool(pool: CheckView[], ago: (iso: string) => string): RecordCheck[] {
	const rank: Record<string, number> = { failing: 0, pending: 1, recovered: 2, passing: 3 };
	return pool
		.filter((c) => c.verdict !== 'passing')
		.sort((a, b) => (rank[a.verdict] ?? 9) - (rank[b.verdict] ?? 9))
		.map((c) => {
			const row = c.rows[0];
			const state: RecordState = c.verdict === 'failing' ? 'failing' : c.verdict === 'recovered' ? 'recovered' : 'pending';
			const figure = figureOfObs(row?.obs);
			return { key: c.key, name: c.name, state, word: WORD[state], figure, message: figure ? null : (row?.message ?? row?.obs?.message ?? c.message ?? null), since: c.since ? ago(c.since) : null };
		});
}

/** a rollback's verdict rows (the checks that triggered it, and the ones spared) → record rows */
export function recordChecksOfVerdicts(rows: VerdictRow[], nameOf?: (ref: string) => string | null | undefined): RecordCheck[] {
	return rows.map((r) => {
		const state: RecordState = r.rollsBack ? 'failing' : 'warning';
		return { key: r.key, name: nameOf?.(r.ref) || shortRef(r.ref), state, word: r.rollsBack ? 'Failed' : 'Warning', message: r.message ?? r.why };
	});
}

/** live HealthChecks that fail now → record rows (the rollout page's health hold): human name, the failing observation's figure, since */
export function recordChecksOfLive(hcs: { metadata?: { name?: string; annotations?: Record<string, string> }; status?: { observations?: HealthObservation[]; lastChangeTime?: string; message?: string } }[], ago: (iso: string) => string): RecordCheck[] {
	return hcs.map((h, i) => {
		const obs = h.status?.observations?.find((o) => o.healthy === false) ?? null;
		const figure = figureOfObs(obs);
		return { key: h.metadata?.name ?? String(i), name: h.metadata?.annotations?.['kuberik.com/display-name'] || h.metadata?.name || 'health check', state: 'failing' as const, word: 'Failing', figure, message: figure ? null : (obs?.message ?? h.status?.message ?? null), since: h.status?.lastChangeTime ? ago(h.status.lastChangeTime) : null };
	});
}
