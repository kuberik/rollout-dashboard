/**
 * THE ONE APP STATE WORD. One app, one word, on every surface: the /apps card, the app page's header pill, the Builds ledger's
 * place words and the statement banner's tone all read their word and tone from here. Before this, the card folded the lane
 * (Held), the pill read the headline place's bake word (CHECKING, or DEPLOYED beside a held place) and the banner drew a rule hold
 * in blue info. Nobody keeps a private word table any more.
 *
 * Precedence is `severity.ts`'s one order (failed > stuck > approval > held > deploying > checking > rest), with one tie-break: a
 * paused bake is "Paused" and outranks a plain "Checking", so the card (lane order) and the pill (place order) pick the same place.
 * "Rolled back" (the controller reverted this app inside the last 24h, `autoRollbackView` + the rollout page's freshness rule) sits just above a settled "Deployed", in the held (amber) role.
 * A held place is never "Deployed" and never "Checking": a hold outranks anything that moves by itself.
 */
import { severityOf, severityRank } from './severity';

export type StateKey = 'failed' | 'stuck' | 'approval' | 'held' | 'paused' | 'deploying' | 'checking' | 'rolledBack' | 'rest';
export type StateRole = 'failing' | 'held' | 'deploying' | 'checking';
export type BannerSeverity = 'approval' | 'held' | 'checking' | 'info';

/** the key of ONE place or lane node: any spelling the product uses (`held-by-rule`, `held`, `awaiting-approval`, ...) plus whether a canary step waits for a person (`bakePaused`) */
export function stateKeyOf(state: string, bakePaused = false, rolledBack = false): StateKey {
	if (state === 'paused') return 'paused';
	const s = severityOf(state);
	if (s === 'failed') return 'failed';
	if (s === 'stuck') return 'stuck';
	if (s === 'approval') return 'approval';
	if (s === 'held') return 'held';
	if (s === 'deploying') return bakePaused ? 'paused' : 'deploying';
	if (s === 'checking') return bakePaused ? 'paused' : 'checking';
	return rolledBack ? 'rolledBack' : 'rest';
}

const RANK: Record<StateKey, number> = { failed: 0, stuck: 1, approval: 2, held: 3, deploying: 4, paused: 5, checking: 6, rolledBack: 7, rest: 8 };
/** the worst key of an app's places: the app's state */
export const worstKey = (keys: readonly StateKey[]): StateKey => keys.reduce<StateKey>((b, k) => (RANK[k] < RANK[b] ? k : b), 'rest');
export const appKeyOf = (places: readonly { state: string; bakePaused?: boolean; rolledBack?: boolean }[]): StateKey => worstKey(places.map((p) => stateKeyOf(p.state, p.bakePaused, p.rolledBack)));
export { severityRank };

/** the word of a key (the card prints it as is, the pill upper-cases it); `rest` has no word of its own: the caller says Deployed / Not deployed */
export const STATE_WORD: Record<Exclude<StateKey, 'rest'>, string> = { failed: 'Failing', stuck: 'Stuck', approval: 'Waiting', held: 'Held', paused: 'Paused', deploying: 'Deploying', checking: 'Checking', rolledBack: 'Rolled back' };
const ROLE: Partial<Record<StateKey, StateRole>> = { failed: 'failing', approval: 'held', held: 'held', paused: 'held', rolledBack: 'held', deploying: 'deploying', checking: 'checking' };

/** the app header pill for an app whose worst place moves or holds; null = nothing here overrides the tab's own word (failed keeps the tab's FAILED, a settled app its DEPLOYED / ROLLED BACK) */
export function pillOverride(key: StateKey): { word: string; role: StateRole } | null {
	if (key === 'failed' || key === 'stuck' || key === 'rest') return null;
	return { word: STATE_WORD[key].toUpperCase(), role: ROLE[key]! };
}

/** the statement banner's tone for a hold: a rule hold is the product's held tone, never blue info */
export function bannerSeverityOf(key: StateKey): BannerSeverity {
	return key === 'held' || key === 'paused' || key === 'rolledBack' ? 'held' : key === 'approval' ? 'approval' : key === 'checking' ? 'checking' : 'info';
}

/**
 * the word of the History tab's CURRENT row while it is in flight: a deploy whose canary step waits for a person reads Paused, not Deploying.
 * `stepPaused` is `stepPausedAt(href)` (the tab header's own signal) and is meant for the row of the deploy that is paused RIGHT NOW (history[0]); older rows never pass it.
 */
export const currentRowPaused = (bakeStatus: string | null | undefined, stepPaused: boolean): boolean =>
	bakeStatus === 'Deploying' && stateKeyOf('deploying', stepPaused) === 'paused';

/**
 * The key of ONE place as the change strip and the change page's pill draw it (`StageState`: `approval`, `held`, `paused`, ... are the strip's spellings of the
 * product's `awaiting-approval` / `held-by-rule`). The change page reads its state here, as /apps does through `appKeyOf`: a stage state that is not a
 * place of this change (`notreached`, `notaffected`, `replaced`) has no key (null).
 *
 * What the change's key is NOT: a place that already runs this build and holds a NEWER one reads `deployed` in the strip (the hold is the newer build's), so a
 * build whose last wave is still checking is CHECKING on its change page while the app, whose worst place holds 4.45, is HELD. Same product, two subjects.
 */
export const stageKeyOf = (state: string): StateKey | null =>
	state === 'notreached' || state === 'notaffected' || state === 'replaced' ? null : stateKeyOf(state === 'approval' ? 'awaiting-approval' : state === 'held' ? 'held-by-rule' : state);
/** the change's ONE key: the worst of its places' keys */
export const changeKeyOf = (states: readonly string[]): StateKey | null => {
	const ks = states.map(stageKeyOf).filter((k): k is StateKey => k !== null);
	return ks.length ? worstKey(ks) : null;
};
