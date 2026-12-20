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
	| 'auto-rolled-back'
	| 'rolling-back'
	| 'held-dependency'
	| 'held-window'
	| 'held-cooldown'
	| 'held-approval'
	| 'held-promotion'
	| 'held-check'
	| 'held-unknown'
	| 'held-gates'
	| 'pinned'
	| 'paused'
	| 'stuck'
	| 'checking'
	| 'recovered'
	| 'partial'
	| 'error';

export type BannerGlyph = 'failure' | 'refused' | 'health' | 'check' | 'rollback' | 'dependency' | 'window' | 'approval' | 'promotion' | 'pause' | 'pin' | 'info' | 'success' | 'unknown';
export type BannerTone = 'critical' | 'warning' | 'held' | 'info' | 'success';

/** a fact's value: how it is drawn */
export type FactValue =
	| { as: 'chip'; text: string; mono?: boolean; href?: string; /** a name drawn as plain ink (the film's unboxed cause), not a box */ plain?: boolean }
	| { as: 'env'; tier: string; label?: string }
	| { as: 'move'; from: string; to: string }
	| { as: 'people'; names: string[] }
	/** one gate of a multi-gate hold: its name and its state in words ("Approval" / "needs 1"), drawn as one boxed chip */
	| { as: 'gate'; kind: GateKind; name: string; state: string }
	| { as: 'text'; text: string; mono?: boolean };

export interface BannerFact {
	/** the muted label, one or two words ("Depends on", "Where", "For") */
	label: string;
	values: FactValue[];
	/** the overflow of a multi-gate hold ("2 more gates") or a pin beside one gate: a quiet chip in words, never a bare "+N" */
	more?: boolean;
	/** drawn at desktop only: below 640 the token would wrap onto a row of its own (AD r2 D8, refused "1h") */
	phoneOff?: boolean;
}

export interface BannerAnatomy {
	kind: BannerKind;
	title: string;
	glyph: BannerGlyph;
	tone: BannerTone;
	facts: BannerFact[];
}

/** one gate of a multi-gate hold */
export type GateKind = 'dependency' | 'window' | 'cooldown' | 'approval' | 'promotion' | 'check' | 'pin' | 'unknown';
export interface GateChip {
	/** the gate's kind: the banner draws its GateRecord mark before the name */
	kind: GateKind;
	name: string;
	state: string;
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
	/** a gate's own live hold reason, as its controller wrote it (a cooldown: "0.10.2 is 1 day old; ...") */
	reason?: string | null;
	/** people who can approve / who acted */
	people?: string[];
	/** how many approvals a held-approval banner waits for ("needs 1 approval"), when nothing names who may give them */
	approvals?: number;
	/** the build that waits (newest candidate, display form), for a hold on a page that does not otherwise name it */
	waiting?: string | null;
	/** the failing check */
	check?: string | null;
	/** a short state token beside the check ("not rolled back"); the why is the Details line */
	note?: string | null;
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
	/** a pin beside the one gate that leads (the only "other hold" a single-gate banner names); 2+ gates are `gates` */
	also?: Array<'dependency' | 'window' | 'cooldown' | 'approval' | 'promotion' | 'check' | 'pin'>;
	/** 2+ gates holding it, each with its state in words: the banner is then "Held by N gates" (kind `held-gates`), one chip per gate */
	gates?: GateChip[];
	/** consumers whose needs a rollback would break (failure kinds): kept for callers; the terse banner leaves it to Details */
	blocks?: string[];
	/** an aggregate dependency hold: how many rollouts the named cause frees ("frees 7") */
	frees?: number;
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
	'auto-rolled-back': 'Rolled back automatically',
	'rolling-back': 'Rolling back',
	'held-dependency': 'Held by a dependency',
	'held-window': 'Deploy window closed',
	'held-cooldown': 'Waiting for cooldown',
	'held-approval': 'Waiting for approval',
	'held-promotion': 'Waiting for promotion',
	'held-check': 'Held by a check',
	'held-unknown': 'Held for an unknown reason',
	'held-gates': 'Held by gates',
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
	refused: 'refused',
	'check-failing': 'health',
	'check-failed': 'health',
	'warning-check-failed': 'health',
	'rolled-back': 'rollback',
	'auto-rolled-back': 'rollback',
	'rolling-back': 'rollback',
	'held-dependency': 'dependency',
	'held-window': 'window',
	'held-cooldown': 'window',
	'held-approval': 'approval',
	'held-promotion': 'promotion',
	'held-check': 'check',
	'held-unknown': 'unknown',
	'held-gates': 'pause',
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
	'auto-rolled-back': 'warning',
	'rolling-back': 'warning',
	'held-dependency': 'held',
	'held-window': 'held',
	'held-cooldown': 'held',
	'held-approval': 'held',
	'held-promotion': 'held',
	'held-check': 'held',
	'held-unknown': 'held',
	'held-gates': 'held',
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
	cooldown: 'Cooldown',
	approval: 'Approval',
	promotion: 'Promotion',
	check: 'Check',
	pin: 'Pin'
};

/** a pin beside the one gate that leads, in one word ("Pinned"); 2+ gates never come here, they are `held-gates` */
export function alsoWords(also: NonNullable<BannerInput['also']>): string {
	return also.length === 1 && also[0] === 'pin' ? 'Pinned' : `${also.length} more gate${also.length === 1 ? '' : 's'}`;
}

/** what one gate of a multi-gate hold needs to say its state: only the fields of its own kind are read */
export interface GateFacts {
	kind: GateKind;
	/** the gate's own name (a window's published name, a check's name, a dependency's provider) */
	name?: string | null;
	/** window: when it opens, already formatted in the display zone ("Mon 09:00 UTC") */
	opens?: string | null;
	/** window: the countdown to it ("in 1d 3h"), when it is still ahead */
	opensIn?: string | null;
	/** dependency: the range it needs */
	need?: string | null;
	/** promotion: the environment it waits on */
	source?: string | null;
	/** approval: how many approvals it needs, when known */
	approvals?: number | null;
	/** pin: the pinned version */
	version?: string | null;
}

/** one gate → name and state in words, never a clause: "Approval · needs 1", "Deploy window · opens Mon 09:00" */
export function gateChip(g: GateFacts): GateChip {
	const n = g.name?.trim() || null;
	const kind = g.kind;
	switch (kind) {
		case 'approval': return { kind, name: 'Approval', state: typeof g.approvals === 'number' && g.approvals > 0 ? `Needs ${g.approvals} approval${g.approvals === 1 ? '' : 's'}` : 'Pending' };
		case 'window': {
			const left = g.opensIn ? ' · in ' + g.opensIn : '';
			return { kind, name: n ?? 'Deploy window', state: g.opens ? `Opens ${g.opens}${left}` : 'Closed' };
		}
		case 'cooldown': return { kind, name: 'Cooldown', state: 'Cooling' };
		case 'dependency': return { kind, name: n ?? 'Dependency', state: g.need ? `Needs ${g.need}` : 'Not ready' };
		case 'promotion': return { kind, name: 'Promotion', state: g.source ? `After ${g.source}` : 'Waiting' };
		case 'check': return { kind, name: n ?? 'Check', state: 'Not passing' };
		case 'pin': return { kind, name: 'Pin', state: g.version ?? 'Set' };
		default: return { kind: 'unknown', name: 'Gate', state: 'Unknown' };
	}
}

/** the gates a multi-gate banner draws: three, the rest counted in words ("2 more gates"); never a bare "+N" */
export const MAX_GATE_CHIPS = 3;
export function gatesTitle(n: number): string {
	return `Held by ${n} gates`;
}

/** approvers drawn as names: the first two, the rest spelled out as "N more approvers" (never a bare "+N") */
const MAX_NAMES = 2;
function approverValues(people: string[]): FactValue[] {
	const rest = people.length - MAX_NAMES;
	return rest > 0 ? [{ as: 'people', names: people.slice(0, MAX_NAMES) }, { as: 'text', text: `${rest} more approver${rest === 1 ? '' : 's'}` }] : [{ as: 'people', names: people }];
}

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
/** the check's evidence beside its name: the figure ("Measured 4.2% / 1%"), else a short outcome ("Result 1 test failed"); a long message stays behind Details */
const RESULT_MAX = 32;
function measuredFact(i: BannerInput): BannerFact | null {
	if (has(i.measured)) return fact('Measured', text(i.measured.trim().replace(/^(\S+) (.+?) \/ (\S+) \2$/, '$1 / $3 $2')));
	const r = i.result?.trim();
	return r && r.length <= RESULT_MAX && !/\n/.test(r) ? fact('Result', text(r)) : null;
}
/** an age reads as a duration after its label ("Since 17m", "For 6h"): the trailing "ago" a caller's formatter adds is dropped */
const ageText = (s?: string | null): FactValue | null => text(s?.replace(/\s+ago$/, ''));

/** a fact's text form, for the overlap test and aria */
const valueText = (x: FactValue) => (x.as === 'env' ? (x.label ?? x.tier) : x.as === 'move' ? `${x.from} → ${x.to}` : x.as === 'people' ? x.names.join(', ') : x.as === 'gate' ? `${x.name} · ${x.state}` : x.text);
const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2 && !['the', 'for', 'and', 'by'].includes(w));
/** the film's density (Luka 2026-12-04, binding): a title and ONE quiet line of at most three tokens */
export const MAX_FACTS = 3;

/**
 * THE MAP: every banner kind → { title, glyph, tone, facts }. The title is constant per kind; the facts are VALUES ONLY (no field labels: the
 * label stays for screen readers), at most three, in the order that answers "what is stopping it": the film's
 * `[4.46.0] → [4.45.0]  HighErrorRate` line, not a labelled ladder. A caller leaves out what its page already shows (Where on the app and
 * rollout pages, a version the header prints). A mixed hold leads with one kind and ends on a quiet chip that names the others in words (`alsoWords`); never a bare "+N".
 */
export function bannerAnatomy(i: BannerInput): BannerAnatomy {
	const facts: BannerFact[] = [];
	const people = (i.people ?? []).filter(has);
	const W = () => where(i);
	const age = (label: string) => fact(label, ageText(i.age));
	push(facts, fact('App', chip(i.app)));
	switch (i.kind) {
		case 'held-dependency':
			push(facts, typeof i.count === 'number' && typeof i.frees !== 'number' ? fact('Held', text(`${i.count} rollout${i.count === 1 ? '' : 's'}`)) : null);
			push(facts, i.cause ? { label: typeof i.frees === 'number' ? 'Unblocks the most' : 'Depends on', values: [{ as: 'chip', text: i.cause }, ...(has(i.needs) ? [{ as: 'text', text: i.needs, mono: true } as FactValue] : []), ...(typeof i.frees === 'number' ? [{ as: 'text', text: `frees ${i.frees}` } as FactValue] : [])] } : null);
			push(facts, W());
			push(facts, age('For'));
			break;
		case 'held-window':
			push(facts, fact('Window', chip(i.window)));
			push(facts, fact('Opens', text(i.opens)));
			push(facts, W());
			break;
		case 'held-cooldown':
			/* the release that waits, then the gate's own reason (its description; the controller's clock, never recomputed here) */
			/* the reason already names the build: say each fact once */
			if (!has(i.reason)) push(facts, fact('Build', chip(i.waiting, true)));
			push(facts, fact('Why', text(i.reason)));
			push(facts, W());
			break;
		case 'held-approval':
			/* the build that waits, then who may approve; with nobody named, how many approvals it needs, in words */
			push(facts, fact('Build', chip(i.waiting, true)));
			push(facts, people.length ? { label: 'Needs', values: approverValues(people) } : typeof i.approvals === 'number' && i.approvals > 0 ? fact('Needs', text(`needs ${i.approvals} approval${i.approvals === 1 ? '' : 's'}`)) : null);
			push(facts, W());
			push(facts, age('For'));
			break;
		case 'held-promotion':
			/* the order it waits on, drawn as the move it makes: [STAGING] → [PROD] */
			push(facts, has(i.cause) ? { label: 'After', values: has(i.env) ? [{ as: 'env', tier: i.cause }, { as: 'text', text: '→' }, { as: 'env', tier: i.env }] : [{ as: 'env', tier: i.cause }] } : W());
			push(facts, age('For'));
			break;
		case 'held-check':
			push(facts, fact('Check', chip(i.check ?? i.cause)));
			push(facts, W());
			push(facts, age('For'));
			break;
		case 'held-gates': {
			const g = i.gates ?? [];
			push(facts, g.length ? { label: 'Gates', values: g.slice(0, MAX_GATE_CHIPS).map((x) => ({ as: 'gate', kind: x.kind, name: x.name, state: x.state }) as FactValue) } : null);
			break;
		}
		case 'held-unknown':
			push(facts, W());
			push(facts, age('For'));
			break;
		case 'refused':
			/* the cause first: who else writes the field, and which field (the film's "HighErrorRate failed" shape) */
			push(facts, fact('Also written by', chip(i.cause)));
			push(facts, fact('Field', text(i.subject, true)));
			push(facts, fact('Version', chip(i.version, true)));
			push(facts, W());
			{ const a = age('Since'); push(facts, a ? { ...a, phoneOff: true } : null); }
			break;
		case 'deploy-failed':
			push(facts, fact('Version', chip(i.version, true)));
			push(facts, W());
			push(facts, age('Since'));
			break;
		case 'check-failing':
		case 'check-failed':
		case 'warning-check-failed':
			/* a list page (App first) answers which app, where, how long; the check is its Details. The app's own pages lead with the check */
			if (has(i.app)) {
				push(facts, W());
				push(facts, age('Since'));
				push(facts, fact('Check', chip(i.check)));
			} else {
				push(facts, fact('Check', chip(i.check)));
				push(facts, has(i.note) ? fact('State', text(i.note)) : measuredFact(i));
				push(facts, W());
				push(facts, age('Since'));
			}
			/* no Version: the page header (or the row) prints it */
			break;
		case 'rolled-back':
		case 'auto-rolled-back':
		case 'rolling-back':
			push(facts, has(i.from) && has(i.to) ? { label: 'Version', values: [{ as: 'move', from: i.from, to: i.to }] } : fact('Version', chip(i.to ?? i.version, true)));
			/* the film's words: "HighErrorRate failed" */
			push(facts, has(i.check ?? i.cause) ? { label: 'Cause', values: [{ as: 'chip', text: (i.check ?? i.cause)!, plain: true }, { as: 'text', text: 'failed' }] /* a check's name is a name, regular type (coordinator 2026-12-04) */ } : null);
			push(facts, W());
			break;
		case 'pinned':
			push(facts, fact('Version', chip(i.version, true)));
			push(facts, people.length ? { label: 'By', values: [{ as: 'people', names: people }] } : null);
			push(facts, W());
			break;
		case 'paused':
			push(facts, people.length ? { label: 'By', values: [{ as: 'people', names: people }] } : null);
			push(facts, W());
			push(facts, age('For'));
			break;
		case 'stuck':
			push(facts, fact('Version', chip(i.version, true)));
			push(facts, W());
			push(facts, age('For'));
			break;
		case 'checking':
			push(facts, fact('Check', chip(i.check)));
			push(facts, W());
			push(facts, fact('Version', chip(i.version, true)));
			break;
		case 'recovered':
			push(facts, fact('Check', chip(i.check)));
			push(facts, W());
			push(facts, age('After'));
			break;
		case 'partial':
		case 'error':
			push(facts, fact('Missing', text(i.subject)));
			break;
	}
	/* a mixed hold led by another kind still says when its window opens: that is the one clock the reader can wait on */
	/* (a mixed hold's window countdown was drawn here; AD r2 D8: a visible token belongs to the lead kind, the +1 hold's clock opens under Details) */
	/* (a gate's own reason, "Why", is the controller's sentence and is never trimmed) no word twice: a plain-text fact that repeats a title word ("1 test failed" under "Health check failed") goes; names never count */
	const tw = new Set(words(TITLE[i.kind]));
	const kept = facts.filter((f) => f.label === 'Needs' || f.label === 'Why' || f.values.some((v) => v.as !== 'text') || !words(f.values.map(valueText).join(' ')).some((w) => tw.has(w)));
	const also = i.kind === 'held-gates' ? [] : [...new Set(i.also ?? [])];
	const shown = kept.slice(0, also.length ? MAX_FACTS - 1 : MAX_FACTS);
	/* a pin beside the one gate that leads: a quiet "Pinned" chip (its kind is the label, for screen readers and the tooltip) */
	if (also.length) shown.push({ label: also.length === 1 && also[0] === 'pin' ? 'Pinned' : 'Other holds', values: [{ as: 'chip', text: alsoWords(also) }], more: true });
	if (i.kind === 'held-gates') {
		const n = (i.gates ?? []).length;
		/* 2+ gates: the title counts them, the row names three and spells out the rest */
		if (n > MAX_GATE_CHIPS) shown.push({ label: 'More holds', values: [{ as: 'chip', text: `${n - MAX_GATE_CHIPS} more gate${n - MAX_GATE_CHIPS === 1 ? '' : 's'}` }], more: true });
		return { kind: i.kind, title: gatesTitle(n), glyph: GLYPH[i.kind], tone: TONE[i.kind], facts: shown };
	}
	return { kind: i.kind, title: TITLE[i.kind], glyph: GLYPH[i.kind], tone: TONE[i.kind], facts: shown };
}

/** the cap again after a caller widened the facts (App chips, several tiers): at most MAX_FACTS, a trailing "+N" kept */
export function capFacts(facts: BannerFact[]): BannerFact[] {
	const more = facts.filter((f) => f.more);
	const rest = facts.filter((f) => !f.more);
	return [...rest.slice(0, MAX_FACTS - more.length), ...more];
}

/** every kind, for tests and the review gallery */
export const BANNER_KINDS = Object.keys(TITLE) as BannerKind[];

/** a hold's gate kind → the banner kind (approval outranks: it is the one a person can lift; then window, dependency, promotion, check) */
export function heldKind(kinds: Array<'dependency' | 'window' | 'cooldown' | 'approval' | 'promotion' | 'check' | 'pin' | 'unknown'>): { kind: BannerKind; also: NonNullable<BannerInput['also']> } {
	const order = ['approval', 'window', 'cooldown', 'dependency', 'promotion', 'check'] as const;
	const set = new Set(kinds);
	const lead = order.find((k) => set.has(k));
	/* a pin leads only when nothing else holds; otherwise it is listed under Also */
	if (!lead) return set.has('pin') ? { kind: 'pinned', also: [] } : { kind: 'held-unknown', also: [] };
	return { kind: `held-${lead}` as BannerKind, also: [...order.filter((k) => k !== lead && set.has(k)), ...(set.has('pin') ? (['pin'] as const) : [])] };
}

/** plain-text form of the facts row as drawn, values only ("payments-svc ~2.9.0 · staging · 6h") */
export function factsText(facts: BannerFact[]): string {
	return facts.map((f) => f.values.map(valueText).join(' ')).join(' · ');
}
