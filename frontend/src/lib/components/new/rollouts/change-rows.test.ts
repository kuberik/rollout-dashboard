import { it, expect } from 'vitest';
import { rolloutsList } from '../rollouts-page';
import { changesList, mergeByChange, restByApp, shortReason, shortCheck, checkWords, recentLanded, ageSecs } from './change-rows';
import { causeText } from '$lib/view-models/gate-label';

/* exp/rollouts-improve (Luka 2026-12-04): one row per change, short reasons, At rest one row per app. */
for (const hs of ['incident', 'calm'] as const) {
	it(`${hs}: every place is on exactly one change row; row keys are unique; the group counts stay places`, () => {
		const L = rolloutsList(hs);
		const C = changesList(L);
		for (const g of C.cgroups) {
			const src = L.groups.find((x) => x.key === g.key)!;
			expect(g.places).toBe(src.rows.length);
			const covered = g.rows.flatMap((r) => r.places.map((p) => p.key));
			expect(covered.sort()).toEqual(src.rows.map((r) => r.key).sort());
		}
		const keys = C.cgroups.flatMap((g) => g.rows.map((r) => r.key));
		expect(new Set(keys).size).toBe(keys.length);
		/* At rest: one row per app, every place once */
		expect(C.restByApp.length).toBe(new Set(L.rest.map((r) => r.app)).size);
		expect(C.restByApp.flatMap((a) => a.places.map((p) => p.key)).sort()).toEqual(L.rest.map((r) => r.key).sort());
	});
}

it('incident: one change moving through two places of one app is ONE row (Luka: "Trim the basket payload" twice)', () => {
	const C = changesList(rolloutsList('incident'));
	for (const g of C.cgroups) {
		const seen = new Set<string>();
		for (const r of g.rows) {
			const k = `${r.app}|${r.change?.title}`;
			expect(seen.has(k), `${g.word}: ${k} twice`).toBe(false);
			seen.add(k);
		}
	}
	const multi = C.cgroups.flatMap((g) => g.rows).filter((r) => r.places.length > 1);
	expect(multi.length).toBeGreaterThan(0);
	/* the row mark is the most urgent of its places */
	const rank = { failed: 0, approval: 1, held: 2, deploying: 3, checking: 4 } as const;
	for (const r of multi) expect(rank[r.mark]).toBe(Math.min(...r.places.map((p) => rank[p.mark])));
});

it('failing rows carry a short reason, never the raw check name; the full check stays on the hover title', () => {
	const C = changesList(rolloutsList('incident'));
	const failing = C.cgroups.find((g) => g.key === 'failing')!.rows;
	expect(failing.length).toBeGreaterThan(0);
	for (const r of failing) {
		expect(r.detail).toBeTruthy();
		expect(r.detail!.split(/\s+/).length).toBeLessThanOrEqual(5);
		expect(r.detail).not.toMatch(/kustomization-health-check|-high-error-rate/);
		expect(r.check).toBeNull();
		if (r.why) expect(r.why).toContain(':');
	}
});

it('held rows: the also-needs-approval clause becomes a mark, the cause stays one line', () => {
	const C = changesList(rolloutsList('incident'));
	for (const r of C.cgroups.flatMap((g) => g.rows)) expect(causeText(r.lead)).not.toMatch(/also needs/);
});

it('shortReason / checkWords / shortCheck', () => {
	expect(checkWords('search-indexer-kustomization-health-check', 'search-indexer')).toBe('Kustomization health check');
	expect(checkWords('shipping-api-high-error-rate', 'shipping-api')).toBe('High error rate');
	expect(checkWords('checkout-worker-prometheus-high-error-rate', 'checkout-worker')).toBe('High error rate');
	expect(shortReason('search-indexer', 'search-indexer-kustomization-health-check', '1 test failed')).toBe('1 test failed');
	expect(shortReason('payments-gateway', 'payments-gateway-kustomization-health-check', '1 of 9 resources unhealthy')).toBe('1 of 9 unhealthy');
	expect(shortReason('shipping-api', 'shipping-api-high-error-rate', 'HighErrorRate firing')).toBe('High error rate');
	expect(shortCheck('search-indexer', { name: 'search-indexer-kustomization-health-check', message: '1 test failed' })).toEqual({ name: '1 test failed', message: undefined });
	expect(shortCheck('checkout-worker', { name: 'checkout-worker-prometheus-high-error-rate', message: 'error rate 8.9% over a 1% budget; queue depth climbing' }))
		.toEqual({ name: 'Error rate 8.9% over 1%', message: undefined });
});

it('recentLanded: at-rest places only, newest first, one line each, counted in 24h', () => {
	const L = rolloutsList('incident');
	const R = recentLanded(L.rest, 8);
	expect(R.rows.length).toBeLessThanOrEqual(8);
	for (let i = 1; i < R.rows.length; i++) expect(ageSecs(R.rows[i - 1].age)).toBeLessThanOrEqual(ageSecs(R.rows[i].age));
	const active = new Set(L.groups.flatMap((g) => g.rows.map((r) => r.href)));
	for (const r of R.rows) expect(active.has(r.href)).toBe(false);
});

it('mergeByChange keeps a single-place row as is and restByApp orders laggards first', () => {
	const L = rolloutsList('incident');
	const one = L.groups.flatMap((g) => g.rows).slice(0, 1);
	const m = mergeByChange(one);
	expect(m).toHaveLength(1);
	expect(m[0].places).toHaveLength(1);
	const R = restByApp(L.rest);
	for (let i = 1; i < R.length; i++) {
		const a = R[i - 1], b = R[i];
		if (a.rolledBack === b.rolledBack) expect(a.lag).toBeGreaterThanOrEqual(b.lag);
	}
});
