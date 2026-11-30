import { afterAll, describe, expect, it } from 'vitest';
import { install } from '$lib/demo/overview-film-fixtures';
import { respondGithub } from '$lib/demo/github-data';
import * as D from '../data';
import { rolloutsList, strandRow } from '../rollouts-page';
import { rowChanges } from './row-changes';

/* r5 rollouts lane (Luka: "it's not clear that it's related to a change. also what happens when it's rolling out more than one change?") */
describe('MOCK: basket-api 4.46.0 carries several merged PRs (two never released on their own)', () => {
	install(true);
	afterAll(() => install(false));
	it('the 4.45.0 -> 4.46.0 range lists all three PR heads, each with its own sha', () => {
		const r = respondGithub('GET', '/api/rollouts/basket-api-prod-us-east-1/basket-api/commits', new URLSearchParams({ base: 'bk-45', head: 'bk-46' }));
		const j = JSON.parse(r?.body ?? '{}') as { commits: { sha: string; message: string }[] };
		const titles = j.commits.map((c) => c.message);
		expect(titles).toEqual(expect.arrayContaining(['Drop unused fields from the basket response', 'Cache basket totals per session', 'Trim the basket payload for mobile']));
		expect(titles[titles.length - 1]).toBe('Trim the basket payload for mobile');
		const chg = JSON.parse(respondGithub('GET', '/api/github/changes', new URLSearchParams({ days: '365' }))?.body ?? '{}') as { changes: { repo: string; title: string; kind: string; mergeCommitSha: string }[] };
		for (const t of ['Drop unused fields from the basket response', 'Cache basket totals per session']) {
			const c = chg.changes.find((x) => x.repo === 'basket-api' && x.title === t);
			expect(c?.kind, t).toBe('pr');
			/* the commit in the range names the PR: its sha is the PR's merge commit */
			expect(j.commits.some((x) => c!.mergeCommitSha.startsWith(x.sha)), t).toBe(true);
		}
	});
});

describe('a /rollouts row is phrased as a change', () => {
	for (const hs of ['incident', 'calm'] as const) {
		it(`${hs}: every row leads with a change title that is not repeated in its state detail`, () => {
			const P = rolloutsList(hs);
			for (const r of P.groups.flatMap((g) => g.rows)) {
				const t = r.change?.title;
				if (!t) continue;
				expect(r.detail ?? '', r.key).not.toContain(t);
				expect(r.change!.n, r.key).toBeGreaterThanOrEqual(1);
			}
		});
	}
	it('a row whose build range holds several commits counts them all, lead change first, each with a ref and a person', () => {
		const rows = D.rollouts('incident').rows;
		const multi = rows.map((r) => ({ r, c: rowChanges(r) })).find((x) => x.c.items.length > 1);
		expect(multi, 'the fixture has a multi-change rollout').toBeTruthy();
		const { r, c } = multi!;
		expect(c.n).toBe(c.items.length);
		expect(c.items[0].title).toBe(c.title);
		expect(c.items.every((x) => /^#\d+$|^[0-9a-f]{7}$/.test(x.ref))).toBe(true);
		/* the row and the Overview's own range agree on how many commits the build carries */
		if (r.group !== 'held' && r.group !== 'approval') expect(c.items.length).toBe(D.buildRange(r)?.commits.length);
	});
	it('a PR change links to its change page and prints its PR number', () => {
		const items = D.rollouts('incident').rows.flatMap((r) => rowChanges(r).items).filter((x) => x.pr);
		expect(items.length).toBeGreaterThan(0);
		expect(items.every((x) => x.href?.includes('/changes/') && x.href.includes('/pull/'))).toBe(true);
	});
	it('the state column keeps the state word: a deploying row says Deploying and the stage, never the title', () => {
		const r = D.rollouts('incident').rows.find((x) => x.state === 'deploying');
		if (!r) return;
		const sr = strandRow(r, 'incident');
		expect(String(sr.lead[0])).toMatch(/^(Deploying|Paused)$/);
		expect(sr.detail).not.toContain(sr.change?.title ?? '\u0000');
	});
});
