/**
 * change-page-why (`?opt=why`, 2026-12-03): the view-model of "Where it runs", the change page's focal card, and of its "Journey" milestones.
 * The why: a developer asks "where is my change now, and what holds it?", the on-call engineer "where else does it run, was it rolled back?"
 * (.work/review/film-restyle/CHANGE-PAGE-WHY.md). Both are about the change as ONE object across every app and place it touches.
 *
 * ONE MODEL: every place comes from `classified` (the page's place classification, shared with the strip, the banner and /changes); the state
 * word of a place is app-state-word.ts's (`STATE_WORD`), with the product's own failed / approval words; held places are `heldPlacesOf`'s list.
 * Nothing here invents a fact.
 *
 * VOLUME (FILM-BAR §5c): the card is bounded whatever the change touches: a tier whose places all run the change and rest folds to one row past
 * FOLD_TIER places; with more than FULL_APPS apps an app at rest folds to its header; past MAX_APPS apps the rest are one "N more apps" row.
 */
import { classified, heldPlacesOf, firstBuildOf, howFacts, spineOf, type Place } from './detail-model';
import { historyOfChange, rolledBackAt, ago, type TChange, type HomeState, type TierKey } from '../data';
import { STATE_WORD, worstKey, type StateKey } from '$lib/view-models/app-state-word';
import { failedWord, approvalWord } from '../state-words';
import { holdWord } from '../rollout-view';
import { tierRank } from '$lib/view-models/sites-waves';
import { findRolloutByPath } from '$lib/rollout-identity';
import { source } from '$lib/components/home/sketch/home-data';
import { autoRollbackView, triggerSentence } from '$lib/view-models/auto-rollback';
import { getDisplayVersion } from '$lib/utils';

/**
 * The rollback a ROLLED BACK place shows, as the rollout tab's own banner draws it (Q1L, signed 2026-11-27): "Rolled back automatically",
 * the move `{failed} → {target}` and the trigger line. null when the controller's AutoRollback view names no rollback (a person rolled back:
 * the title is then just "Rolled back").
 */
export function rollbackOf(href: string): { auto: boolean; from: string | null; to: string | null; line: string | null } {
	const r = findRolloutByPath(source().rollouts as never[], href) as never;
	const v = autoRollbackView(r);
	if (v?.state !== 'rolled-back') return { auto: false, from: null, to: null, line: null };
	return { auto: true, from: getDisplayVersion(v.failed.version as never), to: v.target, line: triggerSentence(v.triggers) || null };
}

/** the one mark of a place row: StatusMark states, plus `back` (the rollback banner's undo glyph), `held` (HeldGlyph), `rest` (the film's 5px filled dot) and `none` (the hollow ring: not reached) */
export type WhereMark = 'back' | 'failed' | 'approval' | 'held' | 'deploying' | 'checking' | 'paused' | 'rest' | 'none';
export type WhereRow = {
	key: string;
	href: string | null;
	tier: TierKey;
	/** the place's own label (whereWords' input) */
	label: string;
	/** the env chip's label as the tabs print it ("dev", "prod-us-east-1") */
	chip: string;
	/** a folded tier: "12 regions" beside the chip (the chip then says only the tier) */
	count: string | null;
	mark: WhereMark;
	recovered: boolean;
	yours: boolean;
	state: StateKey | 'none';
	/** ONE neutral word: Deployed, Checking, Held, Waiting, Failing, Rolled back, Not reached */
	word: string;
	/** the cause beside a hold ("Held by payments-svc"), subtle ink, never a second line */
	note: string | null;
	age: string;
};
export type WhereApp = { app: string; build: string | null; state: StateKey | 'none'; /** "2 of 3 places" (running the change), neutral */ rollup: string; rows: WhereRow[]; folded: boolean };
export type Where = { apps: WhereApp[]; more: number; /** the card's rollup: "6 of 8 places" or, multi-app, "2 of 4 apps in prod" */ rollup: string; key: StateKey | null };

export const FOLD_TIER = 3;
export const FULL_APPS = 3;
export const MAX_APPS = 8;

const chipOf = (tier: TierKey, label: string): string => (tier === 'prod' && label && label !== 'production' && label !== 'default' && !label.startsWith('prod-') ? `prod-${label}` : tier === 'prod' ? 'prod' : label || tier);

/** a place the change failed on and the controller rolled back: its current build no longer carries the change */
function rolledBackHere(c: TChange, scenario: HomeState, p: Place): boolean {
	if (p.kind !== 'unaffected' || !rolledBackAt(p.href)) return false;
	return historyOfChange(c, scenario).some((h) => h.href === p.href && h.outcome === 'Failed');
}

function rowOf(c: TChange, scenario: HomeState, p: Place): WhereRow {
	const base = { key: p.href, href: p.href, tier: p.tier, label: p.label, chip: chipOf(p.tier, p.label), count: null, recovered: false, yours: false, note: null as string | null, age: ago(p.at) };
	if (p.kind === 'failed' || p.newerFails) {
		const rec = !!(p.row ?? p.tabRow)?.failure?.recovered;
		return { ...base, mark: 'failed', recovered: rec, state: 'failed', word: failedWord(rec), note: p.newerFails ? 'newer build' : null };
	}
	if (p.kind === 'waiting') {
		/* the word is the state ("Held"); the cause is its subject only ("payments-svc"), never "Held · Held by payments-svc" */
		if (p.group === 'held') return { ...base, mark: 'held', state: 'held', word: STATE_WORD.held, note: (p.row ? holdWord(p.row, scenario) : null)?.replace(/^Held by\s+/i, 'by ') ?? null };
		const yours = !!p.row?.needsYou;
		return { ...base, mark: 'approval', yours, state: 'approval', word: approvalWord(yours) };
	}
	if (p.kind === 'running') {
		if (p.row?.state === 'checking') return p.row.paused ? { ...base, mark: 'paused', state: 'paused', word: STATE_WORD.paused } : { ...base, mark: 'checking', state: 'checking', word: STATE_WORD.checking };
		if (p.row?.state === 'deploying') return { ...base, mark: 'deploying', state: 'deploying', word: STATE_WORD.deploying };
		return { ...base, mark: 'rest', state: 'rest', word: 'Deployed' };
	}
	if (rolledBackHere(c, scenario, p)) return { ...base, mark: 'back', state: 'rolledBack', word: STATE_WORD.rolledBack };
	return { ...base, mark: 'none', state: 'none', word: 'Not reached', age: '' };
}

const keyOf = (rows: WhereRow[]): StateKey | 'none' => {
	const ks = rows.map((r) => r.state).filter((s): s is StateKey => s !== 'none');
	return ks.length ? worstKey(ks) : 'none';
};

/** a tier whose places all rest (or are all not reached yet) folds into one row past FOLD_TIER places ("PROD · 12 regions · Deployed") */
function foldTiers(rows: WhereRow[]): WhereRow[] {
	const out: WhereRow[] = [];
	const tiers = [...new Set(rows.map((r) => r.tier))];
	for (const t of tiers) {
		const of = rows.filter((r) => r.tier === t);
		let rest = of;
		for (const st of ['rest', 'none'] as const) {
			const same = rest.filter((r) => r.state === st);
			if (same.length > FOLD_TIER) {
				rest = rest.filter((r) => r.state !== st);
				rest.push({ ...same[0], key: `fold|${t}|${st}`, href: null, chip: t, count: `${same.length} ${t === 'prod' ? 'regions' : 'places'}`, age: '' });
			}
		}
		out.push(...rest);
	}
	return out;
}

export function whereOf(c: TChange, scenario: HomeState): Where {
	const { places, unaffected } = classified(c, scenario);
	const all = [...places, ...unaffected];
	const apps: WhereApp[] = [...new Set([...c.apps, ...all.map((p) => p.app)])].filter((a) => all.some((p) => p.app === a)).map((app) => {
		const mine = all.filter((p) => p.app === app).sort((a, b) => tierRank(a.tier, 0) - tierRank(b.tier, 0) || a.label.localeCompare(b.label));
		const rows = mine.map((p) => rowOf(c, scenario, p));
		const running = mine.filter((p) => p.kind === 'running').length;
		return { app, build: firstBuildOf(c, scenario, app) ?? mine.find((p) => p.kind !== 'unaffected')?.build ?? null, state: keyOf(rows), rollup: `${running} of ${mine.length} place${mine.length === 1 ? '' : 's'}`, rows: foldTiers(rows), folded: false };
	});
	/* the apps that need a look first (the product's one severity order), then by name */
	const RANK: Record<string, number> = { failed: 0, stuck: 1, approval: 2, held: 3, deploying: 4, paused: 5, checking: 6, rolledBack: 7, rest: 8, none: 9 };
	if (apps.length > 1) apps.sort((a, b) => RANK[a.state] - RANK[b.state] || a.app.localeCompare(b.app));
	/* rolled back outranks a rest app but is not worse than anything moving: the change's key reads the same order as app-state-word */
	if (apps.length > FULL_APPS) for (const a of apps) if (a.rows.every((r) => r.state === 'rest')) a.folded = true;
	const shown = apps.slice(0, MAX_APPS);
	const ks = apps.map((a) => a.state).filter((s): s is StateKey => s !== 'none');
	const prodApps = apps.filter((a) => a.rows.some((r) => r.tier === 'prod'));
	const inProd = prodApps.filter((a) => a.rows.filter((r) => r.tier === 'prod').every((r) => r.state === 'rest' || r.state === 'checking' || r.state === 'deploying' || r.state === 'paused')).length;
	const runN = places.filter((p) => p.kind === 'running').length;
	const rollup = apps.length > 1 && prodApps.length ? `${inProd} of ${prodApps.length} apps in prod` : `${runN} of ${all.length} place${all.length === 1 ? '' : 's'}`;
	return { apps: shown, more: apps.length - shown.length, rollup, key: ks.length ? worstKey(ks) : null };
}

/* ═══ Journey: four fixed milestones (merged, built, first deploy, production), the same size for 3 deploys or 300 ═══ */
export type Milestone = { key: 'merged' | 'built' | 'first' | 'prod'; name: string; /** done | the blocker's mark | pending */ mark: 'done' | 'failed' | 'held' | 'checking' | 'deploying' | 'pending'; /** a short fact beside the name: "4.45.0-45", "dev", "3 of 5 regions" */ fact: string | null; factMono: boolean; /** the right track: "6h ago" for the merge, "+4h 30m" since merge for the rest */ time: string | null };

export function journeyOf(c: TChange, scenario: HomeState): Milestone[] {
	const { places, all } = classified(c, scenario);
	const events = spineOf(c, scenario, places);
	const how = howFacts(c, places, all, events);
	const merged = c.prNumber != null ? 'Merged' : 'Committed';
	const rel = events.filter((e) => e.kind === 'released').sort((a, b) => Date.parse(a.at ?? '') - Date.parse(b.at ?? ''))[0] ?? null;
	const sinceMerge = (iso: string | null | undefined) => {
		if (!iso || !c.mergedAt) return null;
		const ms = Math.max(0, Date.parse(iso) - Date.parse(c.mergedAt));
		const m = Math.round(ms / 60_000);
		return m >= 1440 ? `+${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h` : m >= 60 ? `+${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `+${m}m`;
	};
	const builds = [...new Set([...c.apps.map((a) => firstBuildOf(c, scenario, a)), ...places.filter((p) => p.kind === 'waiting').map((p) => p.build)].filter((b): b is string => !!b))];
	const firstRun = [...places].filter((p) => p.kind === 'running' || p.kind === 'failed').sort((a, b) => Date.parse(a.since ?? '') - Date.parse(b.since ?? ''))[0] ?? null;
	/* production: the change's prod places (every app), worst first */
	const prod = [...places, ...classified(c, scenario).unaffected].filter((p) => p.tier === 'prod');
	const prodRun = prod.filter((p) => p.kind === 'running' && !p.newerFails);
	const prodFail = prod.filter((p) => p.kind === 'failed' || p.newerFails);
	const prodHeld = heldPlacesOf(prod);
	const prodWait = prod.filter((p) => p.kind === 'waiting');
	const prodBack = prod.filter((p) => rolledBackHere(c, scenario, p));
	const moving = prodRun.filter((p) => p.row?.state === 'checking' || p.row?.state === 'deploying');
	const unit = prod.length === 1 ? null : `${prodRun.length} of ${prod.length} ${c.apps.length > 1 ? 'places' : 'regions'}`;
	let pm: Milestone['mark'] = 'pending';
	let pfact: string | null = null;
	if (prodFail.length) { pm = 'failed'; pfact = unit ? `${unit} · ${prodFail.length} ${failedWord(prodFail.every((p) => !!(p.row ?? p.tabRow)?.failure?.recovered)).toLowerCase()}` : failedWord(prodFail.every((p) => !!(p.row ?? p.tabRow)?.failure?.recovered)); }
	else if (prodBack.length) { pm = 'failed'; pfact = unit ? `${unit} · ${prodBack.length} rolled back` : STATE_WORD.rolledBack; }
	else if (prodHeld.length || prodWait.length) { pm = 'held'; pfact = unit ? `${unit} · ${prodWait.length} ${prodHeld.length === prodWait.length ? 'held' : 'waiting'}` : prodHeld.length ? STATE_WORD.held : STATE_WORD.approval; }
	else if (moving.length) { pm = moving.some((p) => p.row?.state === 'deploying') ? 'deploying' : 'checking'; pfact = unit ?? (pm === 'deploying' ? STATE_WORD.deploying : STATE_WORD.checking); }
	else if (prodRun.length && prodRun.length === prod.length) { pm = 'done'; pfact = unit ? `All ${prod.length} ${c.apps.length > 1 ? 'places' : 'regions'}` : null; }
	else if (prodRun.length) { pm = 'checking'; pfact = unit; }
	else if (!prod.length) { pfact = 'No prod place'; }
	const prodAt = events.find((e) => e.reachedProd)?.reachedProd ?? prodRun.map((p) => p.since).filter(Boolean).sort()[0] ?? null;
	const prodTime = prodRun.length && prodAt ? ago(prodAt) : null;
	void how; void sinceMerge;
	return [
		{ key: 'merged', name: merged, mark: 'done', fact: null, factMono: false, time: ago(c.mergedAt) },
		{ key: 'built', name: 'Built', mark: rel || builds.length ? 'done' : 'pending', /* the build id is Where it runs' app row (one fact, once); only a count of several is new here */ fact: builds.length > 1 ? `${builds.length} builds` : null, factMono: false, time: rel?.at ? ago(rel.at) : null },
		{ key: 'first', name: 'First deploy', mark: firstRun ? 'done' : 'pending', fact: firstRun ? chipOf(firstRun.tier, firstRun.label) : null, factMono: false, time: firstRun?.since ? ago(firstRun.since) : null },
		{ key: 'prod', name: 'Production', mark: pm, fact: pfact, factMono: false, time: prodTime }
	];
}
