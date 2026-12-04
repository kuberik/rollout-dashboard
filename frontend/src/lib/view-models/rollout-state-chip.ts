/**
 * The rollout object's state pill — the word and Chip role the Overview's
 * title line prints beside `name / build`. Pure so every rollout tab
 * (History, Logs, Gates, diff) prints the SAME word for the same entry:
 * a tab switch never changes what the header says about the object.
 * (Mirrors the Overview's `heroIdentity` snippet; §3.2 "an object page's
 * title pill is the object's state and is always present".)
 */
import { bakeTitle, bakeWord } from '$lib/bake-status';
import { bakePaused, type BakeHoldFields } from '$lib/bake-hold';
import { failedWord } from '$lib/components/new/state-words';
import { stateKeyOf, STATE_WORD } from './app-state-word';

export type StateChipRole = 'ready' | 'failing' | 'checking' | 'held' | 'deploying' | 'unranked';

/**
 * `hold`: the history entry's bake-hold fields. A bake whose clock is stopped by a not-Healthy check reads "paused" in the held role: ONE state word for the rollout on every tab.
 * `stepPaused`: a canary step of the deploy waits for a person (KruiseRollout `currentStepState === 'StepPaused'`): a Deploying rollout then reads "paused", never "deploying".
 * `failingNow`: a health check of this failed deploy fails right now. The word then is "failing" (`failedWord`, the one failure word); a deploy that failed with no check involved, or
 * whose checks have all recovered, stays "failed". The role is `failing` for both: a recovered failure is still a failed deploy, and the product's other chips (the Change page's
 * `issue` chip) keep the one danger role and let the word carry the difference.
 * `placeState`: the PLACE's state as the app page reads it (`appEnvState`: `held-by-rule`, `awaiting-approval`, ...). A place a rule or an approval holds reads Held / Waiting (`STATE_WORD`, the one word table), never "deployed": the newest history entry's bake is the build it RUNS, the hold is about the newer build. Undefined = the bake word alone.
 */
/** `rolledBack`: the controller rolled this place back inside the fresh window (`rolledBackAt`): a resting chip reads "rolled back" (held role), the
 *  word the strip, the site picker and /apps use for the same place (wavemark AD r3, truth), never "deployed". */
export function rolloutStateChip(bakeStatus: string | null | undefined, hold?: BakeHoldFields | null, failingNow = false, stepPaused = false, placeState?: string | null, rolledBack = false): {
	role: StateChipRole;
	label: string;
	title: string;
} {
	const s = bakeStatus ?? undefined;
	if (placeState === 'held-by-rule' || placeState === 'awaiting-approval') {
		const k = stateKeyOf(placeState);
		if (k !== 'rest') return { role: 'held', label: STATE_WORD[k].toLowerCase(), title: k === 'approval' ? 'A newer build waits for an approval' : 'A newer build is held by a rule' };
	}
	if (rolledBack && s === 'Succeeded') return { role: 'held', label: STATE_WORD.rolledBack.toLowerCase(), title: 'The controller rolled this place back to its last healthy build' };
	if (s === 'InProgress' && bakePaused(hold)) return { role: 'held', label: 'paused', title: 'The new version is live; the bake clock is stopped while a health check is not healthy' };
	/* a Kruise canary step waiting for a person while the deploy is in flight: the product's own word for it is Paused */
	if (s === 'Deploying' && stepPaused) return { role: 'held', label: 'paused', title: 'A canary step waits for a person to continue' };
	const role: StateChipRole =
		s === 'Succeeded'
			? 'ready'
			: s === 'Failed'
				? 'failing'
				: s === 'InProgress'
					? 'checking'
					: s === 'Deploying'
						? 'deploying'
						: 'unranked';
	const label = s === 'Succeeded' ? 'deployed' : s === 'Failed' ? failedWord(!failingNow).toLowerCase() : bakeWord(s);
	return { role, label, title: bakeTitle(s) };
}
