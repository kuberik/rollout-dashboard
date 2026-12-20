/**
 * COOLDOWN: the words and the one read for a gate the cooldown controller owns (COOLDOWN-API.md sections 4, 6.3, 7).
 *
 * A cooldown gate holds a release until it is old enough. The controller computes the age and writes the live reason on the gate's
 * `gate.kuberik.com/description` annotation ("0.10.2 is 1 day old; cooldown needs 7 days (opens Dec 29 08:01 UTC)"), the same
 * annotation dependency and schedule gates use; the dashboard never computes the clock, it prints that text (`ClassifiedGate.reason`).
 * Vocabulary: "Cooldown", "Waiting for cooldown", "Skip cooldown". A leaf module.
 */

export const COOLDOWN_WORD = 'Cooldown';
export const COOLDOWN_BANNER_TITLE = 'Waiting for cooldown';
export const SKIP_COOLDOWN = 'Skip cooldown';

/** A rule the cooldown controller owns (a CooldownPolicy or ClusterCooldownPolicy): its skip reads "Skip cooldown". */
export const isCooldownRule = (rule: { kind?: string } | null | undefined): boolean => rule?.kind === 'CooldownPolicy' || rule?.kind === 'ClusterCooldownPolicy';
