import type { FamilyProgressStep } from './changes';
import { severityRank } from './severity';
/**
 * WAVE MARK aggregation (strip-dots, owner 2026-11-12: "just dots ... waves get an icon (it can be even mixed pie per sites)").
 * The environment strip draws ONE mark per wave (one per tier when the tier has no waves). A wave whose sites share a state is a
 * plain dot in that state's colour; a wave in mixed states is a pie split by the share of sites in each state. Pure: the slice
 * order is fixed by KIND_ORDER (never by site order), so the same sites always draw the same pie.
 */
export type MarkSiteState = 'done' | 'checking' | 'deploying' | 'held' | 'paused' | 'approval' | 'approval-yours' | 'failed' | 'stuck' | 'rolledBack' | 'notreached' | 'notaffected';
/** `approval-yours` is an approval the VIEWER can give: the same orange as `approval`, drawn with a ring (state-tone.ts `ring`). */
/** the kinds that get their own colour: approval folds into held (both are the held orange) */
export type MarkKind = 'done' | 'checking' | 'deploying' | 'held' | 'paused' | 'rolledBack' | 'stuck' | 'failed' | 'recovered' | 'notreached' | 'notaffected';

/** `recovered` sits right after `failed`: a wave with both draws one contiguous red half, solid then rim */
export const KIND_ORDER: MarkKind[] = ['done', 'checking', 'deploying', 'held', 'paused', 'rolledBack', 'stuck', 'failed', 'recovered', 'notreached', 'notaffected'];
const NOUN: Record<MarkKind, string> = {
	done: 'deployed',
	checking: 'checking',
	deploying: 'deploying',
	held: 'held',
	paused: 'paused',
	rolledBack: 'rolled back',
	stuck: 'stuck',
	failed: 'failing',
	recovered: 'failed',
	notreached: 'not reached',
	notaffected: 'not affected'
};
/** the slice that is in motion (the only part of a mark that ever animates) */
export const ANIMATED: ReadonlySet<MarkKind> = new Set<MarkKind>(['checking', 'deploying']);

export type WaveSlice = { kind: MarkKind; count: number; share: number; from: number; to: number };
export type WaveMark = { slices: WaveSlice[]; mixed: boolean; label: string; /** some site is an approval the viewer can give: the mark carries the viewer's ring */ yours: boolean };

/** `recovered`: a failed site whose checks are all OK again folds to its own kind (the failed disc with its fill taken out); only a positive flag does, "not known yet" stays `failed` */
export const kindOf = (s: MarkSiteState, recovered = false): MarkKind => (s === 'approval' || s === 'approval-yours' ? 'held' : s === 'failed' && recovered ? 'recovered' : s);

/** `prefix`: "Wave 1" or the tier name. The label sums the sites: "Wave 1: 1 deployed, 1 checking". */
export function waveMark(sites: { state: MarkSiteState; /** a failed site whose checks are all OK again: it reads `failed`, one with a check failing now `failing` */ recovered?: boolean }[], prefix = ''): WaveMark {
	const n = sites.length;
	const counts = new Map<MarkKind, number>();
	for (const s of sites) {
		const k = kindOf(s.state, s.recovered === true);
		counts.set(k, (counts.get(k) ?? 0) + 1);
	}
	let at = 0;
	const slices: WaveSlice[] = [];
	for (const kind of KIND_ORDER) {
		const count = counts.get(kind);
		if (!count) continue;
		const share = count / n;
		slices.push({ kind, count, share, from: at, to: at + share });
		at += share;
	}
	const sum = slices.map((s) => `${s.count} ${NOUN[s.kind]}`).join(', ');
	const yours = sites.some((x) => x.state === 'approval-yours');
	return { slices, mixed: slices.length > 1, label: (prefix ? prefix + ': ' : '') + (sum || 'no sites') + (yours ? ' (you can approve)' : ''), yours };
}

/** SVG path of one pie slice (fractions of a turn, clockwise from 12 o'clock) in a box centred on (cx, cy). A full turn is a circle. */
export function slicePath(from: number, to: number, r: number, cx = 8, cy = 8): string {
	if (to - from >= 0.9999) return `M${cx} ${cy - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0 ${-2 * r}Z`;
	const pt = (t: number) => `${(cx + r * Math.sin(t * 2 * Math.PI)).toFixed(3)} ${(cy - r * Math.cos(t * 2 * Math.PI)).toFixed(3)}`;
	return `M${cx} ${cy}L${pt(from)}A${r} ${r} 0 ${to - from > 0.5 ? 1 : 0} 1 ${pt(to)}Z`;
}

/**
 * A change's per-family step (the command palette's change row: DEV · STG · PRD) as the strip's own sites, so ⌘K draws the SAME
 * dots and pies as the page it opens (2026-11-13; the 8px family meter and `ChangeDot` step mode are gone). Live and complete = a
 * dot; partly live = a pie of live and not-reached; resolved (rolled back) and queued = the not-reached ring; stuck = held;
 * active = checking for baking / retrying, else deploying.
 */
export function familySites(step: Pick<FamilyProgressStep, 'tone' | 'state' | 'resolved' | 'builtCount' | 'liveCount'> & { recovered?: boolean }): { state: MarkSiteState; recovered?: boolean }[] {
	if (step.resolved) return [{ state: 'notreached' }];
	switch (step.tone) {
		case 'live':
			return step.liveCount < step.builtCount
				? [...Array(step.liveCount).fill({ state: 'done' as const }), ...Array(step.builtCount - step.liveCount).fill({ state: 'notreached' as const })]
				: [{ state: 'done' }];
		case 'failed':
			return [{ state: 'failed', recovered: step.recovered === true }];
		case 'stuck':
			return [{ state: 'held' }];
		case 'queued':
		case 'none':
			return [{ state: 'notreached' }];
		default:
			return [{ state: step.state === 'baking' || step.state === 'retrying' ? 'checking' : 'deploying' }];
	}
}

/* ---------------------------------------------------------------------------------------------------------------------------------
 * ONE MARK PER NODE (?opt=wavemark | wavedots | wavebar, Luka 2026-12-04: "the split disc is weird"). A strip node with several sites
 * drew one pie per WAVE (a blue/yellow split disc, then a green dot, then "Deploying"). These three options each draw ONE mark object per
 * node. All three rank with the product's one severity order (severity.ts), never a private one, so the mark, the box's word and the
 * count agree with every other "worst place" fold on the page.
 * ------------------------------------------------------------------------------------------------------------------------------- */

export type WaveOpt = 'wavemark' | 'wavedots' | 'wavebar';
const WAVE_OPTS: readonly WaveOpt[] = ['wavemark', 'wavedots', 'wavebar'];
/** the wave option a URL asks for (`?opt=wavemark`, also inside a comma list or a repeated `opt`); null = today's per-wave pies */
export function waveOptOf(params: URLSearchParams | null | undefined): WaveOpt | null {
	if (!params) return null;
	const all = params.getAll('opt').flatMap((v) => v.split(','));
	return WAVE_OPTS.find((o) => all.includes(o)) ?? null;
}

/** a site's slot in THE severity order: a mark's kinds spelled as severity.ts knows them */
const SEVERITY_WORD: Record<MarkSiteState, string> = {
	failed: 'failed',
	stuck: 'stuck',
	'approval-yours': 'approval-yours',
	approval: 'approval',
	held: 'held',
	deploying: 'deploying',
	checking: 'checking',
	paused: 'paused',
	rolledBack: 'rolled-back',
	done: 'healthy',
	notreached: 'none',
	notaffected: 'none'
};
export const siteSeverity = (s: MarkSiteState): number => severityRank(SEVERITY_WORD[s]);

/** index of the most urgent site; ties: an approval the viewer can give first (severity.ts), then topology order. -1 for none */
export function worstSiteIndex(sites: readonly { state: MarkSiteState }[]): number {
	const key = (s: MarkSiteState) => siteSeverity(s) * 2 + (s === 'approval-yours' ? 0 : 1);
	let at = -1;
	sites.forEach((s, i) => {
		if (at < 0 || key(s.state) < key(sites[at].state)) at = i;
	});
	return at;
}

export type NodeMark = {
	/** the one mark: the worst site's own state (a single-kind WaveMark, so held keeps its pause bars, failed its solid disc) */
	mark: WaveMark;
	kind: MarkKind;
	/** sites in the shown kind */
	count: number;
	total: number;
	/** "1 of 3": `count` of `total` sites are in the shown state. Empty when every site shares it (one site, or "Deployed" everywhere): the mark
	 *  alone is then the whole truth, and a calm "12 of 12" would be noise on every resting row. */
	countText: string;
	/** the widest the count can be ("3 of 3"), reserved so a count change moves nothing */
	countSlot: string;
	/** what the count counts, the shown state as a noun ("failing", "held"): a caller with no state word of its own prints it after the count */
	noun: string;
	/** the shown site waits on a person's approval: draw StatusMark's approval mark, not the rule-hold pause bars */
	approval: boolean;
	/** that approval is one the viewer can give (the viewer's ring) */
	yours: boolean;
};

/** ?opt=wavemark: the node's ONE mark (its most urgent site) and a true count of the sites in that state */
export function nodeMark(sites: readonly { state: MarkSiteState; recovered?: boolean }[], prefix = ''): NodeMark | null {
	const w = worstSiteIndex(sites);
	if (w < 0) return null;
	const kind = kindOf(sites[w].state, sites[w].recovered === true);
	/* AD r2: an approval is a PERSON's decision, not a rule's hold. When it is the most urgent site the node draws the approval mark (StatusMark's
	   ask glyph, as /envs rows do) and counts approvals only, so the mark, its noun ("waiting") and every other page agree. */
	const isAsk = (x: MarkSiteState) => x === 'approval' || x === 'approval-yours';
	const approval = isAsk(sites[w].state);
	const count = approval ? sites.filter((s) => isAsk(s.state)).length : sites.filter((s) => kindOf(s.state, s.recovered === true) === kind).length;
	const total = sites.length;
	const all = waveMark(sites as { state: MarkSiteState; recovered?: boolean }[], prefix);
	const one = waveMark([sites[w]]);
	/* AD r3: the label (the mark's tooltip and accessible name) names an approval as the strip's word does, "waiting", never "held" */
	const asks = sites.filter((s) => isAsk(s.state)).length;
	const rest = sites.filter((s) => !isAsk(s.state)) as { state: MarkSiteState; recovered?: boolean }[];
	const label = asks
		? (prefix ? prefix + ': ' : '') + [rest.length ? waveMark(rest).label : '', `${asks} waiting`].filter(Boolean).join(', ') + (all.yours ? ' (you can approve)' : '')
		: all.label;
	return {
		mark: { ...one, label },
		kind,
		count,
		total,
		countText: total > 1 && count < total ? `${count} of ${total}` : '',
		countSlot: total > 1 ? `${total} of ${total}` : '',
		noun: approval ? 'waiting' : NOUN[kind],
		approval,
		yours: sites[w].state === 'approval-yours'
	};
}

export const DOTS_CAP = 5;
/** ?opt=wavedots: one dot per site in topology order, at most DOTS_CAP. Past the cap the most urgent sites are kept (a failing site is
 *  never the one hidden), still drawn in topology order; `more` is the number left out ("+N"). */
export function siteDots<T extends { state: MarkSiteState }>(sites: readonly T[], cap = DOTS_CAP): { shown: T[]; more: number } {
	if (sites.length <= cap) return { shown: [...sites], more: 0 };
	const keep = new Set(
		sites
			.map((s, i) => ({ i, r: siteSeverity(s.state) }))
			.sort((a, b) => a.r - b.r || a.i - b.i)
			.slice(0, cap)
			.map((x) => x.i)
	);
	return { shown: sites.filter((_, i) => keep.has(i)), more: sites.length - cap };
}
