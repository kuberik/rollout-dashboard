/**
 * ONE STATE WORD FOR A ROW OF THE NAMESPACE PAGE. Role: the word at the right of a rollout row
 * ("Deployed", "Held", "Failing"), in the product's state vocabulary (state-words.ts).
 * Truth rule: a rollout held by a gate/rule is "Held", never "Deployed", even though its last
 * deploy succeeded. Order: failing, in motion, held, rolled back, pinned, then the at-rest word.
 */
import { stateWord, stateInk } from '$lib/components/new/state-words';
import type { RolloutsPage, StrandRow } from '$lib/components/new/rollouts-page';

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

/** `<ns>/<name>` of a rollout href (`/rollouts/<cluster>/<ns>/<name>` or `/rollouts/<ns>/<name>`). */
export const keyOfHref = (href: string): string => href.split('?')[0].split('/').filter(Boolean).slice(-2).join('/');

export type NsReason = { held?: StrandRow; failure?: string };

/**
 * The reason lines, from the SAME model /rollouts draws: a held row's typed lead + rest (`strandRow`,
 * "Held by Business hours · Releases when the deploy window opens") and a failed row's check line
 * (`failureReason().line`, "<check>: 1 test failed"). Keyed by `<ns>/<name>`.
 */
export function reasonsOf(P: RolloutsPage): Map<string, NsReason> {
	const m = new Map<string, NsReason>();
	for (const g of P.groups)
		if (g.key === 'held') for (const r of g.rows) m.set(keyOfHref(r.href), { ...m.get(keyOfHref(r.href)), held: r });
	const failed = [P.banner?.row, ...P.attention.map((a) => a.row)].filter((r) => r && r.group === 'failed');
	for (const r of failed) {
		const line = r!.failure?.line;
		if (line) m.set(keyOfHref(r!.href), { ...m.get(keyOfHref(r!.href)), failure: line });
	}
	return m;
}
