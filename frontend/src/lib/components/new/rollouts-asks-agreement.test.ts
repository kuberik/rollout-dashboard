/* eslint-disable @typescript-eslint/no-explicit-any */
import { it, expect, afterAll, vi } from 'vitest';
import { resetDemoState } from '$lib/demo/state';
import { respond } from '$lib/demo/respond';
import { respondGithub } from '$lib/demo/github-data';
import { install as autoRollback } from '$lib/demo/auto-rollback-fixtures';
import { install as overviewFilm } from '$lib/demo/overview-film-fixtures';
import { install as filmApp } from '$lib/demo/film-app-fixtures';
import { install as stress } from '$lib/demo/stress-fleet-fixtures';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { fixtureSource } from '$lib/components/home/sketch/home-data';
import { asksOf } from './home-page';
import { STATE_WORD, stateKeyOf } from '$lib/view-models/app-state-word';
import { rolloutsList } from './rollouts-page';
import { scenarioOf } from './scenario';

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));

function serve(withStress: boolean) {
	autoRollback(true); overviewFilm(true); resetDemoState(); filmApp(); resetDemoState();
	if (withStress) { stress(true); resetDemoState(); }
	const d = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const ch = JSON.parse(respondGithub('GET', '/api/github/changes', new URLSearchParams({ days: '30' }))?.body ?? '{}');
	const base = fixtureSource();
	installLiveSource({ ...base, rollouts: d.rollouts?.items ?? [], environments: d.environments?.items ?? [], rolloutDependencies: d.rolloutDependencies ?? null, kustomizations: d.kustomizations?.items ?? [], kruiseRollouts: d.kruiseRollouts?.items ?? [], changes: ch.changes ?? [], changesState: 'ok', healthChecks: null, me: String(ch.user ?? base.me).toLowerCase(), now: new Date() } as any);
}
afterAll(() => { installLiveSource(null); stress(false); });

/* the held cause stays readable: the lead's plain text (a promotion label is typed, so join the parts) */
const text = (lead: unknown): string => (Array.isArray(lead) ? lead.map((x: any) => (typeof x === 'string' ? x : x?.text ?? x?.label ?? '')).join('') : String(lead));

for (const withStress of [false, true]) {
	it(`${withStress ? 'stress' : 'demo'}: /rollouts Waiting holds exactly the approval asks Home's Needs you holds (plus approvals that are not the viewer's)`, () => {
		serve(withStress);
		const hs = scenarioOf(new URL('http://localhost/'));
		const asks = asksOf(hs).filter((a) => a.row.group !== 'failed').map((a) => a.row.href).sort();
		expect(asks.length).toBeGreaterThan(0);
		const L = rolloutsList(hs);
		const waiting = L.groups.filter((g) => g.key === 'waiting').flatMap((g) => g.rows);
		const held = L.groups.filter((g) => g.key === 'held').flatMap((g) => g.rows);
		const w = new Set(waiting.map((r) => r.href));
		expect(asks.filter((h) => !w.has(h)), 'every ask is in Waiting').toEqual([]);
		/* the other direction: what Waiting adds beyond the asks is an approval that is not the viewer's */
		const askSet = new Set(asks);
		for (const r of waiting.filter((r) => !askSet.has(r.href))) expect(r.row.needsYou, `${r.href} is in Waiting but is no ask`).toBe(false);
		/* one place, one group: no ask also sits in Held */
		expect(held.filter((r) => askSet.has(r.href))).toEqual([]);
		expect(L.counts.waiting).toBe(waiting.length);
		expect(L.counts.held).toBe(held.length);
		/* a held place that is an ask keeps its hold as the cause */
		for (const r of waiting.filter((r) => askSet.has(r.href) && r.row.alsoApproval)) expect(text(r.lead)).toMatch(/^Held by|^Waits for/);
	}, 240_000);
}

/* STATE WORD TRUTH: "Add tracking links to dispatch emails" is build 3.28.0, which runs in shipping-api dev and is CHECKING there. /rollouts names the place the
   change is at with the app-state-word of that place. (/changes says "Waiting for approval" for it: its model ties the change to the prod place that holds
   the OLDER 3.26.0 for approval, data.ts changes() `gated`; that is /changes' defect, reported, not asserted here.) */
for (const withStress of [false, true])
	it(`${withStress ? 'stress' : 'demo'}: every moving /rollouts row's state word is app-state-word's word for its place`, () => {
		serve(withStress);
		const hs = scenarioOf(new URL('http://localhost/'));
		const L = rolloutsList(hs);
		const rows = L.groups.flatMap((g) => g.rows);
		const moving = rows.filter((r) => ['deploying', 'checking'].includes(r.row.state));
		expect(moving.length).toBeGreaterThan(0);
		for (const r of moving) expect(text(r.lead), r.href).toBe(STATE_WORD[stateKeyOf(r.row.state, !!r.row.paused) as 'deploying' | 'checking' | 'paused']);
		if (!withStress) {
			const dev = rows.find((r) => r.href === '/rollouts/dev/shipping-api-dev/shipping-api')!;
			expect(stateKeyOf(dev.row.state)).toBe('checking');
			expect(text(dev.lead)).toBe(STATE_WORD.checking);
		}
	}, 240_000);
