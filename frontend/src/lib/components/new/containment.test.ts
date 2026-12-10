import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { installLiveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { findChange, classified, spineOf, notReached, commitsOf } from './change/detail-model';
import { whereOf } from './change/where-model';
import { historyOfChange, changes, NOW } from './data';
import { recordedFromFleet, pinHistoryStart } from './shipped-fleet';
import { reachedProd } from './shipped-ledger';

/**
 * CONTAINMENT on the mock fleet (reach.ts is the rule; reach.test.ts its cases). recommender-svc#28 (4b9c2e1): dev ran its own build, then
 * both places took the next build 9d1f7a3, whose ancestry includes #28. Prod NEVER ran 4b9c2e1 and still REACHED the change, at the 9d1f7a3
 * deploy. Before this rule the page drew prod as the hollow ring ("Newer build") and History listed only DEV.
 */
beforeAll(() => {
	resetDemoState();
	const l = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const gh = JSON.parse(respond('GET', '/api/github/changes?days=365').body!);
	installLiveSource({ rollouts: l.rollouts.items, environments: l.environments.items, rolloutDependencies: l.rolloutDependencies, kustomizations: [], kruiseRollouts: [], changes: gh.changes, changesState: 'ok', healthChecks: null, github: { configured: true, connected: true, login: 'danielreed' }, me: 'danielreed', now: new Date() } as unknown as FleetSource);
});
afterAll(() => { installLiveSource(null); resetDemoState(); });
const SLUG = 'github.com/exampleco/recommender-svc/pull/28';
describe('recommender-svc#28: prod reached it through a newer build (the exact build was skipped)', () => {
	const c = () => findChange(SLUG, 'incident')!;
	it('the change page runs it in both places, never "Newer build" / "Not reached"', () => {
		expect(c()).toBeTruthy();
		const cl = classified(c(), 'incident');
		expect(cl.places.filter((p) => p.kind === 'running').map((p) => p.tier).sort()).toEqual(['dev', 'prod']);
		expect(cl.unaffected).toHaveLength(0);
		const w = whereOf(c(), 'incident');
		expect(w.all[0].pills.map((p) => [p.tier, p.reached, p.word])).toEqual([['dev', true, null], ['prod', true, null]]);
		expect(w.all[0].word).toBe('Deployed');
		expect(w.all[0].state).toBe('rest');
	});
	it('History has a Deployed PROD event at the first deploy of the build that carried it', () => {
		const h = historyOfChange(c(), 'incident');
		const prod = h.filter((x) => /prod/.test(x.place));
		expect(prod.length).toBeGreaterThan(0);
		expect(prod[0].build).toBe('9d1f7a3');
		const dev = h.filter((x) => x.place === 'dev')[0];
		expect(dev.build).toBe('4b9c2e1'); /* dev ran the exact build first */
		const ev = spineOf(c(), 'incident', classified(c(), 'incident').places);
		const p = ev.find((e) => e.kind === 'deployed' && e.tier === 'prod')!;
		expect(p.build).toBe('9d1f7a3');
		expect(p.words).toBe('Deployed');
	});
	it('"N builds carry it" counts every build that carried it, the exact one and the newer one', () => {
		expect(commitsOf(c(), 'incident').builds.map((b) => b.build).sort()).toEqual(['4b9c2e1', '9d1f7a3']);
	});
	it('the ledger puts it in prod at that time, and In flight lists it as landed', () => {
		const row = (pinHistoryStart(NOW.getTime() - 30 * 86_400_000), recordedFromFleet('incident')).rows.find((r) => r.href.endsWith('/recommender-svc/pull/28') && r.kind !== 'rollback')!;
		pinHistoryStart(null);
		expect(reachedProd(row)).toBe(true);
		expect(row.state).toBe('prod');
		const item = changes('incident').items.find((i) => i.changeHref?.endsWith('/recommender-svc/pull/28'))!;
		expect(item.group).toBe('landed');
	});
});

describe('a place on an OLDER build has not reached the change', () => {
	it('every unaffected place the line puts BEHIND the change reads "Not reached", never "Newer build" (fleet-wide)', () => {
		let seen = 0;
		for (const c of changes('incident').items) {
			const cl = classified(c, 'incident');
			const w = whereOf(c, 'incident');
			for (const p of cl.unaffected) {
				if (p.replacedFrom || notReached(p, 'incident') === null) continue;
				seen++;
				const row = w.all.flatMap((a) => a.pills).find((x) => x.href === p.href);
				expect(row?.word, `${c.title} @ ${p.app} ${p.label}`).not.toBe('Newer build');
			}
		}
		expect(seen).toBeGreaterThan(0);
	});
});
