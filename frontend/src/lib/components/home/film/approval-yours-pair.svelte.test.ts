/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Truth r2c: atlas-deep and billing-edge both wait on an approval the viewer can give. Home leads with the older wait (the mock clock
 * decides), so each is the lead once when the two hold ages are swapped. Whether a place is "yours" must not change with which leads.
 */
import { it, expect, afterAll, vi } from 'vitest';
import { resetDemoState } from '$lib/demo/state';
import { respond } from '$lib/demo/respond';
import { respondGithub } from '$lib/demo/github-data';
import { install as autoRollback } from '$lib/demo/auto-rollback-fixtures';
import { install as overviewFilm } from '$lib/demo/overview-film-fixtures';
import { install as filmApp } from '$lib/demo/film-app-fixtures';
import { install as stressFleet } from '$lib/demo/stress-fleet-fixtures';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { fixtureSource } from '$lib/components/home/sketch/home-data';
import { rollouts, canApproveAt } from '$lib/components/new/data';
import { compass } from '$lib/components/home/pocket/pocket-data';

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));

/* which of the two waited longer: the held age of each app, in minutes ago */
const AGE = vi.hoisted(() => ({ 'atlas-deep': 0, 'billing-edge': 0 }) as Record<string, number>);
vi.mock('$lib/view-models/event-age', async (orig) => {
	const real: any = await orig();
	return {
		...real,
		eventAge: (card: any, kind: string) => {
			const name: string = card?.rollout?.metadata?.name ?? '';
			const app = Object.keys(AGE).find((a) => name.startsWith(a));
			return app && (kind === 'held' || kind === 'behind') && AGE[app] ? new Date(Date.now() - AGE[app] * 60000).toISOString() : real.eventAge(card, kind);
		}
	};
});

function serve() {
	autoRollback(true); overviewFilm(true); resetDemoState(); filmApp(); resetDemoState();
	stressFleet(true); resetDemoState();
	const d = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const ch = JSON.parse(respondGithub('GET', '/api/github/changes', new URLSearchParams({ days: '30' }))?.body ?? '{}');
	const base = fixtureSource();
	installLiveSource({
		...base, rollouts: d.rollouts?.items ?? [], environments: d.environments?.items ?? [], rolloutDependencies: d.rolloutDependencies ?? null,
		kustomizations: d.kustomizations?.items ?? [], kruiseRollouts: d.kruiseRollouts?.items ?? [],
		changes: ch.changes ?? [], changesState: 'ok', healthChecks: null, me: String(ch.user ?? base.me).toLowerCase(), now: new Date()
	} as any);
}
afterAll(() => { installLiveSource(null); stressFleet(false); filmApp(false as any); autoRollback(false); overviewFilm(false); resetDemoState(); });

const read = (apps: string[]) => {
	const rows = rollouts('incident').rows.filter((r) => (r.state === 'awaiting-approval' || r.state === 'held-by-rule') && apps.includes(r.app));
	return rows.map((r) => ({ key: r.key, needsYou: r.needsYou, word: r.word, state: r.state, approve: r.action?.kind === 'approve', can: canApproveAt(r.href, 'incident'), lead: r.lead }));
};

it('atlas-deep / billing-edge: yours is the same whichever one Home leads with', () => {
	const apps = ['atlas-deep', 'billing-edge'];
	const orders = [{ 'atlas-deep': 5000, 'billing-edge': 100 }, { 'atlas-deep': 100, 'billing-edge': 5000 }];
	const seen = orders.map((o) => {
		Object.assign(AGE, o); serve();
		const lead = (compass('incident') as any).v.lead;
		return { lead: lead?.kind === 'approval' ? lead.meta.split(' · ')[0] : null, rows: read(apps) };
	});
	for (const s of seen) expect(s.rows.length, 'both apps wait on an approval').toBeGreaterThan(0);
	const strip = (s: (typeof seen)[0]) => s.rows.map(({ lead, ...rest }) => rest);
	expect(strip(seen[1])).toEqual(strip(seen[0]));
	for (const s of seen) for (const r of s.rows) { if (r.state === 'awaiting-approval') expect(r.needsYou, r.key).toBe(r.approve); if (r.state === 'awaiting-approval') expect(r.can, r.key).toBe(r.needsYou); }
	console.log('PAIR', JSON.stringify(seen));
}, 240_000);
