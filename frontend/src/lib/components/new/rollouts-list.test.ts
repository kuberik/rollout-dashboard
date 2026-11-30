import { it, expect } from 'vitest';
import * as D from './data';
import { rolloutsList, rolloutsPage, GROUP_WORD } from './rollouts-page';
import { filterList, parseFilter } from './rollouts-filter';
import { retryActionHref } from './rollout-view';

/* ship lane (owner 2026-11-30): /rollouts has no Attention cards and no rail. The banner states the lead failure; ONE list follows,
   failing rows first, each with a quiet action; the banner keeps the page's one primary. */
for (const hs of ['incident', 'calm'] as const) {
	it(`${hs}: banner + one list, every rollout once, Attention empty`, () => {
		const L = rolloutsList(hs);
		expect(L.attention).toEqual([]);
		const keys = [...(L.banner ? [L.banner.row.key] : []), ...L.groups.flatMap((g) => g.rows.map((r) => r.key))];
		expect(new Set(keys).size).toBe(keys.length);
		/* nothing Attention used to hold is lost: banner + list = banner + Attention + groups of the old page */
		const P = rolloutsPage(hs);
		expect(keys.length).toBe((P.banner ? 1 : 0) + P.attention.length + P.groups.reduce((n, g) => n + g.rows.length, 0));
		expect(L.groups.map((g) => g.word).every((w) => Object.values(GROUP_WORD).includes(w))).toBe(true);
		expect(L.counts.failing! + L.counts.moving + L.counts.waiting + L.counts.held).toBe(L.groups.reduce((n, g) => n + g.rows.length, 0));
	});
}
it('incident: the failing group comes first, holds every failure but the banner lead, each word Failing/Failed with its check and one quiet action', () => {
	const L = rolloutsList('incident');
	const failed = D.rollouts('incident').rows.filter((r) => r.group === 'failed');
	expect(L.groups[0]!.key).toBe('failing');
	expect(L.groups[0]!.word).toBe('Also failing');
	const rows = L.groups[0]!.rows;
	expect(rows).toHaveLength(failed.length - 1);
	expect(rows.some((r) => r.key === L.banner!.row.key)).toBe(false);
	for (const r of rows) {
		expect(['Failing', 'Failed']).toContain(r.lead[0]);
		expect(r.check).toBe(r.row.failure?.check ?? null);
		expect(r.act?.key).toBe(r.row.failure?.recovered ? 'retry' : 'rollback');
		if (r.act?.key === 'retry') expect(r.act.href).toBe(retryActionHref(r.href));
		if (r.act?.key === 'rollback' && r.act.href) expect(r.act.href).toMatch(/action=rollback/);
	}
});
it('the viewer approvals Attention held lead the Waiting group', () => {
	const P = rolloutsPage('incident');
	const yours = P.attention.filter((a) => a.yours).map((a) => a.key);
	const w = rolloutsList('incident').groups.find((g) => g.key === 'waiting');
	if (!yours.length) return;
	expect(w!.rows.slice(0, yours.length).map((r) => r.key)).toEqual(yours);
});
it('state=failing filters to the failing group', () => {
	const L = rolloutsList('incident');
	const F = filterList(L, parseFilter(new URLSearchParams('state=failing')));
	expect(F.groups.map((g) => g.key)).toEqual(['failing']);
	expect(F.counts.failing).toBe(L.counts.failing);
	expect(F.rest).toEqual([]);
});
