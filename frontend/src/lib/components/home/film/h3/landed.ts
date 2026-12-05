/**
 * LANDED, LAST 24 HOURS (?next=landed, Luka 2026-12-04 18:27 "up next: not sure what it does ... could we put anything else?"). "What shipped today?":
 * the changes, yours and the team's, that reached their last env (prod) on the calendar day, newest first. Read from the one classification
 * /changes and Home use (changes-page.ts classifyChanges, state 'landed'); "today" is home-page.ts landedToday's rule (the ride's or change's
 * clock), over the last 24 hours rather than the calendar day, so the card is not empty every morning. Same size at 10 or 1,000 deploys: capped rows plus "+N".
 */
import { classifyChanges, type PChange } from '$lib/components/new/changes-page';
import { allChanges } from '$lib/components/new/changes-scope';
import { ago, type HomeState } from '$lib/components/new/data';
import { serviceOf, changeRef, type ChangeRef } from '$lib/components/new/identity/identity';

export type LandedRow = { key: string; title: string; app: string; more: number; ref: ChangeRef | null; author: string | null; href: string; at: number; age: string };

const sinceOf = (p: PChange): string => p.ride.since ?? p.c.since ?? '';

export function landedRecent(hs: HomeState, cap = 5): { rows: LandedRow[]; more: number; total: number } {
	const { mineP, teamP } = classifyChanges(hs);
	/* membership = /changes' "Landed 24h" list, so the card and the list it links to always count the same changes */
	const landedKeys = new Set(allChanges(hs).landed.map((l) => l.key));
	const seen = new Set<string>();
	const all = [...mineP, ...teamP]
		.filter((p) => p.state === 'landed' && landedKeys.has(p.c.key))
		.filter((p) => (seen.has(p.c.key) ? false : (seen.add(p.c.key), true)))
		.map((p): LandedRow => ({
			key: p.c.key, title: p.c.title, ...serviceOf(p),
			ref: changeRef({ prNumber: p.c.prNumber ?? null, prHref: p.c.prHref ?? null, commitHref: p.c.commitHref ?? null, ref: p.ref, repo: p.c.repo }),
			/* a mixed list (yours and the team's): every row names its author, the viewer as "you" (ChangeIdentity), never a blank slot */
			author: p.c.author ?? p.c.who ?? null,
			href: p.c.changeHref ?? p.c.href, at: Date.parse(sinceOf(p)), age: ago(sinceOf(p))
		}))
		.sort((a, b) => b.at - a.at);
	return { rows: all.slice(0, cap), more: Math.max(0, all.length - cap), total: all.length };
}
