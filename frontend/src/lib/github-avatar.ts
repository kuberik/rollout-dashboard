/**
 * ⭐ THE ONE AVATAR LOOKUP BY LOGIN, SHARED ACROSS CALLERS THAT ONLY HAVE A
 * NAME. (qa11, 2026-10-11.) `danielreed` read with a real photo on
 * `CommitSummary`/`ChangeVersionModal` (both already had an `avatarUrl` the
 * API handed them for that login) and with the generated monogram on the
 * diff rail's two `<Avatar>` calls (the deploy's `triggeredBy.name` and the
 * commit's `author`) — the identical person, two renderings, because
 * neither call site checked whether the bare login it had WAS the
 * signed-in account `fetchGithubStatus` already names a picture for.
 *
 * `githubStatus` is the one source of "who is this, and what is their
 * picture" for the signed-in account — the same query `GithubConnectButton`
 * already reads to draw the navbar chip.
 *
 * ⭐ EVERY GITHUB LOGIN GETS ITS GITHUB PICTURE (2026-12-08, Luka: "activity
 * page seems to not be using profile images from github"). Only the
 * signed-in account used to get a photo; every other author drew initials,
 * while `CommitSummary` showed the same people's real photos from the commit
 * API's `avatarUrl`. A login that is not the viewer now resolves to GitHub's
 * public avatar for that login (the picture the commit API hands back), but
 * only when the dashboard talks to github.com, which the viewer's own
 * picture proves: it is served from `avatars.githubusercontent.com`. The
 * mock API and the static demo build hand the viewer a data URI, so they
 * never reach for a remote image (github-data.ts has the reason).
 */
const GITHUB_AVATAR_HOST = 'avatars.githubusercontent.com';
/** GitHub's own login rule: 1-39 letters, digits or single inner hyphens. A display name, an email or a `[bot]` name fails it. */
const GITHUB_LOGIN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
/** One size for every call (the largest avatar is 32px, drawn at 2x), so the browser fetches each person once. */
const AVATAR_PX = 64;

const servedByGithub = (url: string): boolean => {
	try {
		return new URL(url).hostname === GITHUB_AVATAR_HOST;
	} catch {
		return false;
	}
};

/** GitHub's public picture for a login, or undefined when the string cannot be a login. */
export function githubAvatarUrl(login: string): string | undefined {
	return GITHUB_LOGIN.test(login) ? `https://${GITHUB_AVATAR_HOST}/${encodeURIComponent(login)}?s=${AVATAR_PX}` : undefined;
}

type Status = { login?: string | null; avatarUrl?: string | null } | null | undefined;

/** The picture for a GitHub login (a commit or PR author): the signed-in account's own, else GitHub's public one. */
export function avatarForLogin(login: string | null | undefined, status: Status): string | undefined {
	if (!login || !status?.avatarUrl || !status.login) return undefined;
	if (login.toLowerCase() === status.login.toLowerCase()) return status.avatarUrl;
	return servedByGithub(status.avatarUrl) ? githubAvatarUrl(login) : undefined;
}

/**
 * The picture for a Kubernetes identity (a deploy's `triggeredBy`, an approver): the signed-in account's own when the
 * name is that login, otherwise none. The name is the cluster's user name, not a GitHub login, so GitHub's picture for
 * the same string could be a stranger's face.
 */
export function avatarForActor(name: string | null | undefined, status: Status): string | undefined {
	if (!name || !status?.avatarUrl || !status.login) return undefined;
	return name.toLowerCase() === status.login.toLowerCase() ? status.avatarUrl : undefined;
}
