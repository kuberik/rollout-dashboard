import { stateWord } from '$lib/components/new/state-words';
import { HELD_BY_PIN } from './pin-hold';
import { cooldownChipText } from './cooldown';

/**
 * THE LEAD OF A HELD RELEASE CANDIDATE'S CHIP (rollout detail). A candidate that only an approval refuses reads the product's one approval word,
 * "Waiting for approval", as every row, banner and rail does, never "Held by a rule" (an approval is the one rule that has a person to ask).
 * Any other mix of gates keeps the count: "Held by a rule" / "Held by 3 rules". Pure; the page only renders it.
 */
export const heldChipPhrase = (gates: readonly { clears: string }[]): string => (gates.length === 1 ? 'by a rule' : `by ${gates.length} rules`);
type ChipGate = { clears: string; kind?: string; clearsAt?: string | null };
export function heldChipLead(gates: readonly ChipGate[], pinned = false): string {
	if (pinned) return HELD_BY_PIN;
	/* a candidate only a cooldown refuses says when it opens: "Cooldown · opens Dec 27, 10:01 CET" (the controller's nextChangeAt, never our own clock) */
	if (gates.length > 0 && gates.every((g) => g.kind === 'cooldown')) {
		const next = gates.map((g) => g.clearsAt).filter((t): t is string => !!t).sort()[0];
		return cooldownChipText(next);
	}
	if (gates.length > 0 && gates.every((g) => g.clears === 'person')) return stateWord('approval')!;
	return `Held ${heldChipPhrase(gates)}`;
}
