/** r5 truth follow-up: one failure has one age. payments-gateway's ledger said "Failing 18m" (it fell back to the DEPLOY's start when no
 *  check carried an age) while its Summary said "Last failure 5m ago" (the bake end). Both now read the place's live failure age first,
 *  then the head entry's snapshot observation, then its bake end; never the deploy start. */
import { describe, it, expect, afterEach } from 'vitest';
import { respond } from '../../../demo/respond';
import { resetDemoState } from '../../../demo/state';
import { install as installHealth } from '../../../demo/health-failures-fixtures';
import { install as installAutoRollback } from '../../../demo/auto-rollback-fixtures';
import { installLiveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { ago, failureSinceAt, placesOf, rowsOf } from '../data';
import { placeAge, weekSummary } from './app-model';
import { failedHeadSince, lastFailureMsWithHeads } from '$lib/view-models/event-age';

const load = (hs: 'calm' | 'incident') => {
	resetDemoState(hs);
	const l = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const gh = JSON.parse(respond('GET', '/api/github/changes?days=365').body!);
	const hc = JSON.parse(respond('GET', '/api/health-checks').body ?? 'null');
	installLiveSource({ rollouts: l.rollouts.items, environments: l.environments.items, rolloutDependencies: l.rolloutDependencies, kustomizations: [], kruiseRollouts: [], changes: gh.changes, changesState: 'ok', healthChecks: hc?.rolloutHealthChecks?.items ?? null, github: { configured: true, connected: true, login: 'demo' }, me: 'demo', now: new Date() } as unknown as FleetSource);
	return l.rollouts.items as { metadata: { name: string; namespace: string }; status: { history?: never[] } }[];
};

describe('a failed place: the ledger age and the Summary Last failure are one instant', () => {
	afterEach(() => { installLiveSource(null); installHealth(false); installAutoRollback(false); });

	it('a failed head with no check evidence dates from its bake end, not the deploy', () => {
		const h = { timestamp: '2026-11-30T16:21:27Z', bakeStatus: 'Failed', bakeEndTime: '2026-11-30T16:34:27Z', failedHealthChecks: [{ observations: [] }] };
		expect(failedHeadSince(h as never)).toBe('2026-11-30T16:34:27Z');
		expect(lastFailureMsWithHeads([[h as never]])).toBe(Date.parse('2026-11-30T16:34:27Z'));
		/* a live age wins over both */
		expect(lastFailureMsWithHeads([[h as never]], -Infinity, Infinity, ['2026-11-30T16:25:00Z'])).toBe(Date.parse('2026-11-30T16:25:00Z'));
	});

	for (const [name, on] of [['health-failures', () => installHealth(true)], ['auto-rollback', () => installAutoRollback(true)]] as const) {
		it.each(['calm', 'incident'] as const)(`${name} demo, %s: every app with ONE failed place prints the same age on both surfaces`, (hs) => {
			on();
			const items = load(hs);
			let checked = 0;
			const appsSeen = new Set(items.map((r) => r.metadata.name));
			for (const app of appsSeen) {
				const failed = placesOf(hs, app).filter((p) => p.state === 'failed');
				if (failed.length !== 1) continue;
				const p = failed[0];
				const row = rowsOf(hs, p.tier, p.label).find((r) => r.app === app && r.group === 'failed');
				if (!row) continue;
				const rs = items.filter((r) => r.metadata.name === app);
				const sinceOf = (r: (typeof rs)[number]) => { const pl = placesOf(hs, app).find((x) => x.href.endsWith(`/${r.metadata.namespace}/${r.metadata.name}`)); return pl ? failureSinceAt(pl.href) : null; };
				const sum = weekSummary(rs.map((r) => ({ history: (r.status.history ?? []) as never, rolledBack: [], failureSince: sinceOf(r) })), 3650, Date.now() + 60_000);
				expect(sum.lastFailureMs, `${app}: Summary has a Last failure`).not.toBeNull();
				expect(placeAge(row, hs), `${app}: ledger age vs Summary Last failure`).toBe(ago(new Date(sum.lastFailureMs!).toISOString()));
				checked++;
			}
			expect(checked).toBeGreaterThan(0);
		});
	}
});
