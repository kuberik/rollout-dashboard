/**
 * ⛔ THE PAGE WHOSE JOB IS HISTORY WAS THE ONE PAGE THAT HID THE ROLLBACK.
 *
 * Measured on the live hub 2026-08-30, `hello-world-prod/hello-world-app`:
 * five deploys, five green ticks, five `Succeeded` badges, a header reading
 * **100% success** — and TWO of the five moved production BACKWARDS.
 *
 *     idx 0  991829b  release 5   ← 14 releases back from what it replaced
 *     idx 1  0afab6f  release 19
 *     idx 2  51b976a  release 0   ← 7 releases back from what it replaced
 *     idx 3  aa17645  release 7
 *     idx 4  51b976a  release 0
 *
 * `/` and `/rollouts` both flag that state AT REST (`rollout-cards.ts::
 * detectRollback` / `cardStateMark`). The history tab said the word only
 * inside an expanded row — and the audit string it printed there said
 * "Pinned version", which loses the rollback entirely.
 *
 * ⛔ WHY THIS IS NOT `detectRollback`. That function answers ONE question —
 * "is this rollout, right now, running something older than what it replaced?"
 * — and it is deliberately keyed to `history[0]` vs `history[1]`, because that
 * is the only pair a LIST card can draw. A history page has to ask the same
 * question of EVERY adjacent pair. Same rule, applied n times.
 *
 * `rollout-cards.ts` is the definition of record and is NOT duplicated here in
 * spirit: `history-marks.test.ts` asserts `deployActs(r)[0]` and
 * `detectRollback(r)` agree on every fixture, so the two can never drift into
 * telling an operator two different stories about the same deploy.
 *
 * ⚠️ IT RETURNS `null` RATHER THAN GUESSING — same contract as `detectRollback`.
 * `availableReleases` is the controller's oldest→newest ordering and it is the
 * ONLY ordering there is; a version that has aged out of it, or a hand-written
 * tag that was never in it, has no position, and an absent record is not an
 * observation. Timestamps cannot substitute: they order the DEPLOYS, never the
 * RELEASES.
 */

import { availableReleases } from '$lib/releases/registry.svelte';
import type { Rollout } from '../types';
import { getDisplayVersion } from './utils';

/**
 * The CRD's own default (`spec.versionHistoryLimit`'s `@default 10`). Used
 * only when the field is genuinely absent from the payload — every real
 * rollout has it set by the API server's own defaulting.
 */
const DEFAULT_VERSION_HISTORY_LIMIT = 10;

/**
 * ⛔ TRUE WHEN `status.history` MAY HAVE BEEN TRUNCATED. (2026-09-03,
 * operator-walk finding 13.) `spec.versionHistoryLimit` bounds the array; once
 * the rollout has deployed that many times, every new entry evicts the
 * oldest. At that point the array's own length cannot tell an eviction apart
 * from "this rollout has simply never deployed more than the limit" — both
 * produce an array exactly at the cap. Below the cap, the history is provably
 * COMPLETE: there has never been more to keep, so nothing has ever been
 * evicted.
 */
export function historyAtLimit(r: Rollout | null | undefined): boolean {
	const history = r?.status?.history ?? [];
	const limit = r?.spec?.versionHistoryLimit ?? DEFAULT_VERSION_HISTORY_LIMIT;
	return history.length >= limit;
}

/**
 * How many entries past `spec.versionHistoryLimit` the controller kept because
 * their build is held (auto-rollback: a failed bake's newest entry per tag stays
 * past the limit so the hold survives, rollout-controller trimHistory). Those
 * entries sit after a gap: `history[limit-1]` and later are NOT adjacent deploys,
 * so neither "what it replaced" nor "the last N deploys" may be read across them.
 */
export function heldPastLimit(r: Rollout | null | undefined): number {
	const history = r?.status?.history ?? [];
	const limit = r?.spec?.versionHistoryLimit ?? DEFAULT_VERSION_HISTORY_LIMIT;
	return Math.max(0, history.length - limit);
}

/** What one history entry DID, relative to the entry it replaced. */
export type DeployAct =
	| {
			kind: 'rollback';
			/** How many releases backwards, in `availableReleases` positions. */
			by: number;
			from: string;
			to: string;
			/** The product's word, for a chip at rest. */
			word: string;
			/** One sentence stating what happened, for a title and for `sr-only`. */
			sentence: string;
	  }
	| { kind: 'forward'; by: number; from: string; to: string; word: string; sentence: string }
	| { kind: 'redeploy'; word: string; sentence: string }
	/**
	 * ⛔ NOT THE SAME THING AS `null`. (2026-09-03, operator-walk finding 13.)
	 * This is the oldest SURVIVING entry, and `historyAtLimit` says an older
	 * one may have been evicted before it. Its "from" is genuinely
	 * unrecoverable — not "nothing preceded it", which is what `null` still
	 * means for a rollout whose whole lifetime fits in the window. A rollback
	 * un-labels itself the moment its predecessor ages out if this case is
	 * folded into `null`: the entry silently reads as an ordinary, unremarkable
	 * deploy instead of an unanswerable question. `rollbackCount` does not
	 * count it either way — "unknown" is not "not a rollback".
	 */
	| { kind: 'unknown'; word: string; sentence: string }
	/** No predecessor, and the history is provably complete — say nothing. */
	| null;

// The OCI tag identifies a release; `version` is the display form. Real cluster
// payloads carry both. Same accessor as `rollout-cards.ts::releaseKey`, which
// is module-private there.
function releaseKey(v: { tag?: string; version?: string } | undefined): string | null {
	return v?.tag || v?.version || null;
}

/* changes-why perf: release key -> FIRST position (what `keys.indexOf` returned), once per catalogue array instead of once per deployActs call */
const POSITIONS = new WeakMap<object, Map<string, number>>();
function positionsOf(releases: readonly { tag?: string; version?: string }[]): Map<string, number> {
	let m = POSITIONS.get(releases);
	if (!m) {
		m = new Map();
		releases.forEach((x, i) => { const k = releaseKey(x); if (k && !m!.has(k)) m!.set(k, i); });
		POSITIONS.set(releases, m);
	}
	return m;
}
/* changes-why perf: a rollout's acts are read by every reader of a derivation (the home model's overrides, the cards, the history tab); the sentences of ten
   entries x a thousand rollouts were rebuilt each time. Memoised on what the result is a function of: the history array (its length and head entry, since the
   mock's approvals edit it in place), the catalogue array, and the retention limit. */
const ACTS = new WeakMap<object, { releases: unknown; len: number; head: unknown; limit: unknown; acts: DeployAct[] }>();
/**
 * One act per history entry, index-aligned with `rollout.status.history`.
 * The oldest entry is `null` when the history is provably complete (below
 * `spec.versionHistoryLimit`), or `{ kind: 'unknown' }` when it might not be
 * — see `historyAtLimit` and the `DeployAct` doc above.
 */
export function deployActs(r: Rollout | null | undefined): DeployAct[] {
	const history = r?.status?.history ?? [];
	const releases = availableReleases(r) ?? EMPTY_RELEASES;
	const hit = history.length ? ACTS.get(history) : undefined;
	if (hit && hit.releases === releases && hit.len === history.length && hit.head === history[0] && hit.limit === r?.spec?.versionHistoryLimit) return hit.acts;
	const acts = deployActsOf(r, history, releases);
	if (history.length) ACTS.set(history, { releases, len: history.length, head: history[0], limit: r?.spec?.versionHistoryLimit, acts });
	return acts;
}
const EMPTY_RELEASES: never[] = [];
function deployActsOf(r: Rollout | null | undefined, history: NonNullable<NonNullable<Rollout['status']>['history']>, releases: NonNullable<ReturnType<typeof availableReleases>>): DeployAct[] {
	const pos = positionsOf(releases);

	const limit = r?.spec?.versionHistoryLimit ?? DEFAULT_VERSION_HISTORY_LIMIT;
	const kept = heldPastLimit(r) > 0;

	return history.map((entry, i) => {
		if (kept && i >= limit) {
			// Kept past the limit for its hold; the deploy before it was evicted.
			const to = getDisplayVersion(entry.version);
			return {
				kind: 'unknown' as const,
				word: 'Unknown',
				sentence: `What ${to} replaced is unknown — this entry is kept past the retention limit because automatic deploys still skip this build.`
			};
		}
		// Past the contiguous window the next entry is a kept hold, not the predecessor.
		const prev = kept && i === limit - 1 ? undefined : history[i + 1];
		if (!prev) {
			// The oldest entry the array still holds. If retention could have
			// evicted one before it, its "from" is unknown — say so, rather than
			// letting it read as an ordinary deploy with nothing behind it.
			if (historyAtLimit(r)) {
				const to = getDisplayVersion(entry.version);
				return {
					kind: 'unknown' as const,
					word: 'Unknown',
					sentence: `What ${to} replaced is unknown — it is the oldest deploy the retained history (last ${Math.min(history.length, r?.spec?.versionHistoryLimit ?? DEFAULT_VERSION_HISTORY_LIMIT)}) still holds.`
				};
			}
			return null;
		}
		const nowKey = releaseKey(entry.version);
		const prevKey = releaseKey(prev.version);
		if (!nowKey || !prevKey) return null;

		const from = getDisplayVersion(prev.version);
		const to = getDisplayVersion(entry.version);

		if (nowKey === prevKey) {
			return {
				kind: 'redeploy' as const,
				word: 'Redeployed',
				sentence: `Redeployed the same release, ${to}.`
			};
		}

		const nowIdx = pos.get(nowKey) ?? -1;
		const prevIdx = pos.get(prevKey) ?? -1;
		if (nowIdx === -1 || prevIdx === -1) return null;

		const by = Math.abs(prevIdx - nowIdx);
		const plural = by === 1 ? '' : 's';
		if (nowIdx < prevIdx) {
			return {
				kind: 'rollback' as const,
				by,
				from,
				to,
				word: 'Rolled back',
				sentence: `Rolled back ${by} release${plural}: ${from} → ${to}.`
			};
		}
		return {
			kind: 'forward' as const,
			by,
			from,
			to,
			word: 'Moved forward',
			sentence: `Moved forward ${by} release${plural}: ${from} → ${to}.`
		};
	});
}

/**
 * How many of these deploys went backwards. This is the number the history
 * header's `100% success` was standing in front of: a rollback IS a successful
 * deploy, so a success rate can never contain it, and the two facts have to be
 * stated side by side.
 */
export function rollbackCount(r: Rollout | null | undefined): number {
	return deployActs(r).filter((a) => a?.kind === 'rollback').length;
}

/**
 * ⭐ A DEFAULT IS NOT A NOTE. (2026-09-03, operator-walk finding P11.)
 *
 * `entry.message` reads as if a person had typed it — the History tab's own
 * `Recorded note` label already said so once, in the comment beside the row
 * this module now covers (*"it is an audit RECORD, not the page's account of
 * what happened"*). What that fix did not do is tell the two apart: a BLANK
 * reason field does not stay blank, it becomes the CONTROLLER's own
 * boilerplate — `rollout-dashboard/main.go`'s `/pin`, `/force-deploy` and
 * `/change-version` handlers all fill an empty `explanation`/`message` field
 * with one of a closed set of defaults before it ever reaches
 * `history[].message`:
 *
 *   · `/pin` (no version)        → `Cleared version pin`
 *   · `/pin` (a version)         → `Pinned to version <tag>`
 *   · `/force-deploy`            → `Force deploy version <tag>`
 *   · `/change-version` (pin)    → `Pinned version`
 *   · `/change-version` (unpin)  → `Force deploy`
 *
 * A reader who rolled back with a blank reason field and later opens History
 * sees `Recorded note: Pinned version` and reasonably reads it as something a
 * colleague typed — the exact defect the finding names (*"a blank reason
 * field yields `Pinned version` after Roll back"*). `isSystemDefaultNote`
 * recognises exactly this closed set, by JOIN on the controller's own literal
 * strings — never a guess, never "any short message" — so a genuine note
 * that happens to read `Force deploy` verbatim would still be misclassified
 * only if a person typed the controller's own boilerplate by coincidence,
 * which is the same class of edge every string-literal join in this product
 * accepts (see `blocking-story.ts`'s own `⛔ NEVER PATTERN-MATCH THE NAME`
 * for the one this is NOT — a generated ID varies per object, these strings
 * do not).
 */
const SYSTEM_DEFAULT_NOTES: RegExp[] = [
	/^Cleared version pin$/,
	/^Pinned version$/,
	/^Force deploy$/,
	/^Pinned to version /,
	/^Force deploy version /
];

export function isSystemDefaultNote(message: string | null | undefined): boolean {
	if (!message) return false;
	return SYSTEM_DEFAULT_NOTES.some((re) => re.test(message));
}

/**
 * The default, said as a fact about the SYSTEM rather than read as a note —
 * `Force deploy` (a title-cased control label) becomes `force deploy` (a
 * lowercase clause after "System"), same words, so the printed sentence
 * cannot disagree with the raw value a reviewer can still find in the API
 * response. Only meaningful when `isSystemDefaultNote(message)` is true.
 */
export function systemNoteDescription(message: string): string {
	return message.charAt(0).toLowerCase() + message.slice(1);
}
