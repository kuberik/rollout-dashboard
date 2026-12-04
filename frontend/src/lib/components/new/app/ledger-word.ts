/**
 * ?opt=film (app page r5, Luka 2026-12-04: "the strip must use the same word as the ledger for the same place"): the ONE source of what a
 * ledger place row says. PlaceRow prints `word`; the app page's environment strip (PromotionLane `ledger`) prints the same word and draws
 * `mark` for the same place, so a place never reads "Deployed" up top and "Healthy" in the ledger.
 */
import type { MarkSiteState } from '$lib/view-models/wave-mark';
import type { ToneState } from '$lib/view-models/state-tone';
import type { PlaceHold, TRow } from '../data';
import { markOf, markRecoveredOf } from '../rollout-view';
import { stateWord } from '../state-words';
import { placeWord, type PlaceWait } from './app-model';

export type LedgerPlace = { word: string; mark: MarkSiteState; recovered: boolean };

/** the film ledger's word and mark for one place (PlaceRow `film`): a place its order started on reads "Waiting"; an approval reads the compact
 *  "Waiting" (its mark says approval); a place at rest reads "Healthy" whatever build it runs; every other state its own word */
export function ledgerPlace(row: TRow, place: Pick<PlaceHold, 'state'> & { bakePaused?: boolean }, pinned: boolean, wait: PlaceWait | null): LedgerPlace {
	const m = markOf(row);
	const recovered = markRecoveredOf(row);
	const mark: MarkSiteState = pinned ? 'held' : row.group === 'rest' ? 'done' : m === 'approval' ? (row.needsYou ? 'approval-yours' : 'approval') : m;
	const base = placeWord(place, pinned, !!row.needsYou, !!row.failure?.recovered);
	const word = wait && !pinned && row.group !== 'rest' ? 'Waiting' : !pinned && m === 'approval' && row.group !== 'rest' ? (stateWord('approval', { compact: true }) ?? base) : base;
	return { word, mark, recovered };
}

const WORST: ToneState[] = ['failed', 'recovered', 'held', 'checking', 'deploying', 'done'];
/** ?opt=film AD r3 B2 + r4 B1: a build's mark (the film's state dot, film5 buildsPanel BMARK) is the worst state among the places that run it.
 *  An approval gives the build no colour (Luka 2026-12-04: a waiting approval is ONE drawing, the person glyph on its place): it is a request
 *  for the NEXT build, the place runs this one at rest, so the build takes its other places' state ("done" when none). */
export function buildTone(views: { row: TRow; pinned?: boolean }[]): ToneState {
	let best: ToneState = 'done';
	for (const v of views) {
		const r = v.row, m = markOf(r);
		if (!v.pinned && r.group !== 'rest' && m === 'approval') continue;
		const t: ToneState = v.pinned ? 'held' : r.group === 'rest' ? 'done' : m === 'failed' ? (markRecoveredOf(r) ? 'recovered' : 'failed') : m;
		if (WORST.indexOf(t) < WORST.indexOf(best)) best = t;
	}
	return best;
}
