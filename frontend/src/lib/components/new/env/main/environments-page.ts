/**
 * ENVIRONMENTS page view-model (r39 build; mock .work/home-r34/direction/r39/environments.html, kit parts/envtile.js).
 * Dev / Test / Staging tiles -> Production band (the wide tile, its regions as cells) -> Arrived in production. No Attention band.
 * Every number comes from envsModel (data.ts `environments`, un-flipped so a CHECKING place is never an approval square), `inbound`,
 * `lastDeploy` and `arrivals`; nothing is mock-only. Pure, so it is unit-tested (environments-page.test.ts); the .svelte files only draw.
 *
 * Honest differences from the mock: a tier's "moving" places are worded by what they are (deploying / checking / in progress) where the
 * mock says "deploying" for all; the arrivals window is the product's (ARRIVALS_WINDOW, 12 h) where the mock says 24 h; a last deploy
 * that failed or was rolled back says so ("failed 3m") where the mock prints the age alone.
 */
import { siteCount, siteKey } from '$lib/view-models/regions';
import { TONE } from '$lib/view-models/state-tone';
import { STATE_WORD } from '$lib/view-models/app-state-word';
import { heldBy } from '$lib/view-models/window-words';
import { formatWhen } from '$lib/display-time';
import { failedParts, failedInkParts } from '../../state-words';
import { envsModel, plural, type Mark } from '../../envs-model';
import { waveHold } from '../../app/app-model';
import { apps, placeHolds, type PlaceHold, inbound, isArriving, lastDeploy, NOW, ARRIVALS_WINDOW, TIER_NAME, type HomeState, type TierKey } from '../../data';

export type Ink = 'danger' | 'held' | 'active' | 'progress' | 'muted';
export type StatePart = { text: string; you?: string };
export type TileMark = 'failed' | 'held' | 'approval-yours' | 'approval' | 'deploying' | 'checking' | 'rest';
export type TileLast = { app: string; build: string; age: string; word: string | null; you: boolean; author: string | null; href: string };
/** the cell's failed places all have their checks OK again: the region mark is the ring (a mixed cell keeps the solid disc) */
export const regionRecovered = (r: Pick<RegionCell, 'mark' | 'failing' | 'recovered'>): boolean => r.mark === 'failed' && r.failing > 0 && r.recovered >= r.failing;
export type RegionCell = { key: string; label: string; mark: Mark; failing: number; recovered: number; /** places an APPROVAL waits on */ waiting: number; /** places a rule/window/dependency holds (state word Held, never folded into waiting) */ held: number; moving: number; movingWord: string; href: string };
export type EnvTile = {
	key: TierKey; name: string; href: string; places: number; apps: number;
	failing: number; waiting: number; held: number; yours: number; moving: number; rest: number;
	mark: TileMark; /** the lead mark is the recovered ring (every failed place's checks are OK again) */ markRecovered?: boolean; lead: StatePart & { ink: Ink }; parts: StatePart[]; calm: boolean; label: string;
	arriving: { builds: number; apps: string[] };
	last: TileLast | null;
	regions: { cells: RegionCell[]; healthy: number; /** regions healthy on the old build that a wave holds (batch4 #3), with the cause in words; `healthy` excludes them */ held?: { regions: number; because: string } | null; /** regions only waiting their wave's turn (plain order, nothing failed): neutral ink */ waiting?: { regions: number; because: string } | null } | null;
};
export type Arrival = { key: string; app: string; build: string | null; place: string; age: string; href: string };
export type EnvironmentsPage = { tiles: EnvTile[]; prod: EnvTile | null; arrivals: Arrival[]; window: string; empty: boolean };

/** ONE age format (display-time.ts formatWhen): "3m ago", counted from the product clock */
const when = (iso: string | null | undefined): string => (iso ? formatWhen(iso, NOW).relative : '');
/** the words of a state, STATE_WORD's, lowercase for a count ("2 held", "1 waiting") */
const word = (k: 'held' | 'approval' | 'checking' | 'deploying' | 'rolledBack'): string => STATE_WORD[k].toLowerCase();

/** the state line (kit `envStateLine`): the worst fact leads in its ink, the rest follow muted; nothing adverse = "All N healthy" */
export function stateLine(t: { places: number; failing: number; /** of the failed places, those whose checks have all recovered: they read `failed`, never `failing` (state-words.ts failedWord) */ recovered?: number; waiting: number; /** places a rule holds: counted and worded `held`, never `waiting` */ held?: number; yours: number; moving: number; rest: number }, movingWord: string): { lead: StatePart & { ink: Ink }; parts: StatePart[]; mark: TileMark; /** every failed place has its checks OK again (none fails now): the lead mark is the ring; a mixed tile keeps the solid disc, the lead mark speaks for the worst */ recovered?: boolean } {
	const parts: StatePart[] = [];
	const recovered = Math.min(t.recovered ?? 0, t.failing), live = t.failing - recovered, held = t.held ?? 0;
	if (live && recovered) parts.push({ text: failedInkParts(t.failing, recovered)[1].text });
	if (t.waiting) parts.push({ text: `${t.waiting} ${word('approval')}`, you: t.yours ? `${t.yours} for you` : undefined });
	if (held) parts.push({ text: `${held} ${word('held')}` });
	if (t.moving) parts.push({ text: `${t.moving} ${movingWord}` });
	if (t.rest) parts.push({ text: `${t.rest} healthy` });
	const mv: TileMark = movingWord === word('checking') ? 'checking' : 'deploying';
	if (t.failing) return { lead: { text: failedInkParts(t.failing, recovered)[0].text, ink: live ? (TONE.failed.hue as Ink) : 'muted' }, parts, mark: 'failed', ...(live ? {} : { recovered: true }) };
	if (t.waiting) return { lead: { ...parts.shift()!, ink: TONE.held.hue as Ink }, parts, mark: t.yours ? 'approval-yours' : 'approval' };
	if (held) return { lead: { ...parts.shift()!, ink: TONE.held.hue as Ink }, parts, mark: 'held' };
	if (t.moving) return { lead: { ...parts.shift()!, ink: TONE[mv].hue as Ink }, parts, mark: mv }; /* the word's ink is the mark's tone: "2 checking" is progress yellow beside the yellow clock, "2 deploying" active blue */
	return { lead: { text: `All ${t.places} healthy`, ink: 'muted' }, parts: [], mark: 'rest' };
}

/** a proportional bar's segments, in order (failing · waiting · held · deploying · healthy); zero segments are dropped */
export function barSegments(t: { failing: number; waiting: number; held?: number; moving: number; rest: number }): { k: 'f' | 'w' | 'h' | 'm' | 'r'; v: number }[] {
	return ([['f', t.failing], ['w', t.waiting], ['h', t.held ?? 0], ['m', t.moving], ['r', t.rest]] as const).filter(([, v]) => v > 0).map(([k, v]) => ({ k, v }));
}

/** the Production band's cells: the places with something to say (base "production" first among equals), the rest fold to one count */
/** A region cell's state line as parts, the tier line's rule: only the failing-now part takes danger ink, a recovered "failed" is neutral; waiting and moving parts ("1 waiting", "1 checking") are neutral, as the rest of that line is: a cell has no second ink rule. */
export function regionCellParts(r: Pick<RegionCell, 'failing' | 'recovered' | 'waiting' | 'moving' | 'movingWord'> & { held?: number }): { text: string; ink: Ink | null }[] {
	const recovered = Math.min(r.recovered, r.failing), live = r.failing - recovered;
	const out: { text: string; ink: Ink | null }[] = [];
	for (const p of failedInkParts(r.failing, recovered)) out.push({ text: p.text, ink: p.ink === 'danger' ? 'danger' : null });
	if (r.waiting) out.push({ text: `${r.waiting} ${word('approval')}`, ink: null });
	if (r.held) out.push({ text: `${r.held} ${word('held')}`, ink: null });
	if (r.moving) out.push({ text: `${r.moving} ${r.movingWord}`, ink: null });
	return out;
}
export function regionCells(m: ReturnType<typeof envsModel>): { cells: RegionCell[]; healthy: number } {
	const all = [...(m.base ? [m.base] : []), ...m.busy, ...m.rest];
	const cell = (r: (typeof all)[number]): RegionCell => ({ key: r.label + (r.regionless ? '*' : ''), label: r.label, mark: r.mark, failing: r.failing, recovered: r.recovered, waiting: Math.max(0, r.waiting - r.holds), held: Math.min(r.holds, r.waiting), moving: r.moving, movingWord: r.movingWord, href: r.envHref });
	/* QA #10: cells are SITES. One site (the default one, or places that share a label) has no region cells and no region wording: the tile's state bar already says it */
	if (siteCount(all.map((r) => (r.regionless ? '' : r.label))) <= 1) return { cells: [], healthy: 0 };
	const adverse = all.filter((r) => r.mark !== 'newest').map(cell);
	return { cells: adverse, healthy: all.length - adverse.length };
}

/** "4 regions · Held by us-east-1 (failed the bake)" (held ink: a failure upstream holds them) / "1 region · Waits for 3 prod regions" (neutral: plain wave order is normal progress, not a hold; coordinator ruling 2026-12-03); a real hold's cause is heldBy()'s one phrase */
export const waveHeldPhrase = (n: number, on: string, failed: string | null): string => failed ? `${plural(n, 'region')} · ${heldBy(`Waiting on ${failed}`)} (failed the bake)` : `${plural(n, 'region')} · ${waitsFor(on)}`;
/** a plain wave-order wait (nothing failed): "Waits for us-east-2", neutral ink, never worded as a hold */
export const waitsFor = (on: string): string => `Waits for ${on}`;
type WaveGroup = { labels: Set<string>; because: string };
/**
 * the healthy production regions a wave keeps from a newer build (app-model waveHold, placeWait's rule), counted once per region, in TWO groups:
 * `held` = a failure upstream holds them (batch4 #3, only while the failing site still runs the failed build); `waiting` = plain wave order, normal
 * progress with nothing wrong. A region some app's failure holds is `held` only. Each group's `because` names only what holds ITS regions
 * (the failing sites of the apps that hold them, or the first thing they wait on), never one app's failure borrowed for the others.
 */
export function waveHeldRegions(hs: HomeState, healthy: Set<string>, holdsOf: (app: string) => PlaceHold[] = (a) => placeHolds(a, hs), appNames: string[] = apps(hs).items.map((a) => a.app), failedAt?: (q: PlaceHold, build: string) => boolean): { held: WaveGroup | null; waiting: WaveGroup | null } {
	const failedBy = new Map<string, Set<string>>(), waitsOn = new Map<string, string>();
	for (const app of appNames) {
		const P = holdsOf(app);
		for (const p of P) {
			if (p.tier !== 'prod' || !healthy.has(p.label)) continue;
			const h = waveHold(p, P, failedAt);
			if (!h) continue;
			if (h.failed) { const set = failedBy.get(p.label) ?? new Set<string>(); h.failed.split(', ').forEach((x) => set.add(x)); failedBy.set(p.label, set); }
			else if (!waitsOn.has(p.label)) waitsOn.set(p.label, h.on);
		}
	}
	const failedNames = [...new Set([...failedBy.values()].flatMap((x) => [...x]))];
	const waiting = [...waitsOn.keys()].filter((l) => !failedBy.has(l));
	return {
		held: failedBy.size ? { labels: new Set(failedBy.keys()), because: `${heldBy(`Waiting on ${failedNames.join(', ')}`)} (failed the bake)` } : null,
		waiting: waiting.length ? { labels: new Set(waiting), because: waitsFor(waitsOn.get(waiting[0])!) } : null
	};
}

function withWaveHold(rc: ReturnType<typeof regionCells>, hs: HomeState, m: ReturnType<typeof envsModel>): EnvTile['regions'] {
	if (!rc.cells.length && !rc.healthy) return null;
	const g = rc.healthy ? waveHeldRegions(hs, new Set(m.rest.map((r) => r.label))) : { held: null, waiting: null };
	if (!g.held && !g.waiting) return rc;
	return { cells: rc.cells, healthy: rc.healthy - (g.held?.labels.size ?? 0) - (g.waiting?.labels.size ?? 0), held: g.held ? { regions: g.held.labels.size, because: g.held.because } : null, waiting: g.waiting ? { regions: g.waiting.labels.size, because: g.waiting.because } : null };
}

export function environmentsPage(hs: HomeState): EnvironmentsPage {
	const m = envsModel(hs);
	const tiles = m.tiers.map((t): EnvTile => {
		const rows = t.rows;
		const placesOf = (rs: { regions?: unknown[] }[]) => rs.reduce((n, r) => n + Math.max(1, r.regions?.length ?? 1), 0);
		/* "for you": places whose approval only the viewer can give (a place still checking is not an approval yet) */
		const yours = Math.min(t.waiting, placesOf(rows.filter((r) => r.group === 'approval' && r.needsYou && !r.stillChecking)));
		const kinds = new Set(rows.filter((r) => r.group === 'moving' || r.stillChecking).map((r) => (r.state === 'deploying' ? 'deploying' : 'checking')));
		const movingWord = kinds.size > 1 ? 'in progress' : kinds.has('checking') ? 'checking' : 'deploying';
		/* places whose failure has recovered: counted as failed, not failing (the row's own `failure.recovered`, the rollout page's word) */
		const recovered = placesOf(rows.filter((r) => r.group === 'failed' && r.failure?.recovered));
		/* a rule hold is HELD (STATE_WORD.held), an approval wait is Waiting: the model's `waiting` is both, split here by the tier's own hold count */
		const held = Math.min(m.tierKinds.get(t.key)?.holds ?? 0, t.waiting), waiting = t.waiting - held;
		const c = { places: t.counts.places, failing: t.failing, recovered, waiting, held, yours: Math.min(yours, waiting), moving: t.moving, rest: t.places - t.failing - t.waiting - t.moving };
		const s = stateLine(c, movingWord);
		const inb = inbound(hs, t.key).filter(isArriving);
		const ld = lastDeploy(hs, t.key);
		const last: TileLast | null = ld ? { app: ld.app, build: ld.build, age: when(ld.at), word: ld.kind === 'failed' ? 'failed' : ld.kind === 'rolledBack' ? word('rolledBack') : null, you: ld.viewerTriggered, author: ld.viewerTriggered ? null : ld.author, href: ld.historyHref } : null;
		return {
			key: t.key, name: TIER_NAME[t.key] ?? t.key, href: `/envs/${t.key}`, places: t.places, apps: t.apps,
			failing: c.failing, waiting: c.waiting, held: c.held, yours: c.yours, moving: c.moving, rest: c.rest,
			mark: s.mark, ...(s.recovered ? { markRecovered: true } : {}), lead: s.lead, parts: s.parts, calm: !c.failing && !c.waiting && !c.held && !c.moving,
			label: `${plural(t.places, 'place')}: ${failedParts(c.failing, c.recovered).join(', ') || '0 failing'}, ${c.waiting} ${word('approval')}, ${c.held} ${word('held')}, ${c.moving} ${c.moving ? movingWord : 'in progress'}, ${c.rest} healthy`,
			arriving: { builds: inb.length, apps: [...new Set(inb.map((x) => x.app))] },
			last,
			regions: t.key === 'prod' ? withWaveHold(regionCells(m), hs, m) : null
		};
	});
	return {
		tiles: tiles.filter((t) => t.key !== 'prod'), prod: tiles.find((t) => t.key === 'prod') ?? null,
		arrivals: m.arrivals.map((a) => ({ key: a.key, app: a.app, build: a.build, place: siteKey(a.place) === 'default' ? '' : a.place, age: when(a.at), href: a.href ?? `/apps/${a.app}` })),
		window: ARRIVALS_WINDOW, empty: !tiles.length
	};
}
export { plural };
