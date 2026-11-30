/**
 * THE /activity FEED ROW'S STATE (round 5, lane activity, 2026-11-30). Luka: "remove these colored status message or at least change it
 * somehow. it's very crude as is". The row used to colour a whole sentence ("failed its health check" in red, "is deploying" in blue).
 * Now the state is ONE neutral word in the fg ink plus ONE small filled mark (WaveMark's 10px disc, the dot every strip and bead draws);
 * only the mark carries hue.
 *
 * Words: the in-flight / held / rolled-back words are `app-state-word.ts`'s STATE_WORD (one word per state, every surface). An event
 * that finished reads its past tense: Deployed, Promoted, Failed, Approved, Pinned. A failed health check reads "Failed"; the cause
 * (health check vs deploy) moves to the mark's label (`feedMarkLabel`) and the row's details.
 *
 * Marks: done = the success dot, a deploy that settled. Failing now = the danger disc; a current failure whose checks are OK again =
 * the danger ring (`recovered`); a superseded failure = the gray resolved dot (history, not alarm). Deploying / checking keep their
 * own dots, held / paused / rolled back the held amber (STATE_WORD's held role).
 */
import { STATE_WORD } from './app-state-word';
import { activityVerb, type ActivityKind } from './activity-verb';
import type { MarkKind } from './wave-mark';

const WORD: Record<ActivityKind, string> = {
	deployed: 'Deployed',
	promoted: 'Promoted',
	rolledBack: STATE_WORD.rolledBack,
	failed: 'Failed',
	failedHealthCheck: 'Failed',
	deploying: STATE_WORD.deploying,
	checking: STATE_WORD.checking,
	paused: STATE_WORD.paused,
	held: STATE_WORD.held,
	approved: 'Approved',
	pinned: 'Pinned'
};

/** the row's one state word, neutral ink */
export const feedWord = (kind: ActivityKind): string => WORD[kind];

export type FeedMark = MarkKind | 'resolved';

/**
 * The row's mark. `markLive`: the failure is still the rollout's current state (else it is superseded: resolved gray).
 * `recovered`: a current failure whose health checks are all OK again (the ring). Unknown recovery stays the solid disc.
 */
export function feedMark(kind: ActivityKind, opts: { markLive: boolean; recovered: boolean }): FeedMark {
	switch (kind) {
		case 'failed':
		case 'failedHealthCheck':
			if (!opts.markLive) return 'resolved';
			return opts.recovered ? 'recovered' : 'failed';
		case 'deploying':
			return 'deploying';
		case 'checking':
			return 'checking';
		case 'paused':
		case 'held':
		case 'rolledBack':
			return 'held';
		default:
			return 'done';
	}
}

/** the mark's accessible label: the full phrase the word shortens ("failed its health check"), so the cause is never lost */
export const feedMarkLabel = (kind: ActivityKind): string => {
	const v = activityVerb(kind).appVerb;
	return v.charAt(0).toUpperCase() + v.slice(1);
};
