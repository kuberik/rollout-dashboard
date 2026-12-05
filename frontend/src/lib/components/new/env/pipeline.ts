/**
 * THE ENVIRONMENTS PIPELINE (ship-envs-v2, 2026-11-30). Luka: "the page should be rethought: what it shows and how".
 *
 * The operator's question on /environments: "where along the line does something need a look?". On /envs/<name>: "what in THIS
 * environment needs a look, and why?". Both pages answer with the same object: a column per environment in flow order (Dev → Test →
 * Staging → Prod, Prod split into its real waves), listing only the apps that need a look there; the healthy ones fold to a count.
 *
 * Truth sources (nothing here keeps its own table):
 *   - places, versions, waves  `placeHolds()` (data.ts): each place's tier, site label, state and `wave` (`buildTopology`, sites-waves.ts,
 *                              the controller's Environment wave/leader fields). A wave column exists only when some app's prod topology has
 *                              more than one wave (`wave.multi`); waves are never invented. A one-site prod app is wave 1 of its own topology.
 *   - state word and tone      `app-state-word.ts` (`appKeyOf` / `STATE_WORD`), the word the /apps card and the app header print.
 *   - hold cause               `heldCauses()` (data.ts), the Rollouts page's grouping, worded by `heldBy()` ("Held by payments-svc").
 * Pure, so it is unit-tested (pipeline.test.ts); the .svelte files only draw.
 */
import { appKeyOf, stateKeyOf, STATE_WORD, type StateKey } from '$lib/view-models/app-state-word';
import { heldBy } from '$lib/view-models/window-words';
import { siteKey } from '$lib/view-models/regions';
import type { MarkSiteState } from '$lib/view-models/wave-mark';
import { failedWord, approvalWord } from '../state-words';
import { apps, placeHolds, heldCauses, failureRecoveredNow, environments, rollouts, rowsOf, TIERS, TIER_NAME, type HomeState, type TierKey, type PlaceHold, type TRow } from '../data';
import { bannerOf, type BannerModel } from '../rollouts-page';
import { byFailRank, runwayRow } from '../rollout-view';
import { plural } from '../envs-model';
import { waveHold } from '../app/app-model';
import type { HoldKind } from '../apps/apps-index';

/** what a row needs from the reader: `failing` (failed, stuck), `held` (held, waiting, rolled back), `moving` (deploying, checking, paused), `healthy` */
export type Look = 'failing' | 'held' | 'moving' | 'healthy';
export const LOOK_OF: Record<StateKey, Look> = { failed: 'failing', stuck: 'failing', approval: 'held', held: 'held', rolledBack: 'held', deploying: 'moving', paused: 'moving', checking: 'moving', rest: 'healthy' };
/** StatusMark's state for a key (a rule hold, a paused bake and a fresh rollback share the held pause; an approval is the person mark) */
export const MARK_OF: Record<StateKey, 'failed' | 'stuck' | 'approval' | 'held' | 'deploying' | 'checking' | 'newest'> = { failed: 'failed', stuck: 'stuck', approval: 'approval', held: 'held', rolledBack: 'held', paused: 'held', deploying: 'deploying', checking: 'checking', rest: 'newest' };
const SITE_OF: Record<StateKey, MarkSiteState> = { failed: 'failed', stuck: 'stuck', approval: 'approval', held: 'held', rolledBack: 'held', paused: 'held', deploying: 'deploying', checking: 'checking', rest: 'done' };

export type Site = { label: string; key: StateKey; state: MarkSiteState; recovered: boolean; /** the site's wave (topology), when the tier has waves: ?opt=wavedots / wavebar draw sites in topology order */ wave?: number; leader?: boolean };
export type AppLine = {
	app: string;
	/** the rollout of the place that sets the row's state (where the operator acts), else the app page */
	href: string;
	key: StateKey; look: Look;
	/** ONE word from app-state-word ("Failing", "Held", "Waiting", "Deploying"…); a failure whose checks are OK again reads "Failed" */
	word: string;
	/** the hold, in the product's words ("Held by payments-svc", "Held by Business Hours Only", "Waiting for approval"); null otherwise */
	cause: string | null;
	/** r5: what kind of thing holds it (a window, a provider, a check), drawn as its Gates-tab mark beside the cause; null otherwise */
	causeKind?: HoldKind | null;
	version: string | null;
	recovered: boolean;
	/** the app's named sites here (only when it runs in more than one), each with its own mark */
	sites: Site[];
};

const keyOfPlace = (p: PlaceHold): StateKey => stateKeyOf(p.state, p.bakePaused, p.rolledBack);
/* app-state-word's precedence (its RANK), for picking the lead place and sorting */
const RANK: StateKey[] = ['failed', 'stuck', 'approval', 'held', 'deploying', 'paused', 'checking', 'rolledBack', 'rest'];
const LOOK_RANK: Look[] = ['failing', 'held', 'moving', 'healthy'];

/** the hold cause of each place, keyed `app|tier|site`, from the Rollouts page's own grouping */
/** the hold causes, keyed `app|tier|site`; `kinds` (r5) carries each one's kind for the mark beside it */
export type Causes = Map<string, string> & { kinds?: Map<string, HoldKind> };
export function causeIndex(hs: HomeState): Causes {
	const m: Causes = new Map<string, string>();
	m.kinds = new Map();
	for (const h of heldCauses(hs)) {
		const word = h.cause === 'Waiting for approval' ? approvalWord(false) : heldBy(h.cause);
		const kind: HoldKind | null = h.window ? 'schedule' : h.reason === 'dependency' ? 'dependency' : h.reason === 'check' ? 'check' : null;
		for (const r of h.rows) for (const g of r.regions?.length ? r.regions : [r.where ?? r.tier]) {
			m.set(`${r.app}|${r.tier}|${g}`, word);
			if (kind) m.kinds.set(`${r.app}|${r.tier}|${g}`, kind);
		}
	}
	return m;
}

/**
 * a place's key: app-state-word's, with ONE addition the wave model forces: a healthy prod place whose wave is held because a build FAILED
 * upstream in its wave chain (app-model `waveHold().failed`) is held, never "Deployed" (it is still on the old build behind the failure).
 * A place only waiting its wave's turn (nothing failed) is normal progress and stays at rest.
 */
function placeKey(p: PlaceHold, all: PlaceHold[]): { key: StateKey; waveCause: string | null } {
	const k = keyOfPlace(p);
	if (k !== 'rest' || p.tier !== 'prod' || !p.wave?.multi) return { key: k, waveCause: null };
	const h = waveHold(p, all);
	return h?.failed ? { key: 'held', waveCause: `Held by the failure in ${h.failed}` } : { key: k, waveCause: null };
}

/** one app's line from its places in one column (an environment, a wave, or one region); `all` = every place of the app (the wave chain) */
export function appLine(app: string, places: PlaceHold[], causes: Causes, all: PlaceHold[] = places): AppLine {
	/* a place the Rollouts list calls Held (a rule refuses it: heldCauses) while its own state still reads checking/deploying is held here too, or Home counts it "moving" beside its own held row */
	const keyed = places.map((p) => { const k = placeKey(p, all); return { p, ...k, ruled: (k.key === 'checking' || k.key === 'deploying') && causes.has(`${app}|${p.tier}|${p.label}`) }; }).map((x) => (x.ruled ? { ...x, key: 'held' as StateKey } : x));
	/* app-state-word's own precedence over these places (a wave-held place enters as `held`) */
	const key = appKeyOf(keyed.map((x) => ({ state: x.waveCause || x.ruled ? 'held' : x.p.state, bakePaused: x.p.bakePaused, rolledBack: x.p.rolledBack })));
	const lead = [...keyed].sort((a, b) => RANK.indexOf(a.key) - RANK.indexOf(b.key))[0]?.p;
	const recovered = key === 'failed' && keyed.filter((x) => x.key === 'failed').every((x) => failureRecoveredNow(x.p.href));
	const word = key === 'rest' ? 'Deployed' : key === 'failed' ? failedWord(recovered) : STATE_WORD[key];
	const holder = key === 'held' || key === 'approval' ? keyed.filter((x) => x.key === key).find((x) => causes.get(`${app}|${x.p.tier}|${x.p.label}`) ?? x.waveCause) : undefined;
	const cause = holder ? (causes.get(`${app}|${holder.p.tier}|${holder.p.label}`) ?? holder.waveCause) : null;
	const causeKind = holder && causes.has(`${app}|${holder.p.tier}|${holder.p.label}`) ? (causes.kinds?.get(`${app}|${holder.p.tier}|${holder.p.label}`) ?? null) : null;
	const named = keyed.filter((x) => siteKey(x.p.label) !== 'default');
	const sites = named.length > 1 ? named.map((x) => ({ label: x.p.label, key: x.key, state: SITE_OF[x.key], recovered: x.key === 'failed' && failureRecoveredNow(x.p.href), ...(x.p.wave ? { wave: x.p.wave.wave, leader: x.p.wave.leader } : {}) })) : [];
	return { app, href: lead?.href ?? `/apps/${app}`, key, look: LOOK_OF[key], word, cause, causeKind, version: lead?.deployedBuild ?? null, recovered, sites };
}

/** needs-a-look first (failing, held, moving), each by state then name */
export const byLook = (a: AppLine, b: AppLine): number => LOOK_RANK.indexOf(a.look) - LOOK_RANK.indexOf(b.look) || RANK.indexOf(a.key) - RANK.indexOf(b.key) || a.app.localeCompare(b.app);

/** the one word for the in-progress group: its single state ("Deploying", "Checking", "Paused"), or "In progress" when mixed */
export const movingWord = (moving: readonly AppLine[]): string => { const k = new Set(moving.map((x) => x.key)); return k.size === 1 ? STATE_WORD[[...k][0] as 'deploying'] : 'In progress'; };
export type CountPart = { text: string; ink: 'danger' | 'held' | null };
/** "3 failing · 4 held · 2 deploying · 42 healthy": apps, by what they need; only the failing and held parts carry ink */
export function countParts(lines: readonly AppLine[]): CountPart[] {
	const n = (l: Look) => lines.filter((x) => x.look === l).length;
	const live = lines.filter((x) => x.look === 'failing' && !x.recovered).length, rec = n('failing') - live;
	const moving = lines.filter((x) => x.look === 'moving');
	const mv = movingWord(moving).toLowerCase();
	const rb = lines.filter((x) => x.key === 'rolledBack').length, held = n('held') - rb;
	const out: CountPart[] = [];
	if (live) out.push({ text: `${live} ${failedWord(false).toLowerCase()}`, ink: 'danger' });
	if (rec) out.push({ text: `${rec} ${failedWord(true).toLowerCase()}`, ink: null });
	if (held) out.push({ text: `${held} held`, ink: 'held' });
	if (rb) out.push({ text: `${rb} ${STATE_WORD.rolledBack.toLowerCase()}`, ink: 'held' });
	if (moving.length) out.push({ text: `${moving.length} ${mv}`, ink: null });
	if (n('healthy')) out.push({ text: `${n('healthy')} healthy`, ink: null });
	return out;
}

export type Column = {
	key: string; tier: TierKey;
	/** the wave number, only when the estate's prod has more than one wave */
	wave: number | null;
	counts: CountPart[];
	/** apps that need a look here, worst first */
	look: AppLine[];
	/** the apps healthy HERE (this wave's places), folded; a wave's fold opens in place, so its count is never compared with the whole tier's */
	healthy: AppLine[];
	/** the environment page's healthy section */
	healthyHref: string;
};
export type Stage = { tier: TierKey; href: string; cols: Column[] };
export type Pipeline = { stages: Stage[]; waves: number; empty: boolean; /** the card header's rollup: the estate's adverse counts (apps per column), the first column that fails */ rollup: CountPart[]; firstFailing: string | null };

/** every app's places, read once */
function allPlaces(hs: HomeState): { app: string; places: PlaceHold[] }[] {
	return apps(hs).items.map((a) => ({ app: a.app, places: placeHolds(a.app, hs) }));
}
/** the estate's prod waves: the highest wave of any app whose prod topology has more than one wave; 0 = no waves (Prod is one column) */
export function prodWaves(places: readonly PlaceHold[]): number {
	return Math.max(0, ...places.filter((p) => p.tier === 'prod' && p.wave?.multi).map((p) => p.wave!.wave));
}

function column(tier: TierKey, wave: number | null, rows: { app: string; places: PlaceHold[]; all: PlaceHold[] }[], causes: Causes): Column {
	const lines = rows.filter((r) => r.places.length).map((r) => appLine(r.app, r.places, causes, r.all)).sort(byLook);
	const look = lines.filter((l) => l.look !== 'healthy');
	return { key: wave ? `${tier}-w${wave}` : tier, tier, wave, counts: countParts(lines), look, healthy: lines.filter((l) => l.look === 'healthy'), healthyHref: `/envs/${tier}#healthy` };
}

export function environmentsPipeline(hs: HomeState): Pipeline {
	const all = allPlaces(hs), causes = causeIndex(hs);
	const waves = prodWaves(all.flatMap((a) => a.places));
	const stages: Stage[] = [];
	for (const tier of TIERS as readonly TierKey[]) {
		const here = all.map((a) => ({ app: a.app, places: a.places.filter((p) => p.tier === tier), all: a.places })).filter((a) => a.places.length);
		if (!here.length) continue;
		const cols = tier === 'prod' && waves > 1
			? Array.from({ length: waves }, (_, i) => column(tier, i + 1, here.map((a) => ({ app: a.app, places: a.places.filter((p) => (p.wave?.wave ?? 1) === i + 1), all: a.all })), causes))
			: [column(tier, null, here, causes)];
		stages.push({ tier, href: `/envs/${tier}`, cols });
	}
	const cols = stages.flatMap((s) => s.cols), looks = cols.flatMap((c) => c.look);
	const rollup = countParts(looks).filter((p) => p.ink);
	return { stages, waves: waves > 1 ? waves : 0, empty: !stages.length, rollup, firstFailing: cols.find((c) => c.look.some((l) => l.look === 'failing'))?.key ?? null };
}

export type HeldGroup = { cause: string; lines: AppLine[] };
export type EnvSections = {
	counts: CountPart[];
	failing: AppLine[];
	/** held apps grouped by cause ("Held by Business Hours Only · 3 apps"), the largest group first */
	held: HeldGroup[];
	moving: AppLine[];
	healthy: AppLine[];
	total: number;
};
/** one environment (a tier) or one region of prod, opened up: the same lines as its pipeline column, in sections */
export function envSections(hs: HomeState, tier: TierKey, region: string | null = null): EnvSections {
	const causes = causeIndex(hs);
	const lines = allPlaces(hs)
		.map((a) => ({ app: a.app, places: a.places.filter((p) => p.tier === tier && (!region || p.label === region)), all: a.places }))
		.filter((a) => a.places.length)
		.map((a) => appLine(a.app, a.places, causes, a.all))
		.sort(byLook);
	const groups = new Map<string, AppLine[]>();
	for (const l of lines.filter((x) => x.look === 'held')) {
		const c = l.cause ?? l.word;
		groups.set(c, [...(groups.get(c) ?? []), l]);
	}
	return {
		counts: countParts(lines),
		failing: lines.filter((l) => l.look === 'failing'),
		held: [...groups.entries()].map(([cause, ls]) => ({ cause, lines: ls })).sort((a, b) => b.lines.length - a.lines.length || a.cause.localeCompare(b.cause)),
		moving: lines.filter((l) => l.look === 'moving'),
		healthy: lines.filter((l) => l.look === 'healthy'),
		total: lines.length
	};
}
export const appsCount = (n: number) => plural(n, 'app');

export type EnvTarget = { kind: 'tier'; tier: TierKey } | { kind: 'region'; label: string };
/** `/envs/<name>` -> a target, or null (NotFound). Tier keys are the pipeline's stage links; `prod-<region>` one production region. */
export function resolveEnv(name: string, hs: HomeState): EnvTarget | null {
	if ((TIERS as readonly string[]).includes(name)) return { kind: 'tier', tier: name as TierKey };
	const m = /^prod-(.+)$/.exec(name);
	if (m && environments(hs).regions.some((r) => r.label === m[1])) return { kind: 'region', label: m[1] };
	return null;
}
/** `/envs/eu-west` is not a page, `/envs/prod-eu-west` is: the near match for NotFound */
export function suggestEnv(name: string, hs: HomeState): string | null {
	const n = name.toLowerCase();
	if (!n) return null;
	const names = [...(TIERS as readonly string[]), ...environments(hs).regions.map((r) => `prod-${r.label}`)];
	return names.find((x) => x !== n && (x.endsWith(`-${n}`) || x.startsWith(n) || n.startsWith(x))) ?? null;
}

export type EnvView = { name: string; title: string; tier: TierKey; region: string | null; banner: BannerModel | null; leadApp: string | null; s: EnvSections };
/** the environment page: its sections, and the #217 banner for the lead failure here (Rollouts' `bannerOf`, the rollout runway's pick) */
export function envView(hs: HomeState, name: string): EnvView | null {
	const t = resolveEnv(name, hs);
	if (!t) return null;
	const tier: TierKey = t.kind === 'tier' ? t.tier : 'prod';
	const region = t.kind === 'region' ? t.label : null;
	const s = envSections(hs, tier, region);
	if (!s.total && t.kind === 'tier' && !environments(hs).tiers.some((x) => x.key === tier)) return null;
	const rows: TRow[] = region ? rowsOf(hs, 'prod', region) : rollouts(hs).rows.filter((r) => r.tier === tier);
	const lead = runwayRow(byFailRank(rows.filter((r) => r.group === 'failed')));
	return { name, title: region ? `prod-${region}` : (TIER_NAME[tier] ?? tier), tier, region, banner: lead ? (({ ...b }) => ({ ...b, title: b.title.replace(` in ${region ? `prod-${region}` : tier}`, '').replace(` in ${tier}`, '') }))(bannerOf(lead)) : null, leadApp: lead?.app ?? null, s };
}

/**
 * r5-envs-apps (Luka 2026-11-30: "environments are ok but they create a weird disbalance on the screen"; AD r5 E2/E3). A column folds
 * only its IN-PROGRESS rows (deploying, checking, paused) behind "+N in progress", which opens in place. Failing, held and rolled-back
 * rows always show. `cap` is how many rows the column aims for (`rowCaps`: about as tall as its neighbours on the same row of the line).
 */
export const LOOK_CAP = 6;
export function capLook(look: readonly AppLine[], cap = LOOK_CAP): { shown: AppLine[]; more: AppLine[]; moreWord: string } {
	const fixed = look.filter((l) => l.look !== 'moving'), moving = look.filter((l) => l.look === 'moving');
	const keep = Math.max(0, cap - fixed.length);
	/* folding one row behind a "+1" line saves nothing: show it */
	if (moving.length <= keep + 1) return { shown: [...look], more: [], moreWord: '' };
	const more = moving.slice(keep);
	const shownSet = new Set([...fixed, ...moving.slice(0, keep)]);
	return { shown: look.filter((l) => shownSet.has(l)), more, moreWord: `+${more.length} ${movingWord(more).toLowerCase()}` };
}
/** each column's cap from the OTHER columns on its row of the line: as many rows as its tallest neighbour lists (at least 2, at most LOOK_CAP) */
export function rowCaps(rows: readonly (readonly Column[])[]): Map<string, number> {
	const m = new Map<string, number>();
	for (const row of rows) for (const c of row) {
		const nb = Math.max(0, ...row.filter((o) => o !== c).map((o) => o.look.length));
		m.set(c.key, Math.min(LOOK_CAP, Math.max(2, nb)));
	}
	return m;
}
