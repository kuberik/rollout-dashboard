/**
 * ?opt=film (app page r5, Luka 2026-12-04: "the strip must use the same word as the ledger for the same place"): the ONE source of what a
 * ledger place row says. PlaceRow prints `word`; the app page's environment strip (PromotionLane `ledger`) prints the same word and draws
 * `mark` for the same place, so a place never reads "Deployed" up top and "Healthy" in the ledger.
 */
import type { MarkSiteState } from '$lib/view-models/wave-mark';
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
