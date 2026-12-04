/**
 * BANNER ANATOMY v2 (`?banner=v2`, Luka 2026-12-04). One pure map from what a banner is about to how it reads:
 *
 *   [kind glyph]  Generic title that names the KIND
 *                 Label [value] · Label [value] · Label value
 *
 * Luka on "Held by payments-svc in staging · 6h": "titles should probably be generic and then the relevant data should be
 * clearly separated from the title". So the title never carries a name (an app, an env, a person, a version): it says which
 * kind of thing happened ("Held by a dependency", "Waiting for approval"), and the glyph in the disc tells the kinds apart at
 * a glance. Every specific lives in `facts`: a muted label and a neutral value, drawn as a chip, an env badge, a version move
 * or plain ink (never coloured text, FILM-BAR §5a).
 *
 * The glyph is a KEY, not a component, so this file stays pure; `Banner.svelte` maps keys to the product's own icons
 * (`GateRecord.gateMark`'s table: share-nodes = a dependency, calendar = a window, person = an approval, shield = a check,
 * » = promotion order; undo = a rollback; the thin pause = paused; the lock = a pin).
 *
 * Scope: BANNERS only. Rows and lists keep "Held by <cause>" (`window-words.heldBy`).
 */

export type BannerKind =
	| 'deploy-failed'
	| 'refused'
	| 'check-failing'
	| 'check-failed'
	| 'warning-check-failed'
	| 'rolled-back'
	| 'rolling-back'
	| 'held-dependency'
	| 'held-window'
	| 'held-approval'
	| 'held-promotion'
	| 'held-check'
	| 'held-unknown'
	| 'pinned'
	| 'paused'
	| 'stuck'
	| 'checking'
	| 'recovered'
	| 'partial'
	| 'error';

export type BannerGlyph = 'failure' | 'check' | 'rollback' | 'dependency' | 'window' | 'approval' | 'promotion' | 'pause' | 'pin' | 'info' | 'success' | 'unknown';
export type BannerTone = 'critical' | 'warning' | 'held' | 'info' | 'success';

/** a fact's value: how it is drawn */
export type FactValue =
	| { as: 'chip'; text: string; mono?: boolean; href?: string }
	| { as: 'env'; tier: string; label?: string }
	| { as: 'move'; from: string; to: string }
	| { as: 'people'; names: string[] }
	| { as: 'text'; text: string; mono?: boolean };

export interface BannerFact {
	/** the muted label, one or two words ("Blocked by", "Where", "For") */
	label: string;
	values: FactValue[];
	/** drawn at desktop, dropped on a phone-width banner (the facts row stays two or three lines there) */
	minor?: boolean;
}

export interface BannerAnatomy {
	kind: BannerKind;
	title: string;
	glyph: BannerGlyph;
	tone: BannerTone;
	facts: BannerFact[];
}

/** what a call site knows; every field is optional, the kind decides which ones become facts */
export interface BannerInput {
	kind: BannerKind;
	/** the app, only on pages that list several apps (on the app's own page the header names it): the first fact */
	app?: string | null;
	/** the environment tier (dev / staging / prod) or a place label */
	env?: string | null;
	/** a region / cluster under the tier, when the tier has several */
	place?: string | null;
	/** what holds it: the upstream service of a dependency, the source env of a promotion */
	cause?: string | null;
	/** the version the cause must ship first ("~2.9.0"), drawn with the cause */
	needs?: string | null;
	/** a deploy window's published name */
	window?: string | null;
	/** when the window opens ("14:00", "in 2h") */
	opens?: string | null;
	/** people who can approve / who acted */
	people?: string[];
	/** the failing check */
	check?: string | null;
	/** the failing check's figure against its limit ("4.2% / 1%", "1/3 ready"): the fact "Measured" (failure kinds) */
	measured?: string | null;
	/** the check's short outcome when it has no figure ("1 test failed"): the fact "Result"; dropped when longer than a fact (Details keeps it) */
	result?: string | null;
	/** the version involved (failed, pinned) */
	version?: string | null;
	/** a rollback's move */
	from?: string | null;
	to?: string | null;
	/** how long it has been so ("6h") */
	age?: string | null;
	/** other gate kinds also holding it, as their kinds (a mixed hold) */
	also?: Array<'dependency' | 'window' | 'approval' | 'promotion' | 'check' | 'pin'>;
	/** consumers whose needs a rollback would break (failure kinds): the fact "Blocks rollback" */
	blocks?: string[];
	/** a count title for sets ("3 apps"), used by recovered / partial */
	count?: number;
	/** free short detail for partial / error ("Health checks"), never a sentence */
	subject?: string | null;
}

const TITLE: Record<BannerKind, string> = {
	'deploy-failed': 'Deploy failed',
	refused: 'Deploy refused',
	'check-failing': 'Health check failing',
	'check-failed': 'Health check failed',
	'warning-check-failed': 'Warning check failed',
	'rolled-back': 'Rolled back',
	'rolling-back': 'Rolling back',
	'held-dependency': 'Held by a dependency',
	'held-window': 'Waiting for the deploy window',
	'held-approval': 'Waiting for approval',
	'held-promotion': 'Waiting for promotion',
	'held-check': 'Held by a check',
	'held-unknown': 'Held for an unknown reason',
	pinned: 'Pinned',
	paused: 'Paused',
	stuck: 'Stuck',
	checking: 'Checking health',
	recovered: 'Healthy again',
	partial: 'Some data is missing',
	error: 'Could not load'
};

const GLYPH: Record<BannerKind, BannerGlyph> = {
	'deploy-failed': 'failure',
	refused: 'failure',
	'check-failing': 'check',
	'check-failed': 'check',
	'warning-check-failed': 'check',
	'rolled-back': 'rollback',
	'rolling-back': 'rollback',
	'held-dependency': 'dependency',
	'held-window': 'window',
	'held-approval': 'approval',
	'held-promotion': 'promotion',
	'held-check': 'check',
	'held-unknown': 'unknown',
	pinned: 'pin',
	paused: 'pause',
	stuck: 'failure',
	checking: 'info',
	recovered: 'success',
	partial: 'info',
	error: 'failure'
};

/** severity per kind, the #217 D2 rules: failures red, rollbacks and stuck amber, holds held-amber, the rest blue / green */
const TONE: Record<BannerKind, BannerTone> = {
	'deploy-failed': 'critical',
	refused: 'critical',
	'check-failing': 'critical',
	'check-failed': 'critical',
	'warning-check-failed': 'warning',
	'rolled-back': 'warning',
	'rolling-back': 'warning',
	'held-dependency': 'held',
	'held-window': 'held',
	'held-approval': 'held',
	'held-promotion': 'held',
	'held-check': 'held',
	'held-unknown': 'held',
	pinned: 'info',
	paused: 'held',
	stuck: 'warning',
	checking: 'info',
	recovered: 'success',
	partial: 'info',
	error: 'critical'
};

const KIND_WORD: Record<NonNullable<BannerInput['also']>[number], string> = {
	dependency: 'Dependency',
	window: 'Deploy window',
	approval: 'Approval',
	promotion: 'Promotion',
	check: 'Check',
	pin: 'Pin'
};

const has = (s?: string | null): s is string => typeof s === 'string' && s.trim().length > 0;

function where(i: BannerInput): BannerFact | null {
	if (!has(i.env)) return has(i.place) ? { label: 'Where', values: [{ as: 'text', text: i.place }] } : null;
	const values: FactValue[] = [{ as: 'env', tier: i.env }];
	if (has(i.place)) values.push({ as: 'text', text: i.place });
	return { label: 'Where', values };
}

function push(out: BannerFact[], f: BannerFact | null) {
	if (f && f.values.length > 0) out.push(f);
}

const fact = (label: string, v: FactValue | null | undefined): BannerFact | null => (v ? { label, values: [v] } : null);
const chip = (s?: string | null, mono = false): FactValue | null => (has(s) ? { as: 'chip', text: s, mono } : null);
const text = (s?: string | null, mono = false): FactValue | null => (has(s) ? { as: 'text', text: s, mono } : null);
const minor = (f: BannerFact | null): BannerFact | null => (f ? { ...f, minor: true } : null);
/** the check's evidence beside its name: the figure ("Measured 4.2% / 1%"), else a short outcome ("Result 1 test failed"); a long message stays behind Details */
const RESULT_MAX = 32;
function measuredFact(i: BannerInput): BannerFact | null {
	if (has(i.measured)) return fact('Measured', text(i.measured.trim()));
	const r = i.result?.trim();
	return r && r.length <= RESULT_MAX && !/\n/.test(r) ? fact('Result', text(r)) : null;
}
/** an age reads as a duration after its label ("Since 17m", "For 6h"): the trailing "ago" a caller's formatter adds is dropped */
const ageText = (s?: string | null): FactValue | null => text(s?.replace(/\s+ago$/, ''));

/** THE MAP: every banner kind → { title, glyph, tone, facts }. The title is constant per kind; the facts carry the specifics. */
export function bannerAnatomy(i: BannerInput): BannerAnatomy {
	const facts: BannerFact[] = [];
	const people = (i.people ?? []).filter(has);
	push(facts, fact('App', chip(i.app)));
	switch (i.kind) {
		case 'held-dependency':
			push(facts, typeof i.count === 'number' ? fact('Held', chip(`${i.count} rollout${i.count === 1 ? '' : 's'}`)) : null);
			push(facts, i.cause ? { label: 'Blocked by', values: [{ as: 'chip', text: i.cause }, ...(has(i.needs) ? [{ as: 'text', text: i.needs, mono: true } as FactValue] : [])] } : null);
			push(facts, where(i));
			push(facts, fact('For', ageText(i.age)));
			break;
		case 'held-window':
			push(facts, fact('Window', chip(i.window)));
			push(facts, where(i));
			push(facts, fact('Opens', text(i.opens)));
			break;
		case 'held-approval':
			push(facts, people.length ? { label: 'Needs', values: [{ as: 'people', names: people }] } : null);
			push(facts, where(i));
			push(facts, fact('For', ageText(i.age)));
			break;
		case 'held-promotion':
			push(facts, has(i.cause) ? { label: 'After', values: [{ as: 'env', tier: i.cause }] } : null);
			push(facts, where(i));
			push(facts, fact('For', ageText(i.age)));
			break;
		case 'held-check':
			push(facts, fact('Check', chip(i.check ?? i.cause)));
			push(facts, where(i));
			push(facts, fact('For', ageText(i.age)));
			break;
		case 'held-unknown':
			push(facts, where(i));
			push(facts, fact('For', ageText(i.age)));
			break;
		case 'deploy-failed':
		case 'refused':
			push(facts, fact('Version', chip(i.version, true)));
			push(facts, where(i));
			push(facts, fact('Since', ageText(i.age)));
			break;
		case 'check-failing':
		case 'check-failed':
		case 'warning-check-failed':
			push(facts, fact('Check', chip(i.check)));
			push(facts, measuredFact(i));
			push(facts, where(i));
			push(facts, minor(fact('Version', chip(i.version, true))));
			push(facts, fact('Since', ageText(i.age)));
			break;
		case 'rolled-back':
		case 'rolling-back':
			push(facts, has(i.from) && has(i.to) ? { label: 'Version', values: [{ as: 'move', from: i.from, to: i.to }] } : fact('Version', chip(i.to ?? i.version, true)));
			push(facts, fact('Cause', chip(i.check ?? i.cause)));
			push(facts, where(i));
			break;
		case 'pinned':
			push(facts, fact('Version', chip(i.version, true)));
			push(facts, where(i));
			push(facts, people.length ? { label: 'By', values: [{ as: 'people', names: people }] } : null);
			break;
		case 'paused':
			push(facts, where(i));
			push(facts, people.length ? { label: 'By', values: [{ as: 'people', names: people }] } : null);
			push(facts, fact('For', ageText(i.age)));
			break;
		case 'stuck':
			push(facts, fact('Version', chip(i.version, true)));
			push(facts, where(i));
			push(facts, fact('For', ageText(i.age)));
			break;
		case 'checking':
			push(facts, fact('Check', chip(i.check)));
			push(facts, where(i));
			push(facts, fact('Version', chip(i.version, true)));
			break;
		case 'recovered':
			push(facts, fact('Check', chip(i.check)));
			push(facts, where(i));
			push(facts, fact('After', ageText(i.age)));
			break;
		case 'partial':
		case 'error':
			push(facts, fact('Missing', text(i.subject)));
			break;
	}
	const blocks = (i.blocks ?? []).filter(has);
	if (blocks.length && (i.kind === 'deploy-failed' || i.kind === 'check-failing' || i.kind === 'check-failed' || i.kind === 'warning-check-failed')) facts.push({ label: 'Blocks rollback', values: blocks.map((b) => ({ as: 'chip', text: b }) as FactValue) });
	const also = [...new Set(i.also ?? [])];
	if (also.length) facts.push({ label: 'Also', values: also.map((k) => ({ as: 'text', text: KIND_WORD[k] }) as FactValue) });
	return { kind: i.kind, title: TITLE[i.kind], glyph: GLYPH[i.kind], tone: TONE[i.kind], facts };
}

/** every kind, for tests and the review gallery */
export const BANNER_KINDS = Object.keys(TITLE) as BannerKind[];

/** a hold's gate kind → the banner kind (approval outranks: it is the one a person can lift; then window, dependency, promotion, check) */
export function heldKind(kinds: Array<'dependency' | 'window' | 'approval' | 'promotion' | 'check' | 'pin' | 'unknown'>): { kind: BannerKind; also: NonNullable<BannerInput['also']> } {
	const order = ['approval', 'window', 'dependency', 'promotion', 'check'] as const;
	const set = new Set(kinds);
	const lead = order.find((k) => set.has(k));
	/* a pin leads only when nothing else holds; otherwise it is listed under Also */
	if (!lead) return set.has('pin') ? { kind: 'pinned', also: [] } : { kind: 'held-unknown', also: [] };
	return { kind: `held-${lead}` as BannerKind, also: [...order.filter((k) => k !== lead && set.has(k)), ...(set.has('pin') ? (['pin'] as const) : [])] };
}

/** plain-text form of the facts row, for aria and tests ("Blocked by payments-svc · Where staging · For 6h") */
export function factsText(facts: BannerFact[]): string {
	const v = (x: FactValue) => (x.as === 'env' ? (x.label ?? x.tier) : x.as === 'move' ? `${x.from} → ${x.to}` : x.as === 'people' ? x.names.join(', ') : x.text);
	return facts.map((f) => `${f.label} ${f.values.map(v).join(' ')}`).join(' · ');
}
