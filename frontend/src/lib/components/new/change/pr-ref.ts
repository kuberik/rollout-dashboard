/**
 * The change page's reference to its source (owner rule 2026-12-04, every version of the page): a PR reads `owner/repo#108` and links to the
 * PR; a direct commit reads `repo@a10483e` (short sha, 7) and links to the commit. One helper, so the page and its tests share the string.
 */
export type RefChange = { prHref: string | null; commitHref: string | null; prNumber: number | null; refLabel: string; repo?: string };
export type PrRef = { text: string; href: string; kind: 'pr' | 'commit' };

export function prRefOf(c: RefChange): PrRef | null {
	const pr = /github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/.exec(c.prHref ?? '');
	if (pr) return { text: `${pr[1]}/${pr[2]}#${pr[3]}`, href: c.prHref!, kind: 'pr' };
	const cm = /github\.com\/[^/]+\/([^/]+)\/commit\/([0-9a-f]{7,40})/.exec(c.commitHref ?? '');
	if (cm) return { text: `${cm[1]}@${cm[2].slice(0, 7)}`, href: c.commitHref!, kind: 'commit' };
	const href = c.prHref ?? c.commitHref;
	return href && c.refLabel ? { text: c.refLabel, href, kind: c.prNumber != null ? 'pr' : 'commit' } : null;
}

/** the PR's checks line (pr-cell-copy's checksLine text) as the Change card's row: the mark's state, never a colour on the word */
export const checkRowOf = (text: string): 'done' | 'failed' | 'checking' | 'none' => (/fail/i.test(text) ? 'failed' : /pend/i.test(text) ? 'checking' : /pass/i.test(text) ? 'done' : 'none');
