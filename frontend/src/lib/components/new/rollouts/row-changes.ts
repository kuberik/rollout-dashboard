/**
 * THE CHANGES A /rollouts ROW IS ABOUT (r5 rollouts lane, 2026-11-30). Luka: "the messages are pretty weird, i guess it's not clear that it's related
 * to a change. also what happens when it's rolling out more than one change?"
 *
 * A row is phrased as a change moving through a place: it LEADS with the change (`title`), and when the release carries several changes it says how
 * many ("3 changes") and lists them all on expand, each with its PR number and author. No fact is invented here:
 *   - the commits are `rowCommits` (data.ts): the tabs' own release ranges, so the row and the Overview's "N commits" agree;
 *   - each commit is named by its PR identity when it has one (`buildIdentity`, what /changes prints), else by its short sha and commit subject;
 *   - the lead title is the build's own title, the same one the banner and the Overview headline print (the range head's change).
 */
import { buildIdentity, buildOf, buildInQuestionFacts, deployedBuild, personName, isViewer, avatarSrc, personOf, rowCommits, type TRow } from '../data';
import { changePath } from '$lib/pr-ref';

export type RowChange = {
	key: string;
	/** "#142" for a PR, else the short sha */
	ref: string;
	pr: boolean;
	title: string;
	/** the person's display name, "You" for the viewer, null when unknown */
	person: string | null;
	you: boolean;
	src: string | null;
	/** the change page, when the change resolves to one */
	href: string | null;
};
/** a place's row, or just the place (the rollout Overview's header: no group = the build it runs now) */
export type Place = Pick<TRow, 'href' | 'app' | 'version'> & { group?: TRow['group']; stillChecking?: boolean };
export type RowChanges = { title: string | null; head: RowChange | null; items: RowChange[]; n: number };

const OWNER_OF = (href: string | null): string | null => (href ? /github\.com\/([^/]+)\//.exec(href)?.[1] ?? null : null);

function changeOf(c: { sha: string; title: string; author: string | null }, href: string): RowChange {
	const idn = buildIdentity(c.sha, href);
	const login = idn?.author ?? c.author;
	const you = isViewer(login);
	const owner = OWNER_OF(idn?.href ?? null);
	const page = idn && owner ? (idn.pr ? changePath(owner, idn.repo, { number: idn.pr }) : changePath(owner, idn.repo, { sha: c.sha })) : null;
	return {
		key: c.sha,
		ref: idn?.pr ? `#${idn.pr}` : c.sha,
		pr: !!idn?.pr,
		title: idn?.title ?? c.title,
		person: you ? 'You' : personName(login),
		you,
		src: you ? null : avatarSrc(personOf(login)) ?? null,
		href: page
	};
}

/** the row's lead change title: a held / waiting place leads with the build that waits (the build in question), every other place with the build it runs */
export function rowTitle(r: Place): string | null {
	if ((r.group === 'held' || r.group === 'approval') && !r.stillChecking) return buildInQuestionFacts(r)?.title ?? null;
	return buildIdentity(buildOf(r), r.href)?.title ?? deployedBuild(r).title ?? null;
}

/** the changes of one list row (or one place, for the Overview header), lead change first; `n` counts them (1 when only the title is known) */
export function rowChanges(r: Place): RowChanges {
	const title = rowTitle(r);
	const commits = (r.group === 'held' || r.group === 'approval') && r.stillChecking ? rowCommits({ ...r, group: 'moving' }) : rowCommits(r);
	const items = (commits ?? []).map((c) => changeOf(c, r.href)).reverse();
	/* the lead is the change whose title the row prints; the others follow newest first */
	const i = title ? items.findIndex((x) => x.title === title) : -1;
	const head = i >= 0 ? items[i] : items[0] ?? null;
	const ordered = head ? [head, ...items.filter((x) => x !== head)] : items;
	return { title: title ?? head?.title ?? null, head, items: ordered, n: Math.max(ordered.length, title ? 1 : 0) };
}
