/**
 * THE ROLLOUTS PAGE VIEW-MODEL (r39 build; mock .work/home-r34/direction/r39/rollouts.html + kit/model.js `rolloutsPage`).
 * Pure composition over the data.ts helpers: no fact is invented here. Composition, top to bottom:
 *   banner     the lead failure (AlertPanel shape; the change line = the build's own PR identity)
 *   attention  the OTHER failing rollouts, then the viewer's approvals (kit compact Attention cards)
 *   groups     "All rollouts": In flight / Waiting / Held, one strand row each, then At rest (a quiet row per healthy place)
 * A rollout that is in the banner or in Attention is not repeated in the groups (each fact once; the page header counts all of them).
 * Honest fallbacks: no `observations[]` API on the list payload yet, so a failing card leads with the check's NAME and message
 * (attention.ts `checkFact`), never a figure; an approval card is title-led (no ratio) as the mock draws it.
 */
import { attentionRank } from '$lib/view-models/failure-actions';
import { newestFirst } from '$lib/instant';
import {
	inbox, heldCauses, rollouts, rollbackOwnedReason, stepsOf, pinOnlyPlaces, pinRow, placeCause, placesOf, placeBehind, regionStates, noReleasesAt, ago, buildOf, buildIdentity, deployedBuild, buildInQuestionFacts, holdSince, pinSinceOfHref, waitClock, gateName, isViewer, personOf, avatarSrc,
	type TRow, type HomeState
} from './data';
import { markOf, markRecoveredOf, tabEnv, rowAction, actionHref, runwayRow, byFailRank, retryActionHref, type MarkState } from './rollout-view';
import { inScope } from './derivation-scope';
import { nodesOfSteps, type MiniNode } from './mini-pipeline';
import { holdWordParts } from './rollout-view';
import { approvalWord, attentionRollupOf } from './state-words';
import { attentionModel, approvalLead, type AttentionModel } from '$lib/view-models/attention';
import { failedBannerTitle } from '$lib/view-models/banner';
import { bannerEvidence, failureSince as checksFailingSince, type BannerEvidence } from '$lib/view-models/health-failures';
import { causeText, joinCause, gateLabelText, labelPart, type Cause } from '$lib/view-models/gate-label';
import { HELD_BY_PIN } from '$lib/view-models/pin-hold';
import { regionsPhrase, siteCount } from '$lib/view-models/regions';
import { TIER_RANK as TIER_RANKS } from '$lib/view-models/sites-waves';
import { rowChanges, type RowChanges } from './rollouts/row-changes';

const TIER_WORDS = new Set(['production', 'prod', 'staging', 'dev', 'test']);

/** the place beside the tier chip: "5 regions" · "eu-west" · null when the place is just the tier */
export function chipPlace(r: Pick<TRow, 'tier' | 'regions' | 'where'> & { place?: string }, hs?: HomeState): string | null {
	void hs;
	/* "N regions" only for more than one SITE (regions.ts); several entries on one default site are not regions (QA2) */
	const rp = r.regions.length > 1 ? regionsPhrase(siteCount(r.regions)) : null;
	if (rp) return rp;
	const p = tabEnv({ tier: r.tier, regions: r.regions, place: undefined }).replace(/^prod-/, '');
	return !p || TIER_WORDS.has(p) || p === r.tier ? null : p;
}

export type ChangeLine = { title: string; ref?: string; person?: string; src?: string | null; you?: boolean };
/** the change that the place's deployed build carries (PR number · title · author), the same source /changes prints */
export function changeLineOf(r: TRow): ChangeLine | null {
	const idn = buildIdentity(buildOf(r), r.href);
	const dep = deployedBuild(r);
	const title = idn?.title ?? dep.title;
	if (!title) return null;
	const author = idn?.author ?? dep.author;
	const you = isViewer(author);
	const person = personOf(author);
	return { title, ref: idn?.pr ? `#${idn.pr}` : undefined, person: you ? 'you' : person ?? undefined, you, src: you || !person ? null : avatarSrc(person) ?? null };
}

/** the failure banner's meta line (Since · build), one fact each; null parts are not printed. The place is the title's own ("failed in prod · eu-west"), never a second chip. */
export type BannerMeta = { since: string | null; /** the instant `since` counts from: the banner ages it against the live clock (`agoOf`), the same call the rollout Overview's banner makes */ sinceAt?: string | null; build: string | null };
export type BannerModel = { /** the Overview banner's own evidence (observation figure, check line + class glyph, "n health checks failing" / "Recovered at 14:05", Details); null without observations */ evidence?: BannerEvidence | null; row: TRow; title: string; check: { name: string; message: string; cls?: string } | null; line: string | null; change: ChangeLine | null; openHref: string; rollbackHref: string | null; recovered?: boolean; meta: BannerMeta };
export type AttentionItem = { key: string; row: TRow; model: AttentionModel; app: string; href: string; rollbackHref: string | null; openHref: string; yours: boolean };
/** a list row's ONE in-place action (ship lane 2026-11-30: a failing row other than the banner's lead offers its Roll back quietly, the banner holds the page's one primary) */
export type RowAct = { key: 'rollback' | 'retry'; label: string; href: string | null; /** another controller owns the wanted version: drawn, disabled, with this reason */ title?: string };
export type StrandRow = { key: string; row: TRow; app: string; href: string; tier: string; place: string | null; mark: MarkState; nodes: MiniNode[]; /** the state word / cause, typed (`CauseText` draws a promotion label by kind); `causeText(lead)` is its plain form */ lead: Cause; rest: string; age: string; yours: boolean; /** a failing row: the failed check's name, printed in the code face before `rest` */ check?: string | null; /** a failing row's quiet action */ act?: RowAct | null; /** r5: the change(s) this row moves (lead title, count, the list behind the disclosure) */ change?: RowChanges; /** r5: the state's own detail once the change title has its own column (`rest` without the title) */ detail?: string };
export type RestRow = { key: string; /** the place the controller rolled back: its quiet row draws the rollback badge, not just two green strand dots */ rolledBack?: boolean; app: string; href: string; place: string; rep: boolean; /** the place's step strand (same path as the active rows'), so every row of the list draws its dots */ nodes?: MiniNode[]; sentence: string; code: string; age: string; tier: string; /** the quiet row prints the build code before the sentence (Changes' At rest) */ codeFirst?: boolean; /** r42 atoms (opt-in, /design/atoms): the landed change's lead bar */ lead?: { hops: import('$lib/components/atoms/LeadBar.svelte').Hop[]; origin?: number; scale: number; total: string } | null };
export type GroupKey = 'failing' | 'moving' | 'waiting' | 'held';
/** "Also failing": the banner above states the lead failure, so the list's failing group holds the OTHERS and says so */
export const GROUP_WORD: Record<GroupKey, string> = { failing: 'Also failing', moving: 'In flight', waiting: 'Waiting', held: 'Held' };

export type RolloutsPage = {
	banner: BannerModel | null;
	attention: AttentionItem[];
	/** live failures  */
	failing: number; recovered: number; toApprove: number;
	groups: { key: GroupKey; word: string; rows: StrandRow[] }[];
	rest: RestRow[]; restApps: number;
	counts: { moving: number; waiting: number; held: number; rest: number; /** rolloutsList only: the failing rows the list holds (the banner's lead is not one) */ failing?: number };
	empty: boolean;
};

/** a rollout's own steps as strand nodes; a gated rollout gets its GATE as the frontier node (held / approval; to-do while it still checks its own deploy) */
export function strandOf(r: TRow, hs: HomeState): MiniNode[] {
	const nodes = nodesOfSteps(r.steps, r.state, false, markRecoveredOf(r));
	if (r.state === 'held-by-rule' || r.state === 'awaiting-approval') {
		const g = gateName(r, hs);
		nodes.push({ state: r.stillChecking ? 'pending' : r.state === 'awaiting-approval' ? 'approval' : 'held', step: g ? gateLabelText(g.label) : (r.state === 'awaiting-approval' ? 'Approval' : 'Gate') });
	}
	return nodes;
}

const sinceDesc = (a: { since?: string | null }, b: { since?: string | null }) => newestFirst(a.since, b.since);

/** [state word, what the strand cannot draw]. Never "step N of M". */
/** `clockInSentence: false` — the row has an age slot (the aligned column) that already prints the wait's clock, so the sentence does not say "for 5h" a second time (QA2 #8). */
/** the plain-text form of `sentenceParts`: what tests, titles and any sink that cannot draw read */
export function sentenceOf(r: TRow, hs: HomeState, o: { clockInSentence?: boolean } = {}): [string, string] {
	const [lead, rest] = sentenceParts(r, hs, o);
	return [causeText(lead), rest];
}
/** the row's sentence with its lead typed: a promotion hold keeps its `GateLabel`, so the row draws » [STAGING] instead of printing "Held by Promotion from staging" */
export function sentenceParts(r: TRow, hs: HomeState, o: { clockInSentence?: boolean } = {}): [Cause, string] {
	/* no releases: the row keeps its own state word and detail; the label only takes the currency slot, appended after the detail */
	if (r.noReleases && r.group !== 'failed') {
		const [lead, rest] = sentenceParts({ ...r, noReleases: null }, hs, o);
		return [lead, [rest, r.noReleases.label].filter(Boolean).join(' · ')];
	}
	if (r.group === 'approval') {
		return [[approvalWord(!!r.needsYou && !r.stillChecking)], r.stillChecking ? 'check still running' : o.clockInSentence === false ? '' : `for ${ago(waitClock(r, hs))}`];
	}
	if (r.group === 'held') {
		const g = gateName(r, hs);
		return [joinCause(placeCause(r.href, r.app, r.key, hs) ?? holdWordParts(r, hs) ?? (g ? ['Held by ', labelPart(g.label)] : r.word), (() => { const o = heldCauses(hs).find((h) => h.window?.opens && h.rows.some((x) => x.key === r.key))?.window?.opens; return o ? ` · ${o}` : ''; })(), r.alsoApproval ? ` · also needs ${r.alsoApproval.yours ? 'your ' : ''}approval` : ''), g?.sentence ?? ''];
	}
	const title = buildIdentity(buildOf(r), r.href)?.title ?? deployedBuild(r).title ?? '';
	if (r.state === 'deploying') {
		const cur = r.steps.find((s) => s.state === 'active');
		const stage = cur && /^Stage/.test(cur.name) ? cur.name : '';
		return [[r.paused ? 'Paused' : 'Deploying'], [stage, title].filter(Boolean).join(' · ')];
	}
	return [[r.paused ? 'Paused' : 'Checking'], title];
}

export function strandRow(r: TRow, hs: HomeState): StrandRow {
	const [lead, rest] = sentenceParts(r, hs, { clockInSentence: false });
	const gated = r.group === 'approval' || r.group === 'held';
	const change = rowChanges(r);
	/* the title now has its own column: the state's detail keeps only what the title does not say ("Stage 3", the hold window) */
	const detail = rest.split(' · ').filter((x) => x && x !== change.title).join(' · ');
	return { key: r.key, row: r, app: r.app, href: r.href, tier: r.tier, place: chipPlace(r), mark: markOf(r), nodes: strandOf(r, hs), lead, rest, age: ago(gated && !r.stillChecking ? waitClock(r, hs) : r.since), yours: r.group === 'approval' && !!r.needsYou && !r.stillChecking, change, detail };
}

/** ONE region count for an approval everywhere ("5 of 6 regions", "6 regions" when all): the prod regions that wait, of the app's prod regions */
function waitScopeOf(app: string, hs: HomeState): string | null {
	const sts = regionStates(app, hs);
	const k = sts.filter((x) => x.ink === 'waiting').length;
	return sts.length > 1 && k ? (k === sts.length ? `${k} regions` : `${k} of ${sts.length} regions`) : null;
}
/** the meta line of a failure banner from its row: how long it has failed, the failing build */
export function bannerMeta(r: TRow | null | undefined): BannerMeta {
	if (!r) return { since: null, build: null };
	return { since: r.since ? ago(r.since) : null, sinceAt: r.since ?? null, build: r.version ?? null };
}
/** a check of this failed row fails right now (its title says "failing"); with every check recovered, or a deploy failure, it says "failed". One rule for the /rollouts and /changes banners. */
export const failingNowOf = (lead: TRow | null | undefined): boolean => !!lead?.failure?.pool?.some((c) => c.verdict === 'failing');
/** the failure banner of a lead failing row (AlertPanel shape; the change line = the build's own PR identity) */
export function bannerOf(lead: TRow): BannerModel {
	const a = rowAction(lead);
	const pool = lead.failure?.pool ?? null;
	/* `meta.since` is the age of the failure; FailureBanner prints it on the health line ("2 health checks failing, 1 pending · 12m ago"), as on the rollout Overview's banner; the meta line keeps only the build */
	const checksSince = pool ? checksFailingSince(pool) : null;
	const since = checksSince ?? lead.since ?? null;
	const evidence = pool ? bannerEvidence(pool, lead.failure?.pendingN ?? 0, null) : null;
	const failingNow = failingNowOf(lead);
	const meta = bannerMeta(lead);
	return { evidence, row: lead, title: failedBannerTitle(lead.app, lead.tier, chipPlace(lead), failingNow), check: lead.failure?.check ? { name: lead.failure.check, message: lead.failure.message ?? '', cls: lead.failure.cls } : null, line: lead.failure?.line ?? null, change: changeLineOf(lead), meta: { ...meta, since: since ? ago(since) : null, sinceAt: since }, openHref: lead.href, rollbackHref: a?.kind === 'rollback' ? actionHref(a) : null, recovered: !!lead.failure?.recovered };
}
export function attentionItem(r: TRow, hs: HomeState): AttentionItem {
	const failed = r.group === 'failed';
	const a = rowAction(r);
	const hrefRollback = a?.kind === 'rollback' ? actionHref(a) : null;
	/* the region meter draws on every approval card: the same regions Home's card counts; its figure says "5 of 6", so the chip drops the scope */
	const regions = !failed && r.tier === 'prod' ? regionStates(r.app, hs) : null;
	const counted = !!approvalLead(regions);
	const model = attentionModel({
		state: failed ? 'failed' : 'approval',
		age: failed ? ago(r.failure?.since ?? r.since) : ago(waitClock(r, hs)),
		ageAt: failed ? (r.failure?.since ?? r.since ?? null) : null,
		tier: r.tier, place: counted ? '' : (!failed && r.tier === 'prod' && waitScopeOf(r.app, hs)) || chipPlace(r) || '',
		regions,
		check: failed ? { name: r.failure?.check ?? null, message: r.failure?.message ?? r.failure?.line ?? '' } : null,
		observations: failed ? r.failure?.observations ?? null : null,
		cls: failed ? r.failure?.cls : undefined,
		note: failed ? r.failure?.note ?? null : null,
		recovered: failed ? !!r.failure?.recovered : false,
		recoveredAt: failed ? r.failure?.recoveredAt ?? null : null,
		gateSentence: failed ? null : gateName(r, hs)?.sentence ?? null,
		title: r.app
	});
	return { key: r.key, row: r, model, app: r.app, href: r.href, rollbackHref: failed ? hrefRollback : null, openHref: r.href, yours: !failed };
}

/** a rest place's sentence: "Rolled back"; else its currency from the ONE behind count (a newer build held by a gate counts; one that failed or was rolled back does not): "N behind" (the Runs-in word) or "On the newest". Before the fleet answers, or while the lag is unknown, no currency is claimed: "Healthy". */
function restSentence(p: { state: string; href: string }, app: string, settled: boolean): string {
	if (p.state === 'rolled-back') return 'Rolled back';
	const n = placeBehind(p.href, app, settled);
	return n === null ? 'Healthy' : n > 0 ? `${n} behind` : 'On the newest';
}
/** the rows that have no section of their own on the page above: at rest = every place not covered by a row, healthy or rolled back */
function restRows(rows: TRow[], restApps: { app: string }[], hs: HomeState, settled: boolean): RestRow[] {
	const order: Record<string, number> = TIER_RANKS;
	const covered = (p: { href: string; label: string; tier: string }, app: string) =>
		rows.some((r) => r.href === p.href || (r.app === app && r.tier === p.tier && (r.regions.includes(p.label))));
	const out: (RestRow & { o: number })[] = [];
	for (const { app } of restApps) {
		for (const p of placesOf(hs, app)) {
			if (p.state !== 'healthy' && p.state !== 'rolled-back' && p.state !== 'superseded') continue;
			if (covered(p, app)) continue;
			const label = p.label.replace(/^prod-/, '');
			const place = !label || TIER_WORDS.has(label) || label === p.tier ? p.tier : `${p.tier} · ${label}`;
			const none = noReleasesAt(p.href);
			/* no releases: the health word and the running build stay; the label takes the currency slot ("2 behind" / "On the newest") */
			const sentence = none ? `${p.state === 'rolled-back' ? 'Rolled back' : 'Healthy'} · ${none.label}` : restSentence(p, app, settled);
			out.push({ key: p.href, app, href: p.href, place, rep: false, rolledBack: p.state === 'rolled-back', nodes: nodesOfSteps(stepsOf({ state: p.state, pipeline: p.pipeline ?? null }), p.state), sentence, code: p.version ?? '', age: ago(deployedBuild({ app, href: p.href, version: p.version ?? '' }).at), tier: p.tier, o: order[p.tier] ?? 9 });
		}
	}
	out.sort((a, b) => a.app.localeCompare(b.app) || a.o - b.o || a.place.localeCompare(b.place));
	let prev = '';
	return out.map(({ o: _o, ...x }) => { const rep = x.app === prev; prev = x.app; return { ...x, rep }; });
}

/** one derivation scope per page pass: compass / rollouts / places were rebuilt per caller (stress: ~900 ms each, 3x) */
export function rolloutsPage(hs: HomeState, o: { settled?: boolean } = {}): RolloutsPage {
	return inScope(() => rolloutsPageRaw(hs, o));
}
function rolloutsPageRaw(hs: HomeState, o: { settled?: boolean } = {}): RolloutsPage {
	const R = rollouts(hs);
	const rows = R.rows;
	const failedRows = byFailRank(rows.filter((r) => r.group === 'failed'));
	const lead = runwayRow(failedRows);
	const banner = lead ? bannerOf(lead) : null;
	const yours = rows.filter((r) => r.group === 'approval' && r.needsYou && !r.stillChecking);
	const attentionRows = [...failedRows, ...yours].filter((r) => r !== lead).sort((a, b) => attentionRank(a.group === 'failed' ? 'failed' : 'approval', !!a.failure?.recovered) - attentionRank(b.group === 'failed' ? 'failed' : 'approval', !!b.failure?.recovered));
	const inAttention = new Set([...failedRows, ...yours].map((r) => r.key));
	const strand = (g: (r: TRow) => boolean) => rows.filter((r) => !inAttention.has(r.key) && g(r)).sort(sinceDesc).map((r) => strandRow(r, hs));
	const moving = strand((r) => r.group === 'moving');
	const waiting = strand((r) => r.group === 'approval');
	/* a place only the pin holds is listed under Held as a held row of its own (cause "Held by the pin") and drawn nowhere else; every total below is its list's length */
	const pinPlaces = pinOnlyPlaces(R.c.m.apps as never, rows);
	const pinHrefs = new Set(pinPlaces.map((p) => p.href));
	const held = [...rows.filter((r) => !inAttention.has(r.key) && r.group === 'held'), ...pinPlaces.map((p) => pinRow(p, hs))].sort(sinceDesc).map((r) => {
		const sr = strandRow(r, hs);
		/* the pin outranks the rules (held-chip.ts): a pin-only place's whole cause is the pin */
		return pinHrefs.has(r.href) ? { ...sr, lead: [HELD_BY_PIN], rest: '', detail: '', age: ago(pinSinceOfHref(r.href)) } : sr;
	});
	const rest = restRows(rows, R.restAll ?? R.rest, hs, o.settled ?? true).filter((p) => !pinHrefs.has(p.href));
	const groups = ([['moving', moving], ['waiting', waiting], ['held', held]] as [GroupKey, StrandRow[]][]).filter(([, g]) => g.length).map(([key, g]) => ({ key, word: GROUP_WORD[key], rows: g }));
	return {
		banner, attention: attentionRows.map((r) => attentionItem(r, hs)), failing: failedRows.length, recovered: failedRows.filter((r) => r.failure?.recovered).length, toApprove: yours.length,
		groups, rest, restApps: new Set(rest.map((p) => p.app)).size,
		counts: { moving: moving.length, waiting: waiting.length, held: held.length, rest: rest.length },
		empty: !rows.length && !rest.length
	};
}

/** The Attention header's rollup. Its words are the cards' own: a failure whose checks recovered reads `Failed` on its card, so the rollup counts it as `failed`; `failing` is a check failing right now. */
export function attentionRollup(P: { failing: number; recovered: number; toApprove: number }): (string | { text: string; ink: 'danger' | 'held' })[] {
	return attentionRollupOf(P.failing, P.recovered, P.toApprove ? { text: `${P.toApprove} to approve`, ink: 'held' as const } : null);
}

/**
 * THE /rollouts LIST (ship lane, owner 2026-11-30: "/rollouts doesn't need attention cards"; no rail). The page is the banner, then ONE list:
 *   Also failing   the failing rollouts other than the banner's lead (attention rank), each with a quiet Roll back (Retry once its checks recovered)
 *   In flight · Waiting (the viewer's own approvals first) · Held · At rest, as `rolloutsPage` groups them.
 * The banner keeps the page's one primary Roll back; the lead is not repeated in the list (one fact, once).
 */
export function rolloutsList(hs: HomeState, o: { settled?: boolean } = {}): RolloutsPage {
	return inScope(() => rolloutsListRaw(hs, o));
}
function rolloutsListRaw(hs: HomeState, o: { settled?: boolean } = {}): RolloutsPage {
	const P = rolloutsPage(hs, o);
	const failing = P.attention.filter((a) => a.row.group === 'failed').map((a) => failingRow(a.row, hs));
	const yours = P.attention.filter((a) => a.row.group !== 'failed').map((a) => strandRow(a.row, hs));
	const by = new Map(P.groups.map((g) => [g.key, g.rows] as const));
	/* ONE RULE FOR ASKS (shared with Home's Needs you, `inbox`): a held place that also needs the viewer's approval is an ask, so it sits in Waiting with the
	   others; its lead keeps the hold as the cause ("Held by Business hours · also needs your approval"), the state word still comes from the model, not from here. */
	const askKeys = new Set(inbox(hs).items.map((i) => i.row.key));
	const heldAsks = (by.get('held') ?? []).filter((r) => askKeys.has(r.row.key) && !!r.row.alsoApproval).map((r) => ({ ...r, rest: '', detail: '' }));
	const heldAskKeys = new Set(heldAsks.map((r) => r.key));
	const waiting = [...yours, ...heldAsks, ...(by.get('waiting') ?? [])];
	/* a held row names what holds it; the release condition is the gate's detail (Gates tab), not repeated row after row here (AD ship r1: 5 of 7 rows said it) */
	const held = (by.get('held') ?? []).filter((r) => !heldAskKeys.has(r.key)).map((r) => ({ ...r, rest: '', detail: '' }));
	const groups = ([['failing', failing], ['moving', by.get('moving') ?? []], ['waiting', waiting], ['held', held]] as [GroupKey, StrandRow[]][])
		.filter(([, g]) => g.length).map(([key, g]) => ({ key, word: GROUP_WORD[key], rows: g }));
	return { ...P, attention: [], groups, counts: { ...P.counts, waiting: waiting.length, held: held.length, failing: failing.length } };
}
/** a failing rollout as a list row: "Failing" (or "Failed" once every check is OK again) · the check · its message, and its one quiet action */
export function failingRow(r: TRow, hs: HomeState): StrandRow {
	const sr = strandRow(r, hs);
	const recovered = !!r.failure?.recovered;
	const a = rowAction(r);
	const rb = a?.kind === 'rollback' ? actionHref(a) : null;
	const owned = rollbackOwnedReason(rb);
	const act: RowAct | null = recovered
		? { key: 'retry', label: 'Retry', href: retryActionHref(r.href) }
		: rb ? { key: 'rollback', label: 'Roll back', href: owned ? null : rb, ...(owned ? { title: owned } : {}) } : null;
	const msg = r.failure?.message || r.failure?.line || '';
	return { ...sr, lead: [recovered ? 'Failed' : 'Failing'], check: r.failure?.check ?? null, rest: msg, detail: msg, age: ago(r.failure?.since ?? r.since), act };
}
