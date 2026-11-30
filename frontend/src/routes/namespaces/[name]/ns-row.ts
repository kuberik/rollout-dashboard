/**
 * ONE STATE WORD FOR A ROW OF THE NAMESPACE PAGE. Role: the word at the right of a rollout row
 * ("Deployed", "Held", "Failing"), in the product's state vocabulary (state-words.ts).
 * Truth rule: a rollout held by a gate/rule is "Held", never "Deployed", even though its last
 * deploy succeeded. Order: failing, in motion, held, rolled back, pinned, then the at-rest word.
 */
import { stateWord, stateInk } from '$lib/components/new/state-words';

export type NsRowWord = { word: string; ink: string };

export function nsRowWord(
	bakeStatus: string | undefined,
	o: { held?: boolean; rolledBack?: boolean; pinned?: boolean; hasVersion?: boolean } = {}
): NsRowWord {
	const of = (kind: string) => ({ word: stateWord(kind)!, ink: stateInk(kind) });
	if (bakeStatus === 'Failed') return of('failed');
	if (bakeStatus === 'Deploying') return of('deploying');
	if (bakeStatus === 'InProgress') return of('checking');
	if (o.held) return of('held');
	if (o.rolledBack) return { word: 'Rolled back', ink: 'text-fg-muted' };
	if (o.pinned) return { word: 'Pinned', ink: 'text-fg-muted' };
	if (o.hasVersion === false) return { word: 'Not deployed', ink: 'text-fg-subtle' };
	return { word: 'Deployed', ink: 'text-fg-muted' };
}
