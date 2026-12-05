/**
 * IDENTITY: ONE SPELLING PER OBJECT (Luka 2026-12-04, exp/identity). Binding convention, written out in `lib/CLAUDE.md`
 * ("Identity: one spelling per object") and FILM-BAR.md:
 *
 * - SERVICE = AppGlyph + app name, always (`AppIdentity`). The repo only where repo != app, or on the change page.
 * - CHANGE  = title, then ONE meta line in ONE order: app · #PR (linked to GitHub; a short sha only for a direct commit with no PR)
 *             · the author (avatar + name; omitted in "Your changes", where it is the viewer) (`ChangeIdentity`).
 * - VERSION (5.8.0-62) only on rollout and app pages, never beside a change title.
 * - MONO only for a sha and a version. A countdown ("in 2d 20h"), a #PR, an age: the sans face, tabular figures.
 * - CHANGE ROWS share one grid (`ChangeRow`): glyph | title + meta | ENV tag · state mark (· word) | time, right-aligned.
 *
 * This file is the pure half: the ref and the person, worked out once so every page prints the same thing for the same change.
 */

/** A change's ref as the meta line prints it: the PR number (sans, links to the PR) or, for a direct commit, the short sha (mono). */
export type ChangeRef = { label: string; href: string | null; kind: 'pr' | 'sha' };

const SHA = /^[0-9a-f]{7,40}$/i;
const PR = /^(?:[\w.-]+)?#(\d+)$/;

/** owner/repo from "github.com/owner/repo", "owner/repo" or a GitHub URL; null when it is a bare name */
export function repoPath(repo: string | null | undefined): string | null {
	if (!repo) return null;
	const m = repo.replace(/^https?:\/\//, '').replace(/^github\.com\//, '').match(/^([\w.-]+)\/([\w.-]+)/);
	return m ? `${m[1]}/${m[2]}` : null;
}

/** the repo's last segment, the name it shares with an app when the two are the same thing */
export const repoName = (repo: string | null | undefined): string => (repo ?? '').split('/').filter(Boolean).pop() ?? '';

/** Show the repo next to the app only when they differ (the convention's one exception besides the change page). */
export const repoDiffers = (app: string, repo: string | null | undefined): boolean => !!repo && repoName(repo) !== app;

/**
 * The one ref rule. Inputs are whatever a page's model has: a PR number and its URL, a ref label ("#108", "billing-edge#108",
 * "6295caf"), a sha and its commit URL, and the repo to build a GitHub link from when the model has no URL.
 */
export function changeRef(x: { prNumber?: number | null; prHref?: string | null; ref?: string | null; sha?: string | null; commitHref?: string | null; repo?: string | null }): ChangeRef | null {
	const path = repoPath(x.repo);
	const pr = x.prNumber ?? (x.ref ? Number(x.ref.match(PR)?.[1] ?? NaN) : NaN);
	if (pr != null && Number.isFinite(pr)) return { label: `#${pr}`, href: x.prHref ?? (path ? `https://github.com/${path}/pull/${pr}` : null), kind: 'pr' };
	const sha = x.sha ?? (x.ref && SHA.test(x.ref) ? x.ref : null);
	if (sha && SHA.test(sha)) return { label: sha.slice(0, 7), href: x.commitHref ?? (path ? `https://github.com/${path}/commit/${sha}` : null), kind: 'sha' };
	return null;
}

/** "Fix tax rounding (#108)" -> 108: the PR GitHub appends to a squash-merge commit's first line */
export function prFromCommitTitle(title: string | null | undefined): number | null {
	const m = (title ?? '').match(/\(#(\d+)\)\s*$/);
	return m ? Number(m[1]) : null;
}
/** the commit title without its "(#108)" suffix (the ref is printed once, in the meta line) */
export const bareCommitTitle = (title: string): string => title.replace(/\s*\(#\d+\)\s*$/, '');

/**
 * The service a change row names (review r1, exp/identity): the service whose state the row shows, never the repo. A change that ships
 * several services is headlined by its worst / least advanced one (`worst`, service-spread.ts); the others are "+N". One rule for
 * Home's Your changes and /changes' In flight, so #30 is "telemetry-worker +3" on both.
 */
export function serviceOf(p: { c: { apps: readonly string[]; repo: string }; worst?: string | null; services?: readonly unknown[] | null; ride?: { app?: string | null } | null }): { app: string; more: number } {
	const apps = p.c.apps;
	const app = p.worst || (apps.length === 1 ? apps[0] : null) || p.ride?.app || apps[0] || repoName(p.c.repo);
	const n = p.services?.length ?? apps.length;
	return { app, more: Math.max(0, n - 1) };
}
