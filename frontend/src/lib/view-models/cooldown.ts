/**
 * COOLDOWN: the words and the one read for a gate the cooldown controller owns (COOLDOWN-API.md sections 4, 6.3, 7).
 *
 * A cooldown gate holds a release until it is old enough. The controller computes the age and writes `status.gates[].nextChangeAt`
 * (the earliest instant a held release opens) and `message`; the dashboard never reimplements the clock, it only prints those.
 * Role: the "when" of a cooldown hold, beside GateRecord / Banner / chips. Reference: `formatOpensDay` for a deploy window, which
 * names a time of day; a cooldown opens days away, so this one names the date. Vocabulary: "Cooldown", "opens", "Skip cooldown". A leaf module.
 */
import { dateFormat, displayTimeZoneName } from '$lib/display-time';
import { displayTimeZone } from '$lib/timezone.svelte';

export const COOLDOWN_WORD = 'Cooldown';
export const COOLDOWN_BANNER_TITLE = 'Waiting for cooldown';
export const SKIP_COOLDOWN = 'Skip cooldown';

/** A rule the cooldown controller owns (a CooldownPolicy or ClusterCooldownPolicy): its skip reads "Skip cooldown". */
export const isCooldownRule = (rule: { kind?: string } | null | undefined): boolean => rule?.kind === 'CooldownPolicy' || rule?.kind === 'ClusterCooldownPolicy';

/** `Dec 27, 10:01 CET`, in the viewer's display zone (the zone is named, like every printed instant). Empty for an unparseable value. */
export function formatCooldownOpens(value: string | number | Date | null | undefined): string {
	if (value == null) return '';
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return '';
	const timeZone = displayTimeZone();
	const day = dateFormat('en-US', { timeZone, month: 'short', day: 'numeric' }).format(d);
	const time = dateFormat('en-US', { timeZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).format(d);
	const zone = displayTimeZoneName(d);
	return `${day}, ${time}${zone ? ' ' + zone : ''}`;
}

/** The held release's chip: `Cooldown · opens Dec 27, 10:01 CET`, or just `Cooldown` while the controller has not said when. */
export function cooldownChipText(nextChangeAt: string | null | undefined): string {
	const at = formatCooldownOpens(nextChangeAt);
	return at ? `${COOLDOWN_WORD} · opens ${at}` : COOLDOWN_WORD;
}
