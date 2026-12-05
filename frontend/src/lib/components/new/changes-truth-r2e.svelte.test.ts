/* eslint-disable @typescript-eslint/no-explicit-any */
import { it, expect, afterEach, vi } from 'vitest';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { fixtureSource, resetHomeModel } from '$lib/components/home/sketch/home-data';
import { install } from '$lib/demo/shipping-api-fixtures';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { changes } from './data';
import { changesWhy } from './changes-why';

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidateAll: vi.fn(), pushState: vi.fn(), replaceState: vi.fn(), beforeNavigate: vi.fn(), afterNavigate: vi.fn() }));

/* r2e truth B: an approval that holds an OLDER build does not gate a newer change. shipping-api 3.28.0 is checking in dev (as /rollouts and /apps say);
   the approval on prod ap-southeast-2 holds 3.26.0, so /changes must not say "Waiting · approval for test" / "Needs your approval". */
afterEach(() => { installLiveSource(null); install(false); resetHomeModel(); });
function shippingFleet() {
	install(true);
	resetDemoState('calm');
	const src = fixtureSource();
	const get = (path: string) => JSON.parse((respond('GET', path) as any).body ?? '{}');
	const rl = get('/api/rollouts');
	const gh = get('/api/github/changes?days=90');
	installLiveSource({ ...src, rollouts: rl.rollouts.items ?? rl.rollouts, environments: rl.environments.items ?? rl.environments, rolloutDependencies: rl.rolloutDependencies, changes: gh.changes } as never);
	resetHomeModel();
}
const TITLE = /Add tracking links to dispatch emails/;
it.each(['incident', 'calm'] as const)('%s: shipping-api 3.28.0 reads Checking in dev; the approval on the older 3.26.0 is not its wait', (HS) => {
	shippingFleet();
	const W = changesWhy(HS);
	const row = [...W.mine.stops, ...W.team.stops].flatMap((s) => s.rows).find((r) => TITLE.test(r.title));
	expect(row, 'the change is listed').toBeTruthy();
	expect([row!.word, row!.mark, row!.col]).toEqual(['Checking', 'checking', 'dev']);
	expect(row!.askKey).toBeNull();
	const item = changes(HS).items.find((i) => TITLE.test(i.title));
	expect(item).toBeTruthy();
	expect(item!.glyph).not.toBe('approval');
	expect(item!.fact).not.toMatch(/approval/i);
});
