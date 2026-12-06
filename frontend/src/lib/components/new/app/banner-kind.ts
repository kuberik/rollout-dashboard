/**
 * BANNER v2 (`?banner=v2`): which KIND of hold a held banner is, and the facts it shows, computed from what the page already knows (`heldCauses`,
 * `Hold`, the app's pins). Pure: the components pass the model's own values and draw the result through `Banner`'s `anatomy` prop.
 *
 * Role: the held statement of the app page, the change page and /dependencies. Reference: `banner-anatomy.ts` (title per kind, facts per kind).
 * A mixed hold ("Held in staging and 3 prod regions": a dependency + a pin) stays truthful: `heldKind` picks the lead kind and the rest go under Also.
 */
import { bannerAnatomy, capFacts, gateChip, heldKind, type BannerAnatomy, type BannerFact, type BannerInput, type FactValue } from '$lib/view-models/banner-anatomy';
import { windowNameOf } from '$lib/view-models/window-words';

export type HoldKindWord = 'dependency' | 'window' | 'approval' | 'promotion' | 'check' | 'pin' | 'unknown';

/** one hold, as a banner needs it */
export interface HoldIn {
	kind: HoldKindWord;
	/** dependency: the provider that must ship first */
	provider?: string | null;
	/** window: its published name and when it opens ("Mon 09:00 UTC") */
	window?: string | null;
	opens?: string | null;
	/** promotion: the environment it waits on */
	source?: string | null;
	/** check: the check's name */
	check?: string | null;
	/** pin: the pinned version */
	version?: string | null;
	/** the places it holds: tier words (dev / staging / prod) and, when one tier, its region */
	tiers: string[];
	place?: string | null;
	age?: string | null;
	/** approval: how many approvals it needs, when the caller counted them */
	approvals?: number | null;
}

/** the structural slice of `HeldCause` this file reads (data.ts) */
export interface HeldCauseLike<R extends { tier: string; regions?: readonly string[] } = { tier: string; regions?: readonly string[] }> {
	cause: string;
	parts?: readonly unknown[];
	reason?: string;
	window?: { opens: string | null };
	rows: R[];
}

const tidy = (s: string) => s.replace(/^(Waiting on|Waits on|Held by) /, '').trim();
const uniq = <T>(xs: T[]): T[] => [...new Set(xs)];

/** the tiers a set of rows covers, and the one region when a single tier has a single region */
export function whereOfRows(rows: { tier: string; regions?: readonly string[] }[]): { tiers: string[]; place: string | null } {
	const tiers = uniq(rows.map((r) => r.tier));
	if (tiers.length !== 1) return { tiers, place: null };
	/* a region that is only the tier's own name ("staging" in staging) is no second fact */
	const regions = uniq(rows.flatMap((r) => [...(r.regions ?? [])])).filter((g) => g !== tiers[0] && !(tiers[0] === 'prod' && g === 'production'));
	return { tiers, place: regions.length === 1 ? regions[0] : regions.length > 1 ? `${regions.length} regions` : null };
}

/** a `HeldCause` → the hold it is (the kind from its own cause, reason and window, never from a sentence's other words) */
export function holdOfCause<R extends { tier: string; regions?: readonly string[] }>(h: HeldCauseLike<R>, ageOf?: (row: R) => string | null | undefined): HoldIn {
	const w = whereOfRows(h.rows);
	const age = ageOf ? (h.rows.map((r) => ageOf(r)).find((a) => !!a) ?? null) : null;
	const base = { tiers: w.tiers, place: w.place, age };
	const promo = (h.parts ?? []).find((p): p is { kind: 'promotion'; source: string | null } => typeof p === 'object' && p !== null && (p as { kind?: string }).kind === 'promotion');
	if (promo) return { ...base, kind: 'promotion', source: promo.source };
	if (h.cause === 'Waiting for approval') return { ...base, kind: 'approval' };
	if (h.window) return { ...base, kind: 'window', window: windowNameOf(tidy(h.cause)), opens: h.window.opens?.replace(/^opens /, '') ?? null };
	if (h.reason === 'dependency') return { ...base, kind: 'dependency', provider: /^Waiting on a dependency$/.test(h.cause) ? null : tidy(h.cause) };
	if (h.reason === 'check') return { ...base, kind: 'check', check: /^Waiting on a check$/.test(h.cause) ? null : tidy(h.cause) };
	if (h.reason === 'pinned' || /^Pinned/.test(h.cause)) return { ...base, kind: 'pin' };
	return { ...base, kind: 'unknown' };
}

/** an app's pin sentence ("Pinned to 4.45.0 in staging") → the hold (tier word when the place is one) */
export function holdOfPin(text: string): HoldIn {
	const m = /^Pinned(?: to (\S+))?(?: in (.+))?$/.exec(text.trim());
	const place = m?.[2] ?? null;
	const tier = place ? (/\b(dev|test|staging|prod)\b/.exec(place)?.[1] ?? (/production/.test(place) ? 'prod' : null)) : null;
	return { kind: 'pin', tiers: tier ? [tier] : [], place: tier ? null : place, version: m?.[1] ?? null };
}

const setFact = (facts: BannerFact[], label: string, values: FactValue[], at?: number): BannerFact[] => {
	const i = facts.findIndex((f) => f.label === label);
	if (i >= 0) return facts.map((f, j) => (j === i ? { ...f, values } : f));
	if (!values.length) return facts;
	const next = [...facts];
	next.splice(at ?? next.length, 0, { label, values });
	return next;
};

/** "business-hours" and "Business hours" are one name */
const sameName = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase().replace(/[\s_-]+/g, ' ').trim() === b.toLowerCase().replace(/[\s_-]+/g, ' ').trim();
/**
 * A window gate whose schedule join has not landed in one place reads as a `check` hold named after the window ("Business hours"). It is the SAME
 * window, not a second kind: fold it into the window hold (its tiers join Where) so the banner never says "Also Check" for the window it already names.
 */
export function foldWindowChecks(holds: HoldIn[]): HoldIn[] {
	const windows = holds.filter((h) => h.kind === 'window');
	if (!windows.length) return holds;
	const out: HoldIn[] = holds.map((h) => ({ ...h }));
	return out.filter((h) => {
		if (h.kind !== 'check') return true;
		const w = out.find((x) => x.kind === 'window' && sameName(x.window, h.check));
		if (!w) return true;
		w.tiers = uniq([...w.tiers, ...h.tiers]);
		return false;
	});
}

/**
 * The anatomy of a held banner from ALL the holds: the lead kind (`heldKind`) sets the title; its holds give Depends on / Window / After / Where / For;
 * the others are listed under Also. `apps` (the change page lists several apps) becomes the App fact, one chip each.
 */
export function heldAnatomy(given: HoldIn[], o: { apps?: string[]; app?: string | null; /** false on a page that already shows the places (the app page) */ where?: boolean } = {}): BannerAnatomy {
	const holds = foldWindowChecks(given);
	const { kind, also } = heldKind(holds.map((h) => h.kind));
	/* 2+ gates hold it (kinds, a pin counts as one): "Held by N gates", one chip per gate; the lead kind no longer speaks for the rest */
	const gateKinds = uniq(holds.map((h) => h.kind).filter((k) => k !== 'unknown' && k !== 'pin'));
	if (gateKinds.length >= 2) {
		const firstOf = (k: HoldKindWord) => holds.find((h) => h.kind === k)!;
		const chips = [...gateKinds, ...(holds.some((h) => h.kind === 'pin') ? (['pin'] as const) : [])].map((k) => { const h = firstOf(k); return gateChip({ kind: k, name: k === 'window' ? h.window : k === 'dependency' ? h.provider : k === 'check' ? h.check : null, opens: h.opens, source: h.source, approvals: h.approvals, version: h.version }); });
		const apps = uniq((o.apps ?? []).filter(Boolean));
		return bannerAnatomy({ kind: 'held-gates', gates: chips, app: o.app ?? (apps.length > 1 ? null : (apps[0] ?? null)) });
	}
	const leadWord = kind === 'pinned' ? 'pin' : kind.replace(/^held-/, '');
	const mine = holds.filter((h) => h.kind === leadWord);
	const first = mine[0] ?? holds[0];
	const apps = uniq((o.apps ?? []).filter(Boolean));
	const input: BannerInput = {
		kind,
		app: o.app ?? (apps.length ? apps[0] : null),
		env: o.where === false ? null : (first?.tiers[0] ?? null),
		place: o.where === false ? null : first?.tiers.length === 1 ? first.place : null,
		cause: first?.provider ?? first?.source ?? null,
		window: first?.window ?? null,
		opens: first?.opens ?? null,
		check: kind === 'pinned' ? null : first?.check ?? null,
		version: kind === 'pinned' ? first?.version ?? null : null,
		age: first?.age ?? null,
		also
	};
	const a = bannerAnatomy(input);
	let facts = a.facts;
	const tiers = uniq(mine.flatMap((h) => h.tiers));
	if (tiers.length > 1 && o.where !== false) facts = setFact(facts, 'Where', tiers.map((t) => ({ as: 'env', tier: t }) as FactValue));
	const providers = uniq(mine.map((h) => h.provider ?? '').filter(Boolean));
	if (kind === 'held-dependency' && providers.length > 1) facts = setFact(facts, 'Depends on', providers.map((p) => ({ as: 'chip', text: p }) as FactValue));
	if (apps.length > 1) facts = setFact(facts, 'App', apps.map((p) => ({ as: 'chip', text: p }) as FactValue), 0);
	return { ...a, facts: capFacts(facts) };
}

/** an anatomy whose App fact names every app (one chip each) and whose Where draws every tier: for banners that cover several places */
export function withApps(a: BannerAnatomy, apps: string[], tiers: string[] = []): BannerAnatomy {
	let facts = a.facts;
	if (uniq(apps).length > 1) facts = setFact(facts, 'App', uniq(apps).map((p) => ({ as: 'chip', text: p }) as FactValue), 0);
	if (tiers.length > 1) facts = setFact(facts, 'Where', tiers.map((t) => ({ as: 'env', tier: t }) as FactValue));
	return { ...a, facts: capFacts(facts) };
}

/** the one action of a "Held by N gates" banner: a link to that rollout's Gates tab (never Approve: which gate a click would lift is the Gates tab's to say) */
export function openGatesAct(rolloutHref: string): { label: string; href: string; key: string } {
	const [path, query] = rolloutHref.split('?');
	return { label: 'Open gates', href: `${path.replace(/\/$/, '')}/gates${query ? `?${query}` : ''}`, key: 'open-gates' };
}
