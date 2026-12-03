import { describe, it, expect } from 'vitest';
import { causeGroups, lookRows, fleetStatesOf } from './fleet-summary';
import type { FleetTrouble } from '$lib/components/new/home-page';
import { homePage } from '$lib/components/new/home-page';

const t = (app: string, mark: FleetTrouble['mark'], word: string, o: Partial<FleetTrouble> = {}): FleetTrouble => ({ key: app + word, app, failing: mark === 'failed', mark, word: word as never, href: `/r/${app}`, places: [{ tier: 'prod', place: '' }], ...o });

describe('fleet summary (exp/home-h2)', () => {
	it('groups by the one word, worst first, recovered failures after live ones', () => {
		const g = causeGroups([t('a', 'deploying', 'Deploying'), t('b', 'held', 'Held by Business hours'), t('c', 'failed', 'Failing'), t('d', 'held', 'Held by Business hours'), t('e', 'failed', 'Failed', { recovered: true }), t('f', 'failed', 'Failing')]);
		expect(g.map((x) => `${x.word}:${x.rows.length}`)).toEqual(['Failing:2', 'Failed:1', 'Held by Business hours:2', 'Deploying:1']);
	});
	it('an app is counted once per group', () => {
		expect(causeGroups([t('a', 'failed', 'Failing'), t('a', 'failed', 'Failing', { key: 'a2' })])[0].rows).toHaveLength(1);
	});
	it('look rows: at most n, failures first, never a moving row', () => {
		const r = lookRows([t('m', 'deploying', 'Deploying'), t('h', 'held', 'Held'), t('f', 'failed', 'Failing'), t('g', 'failed', 'Failing'), t('i', 'held', 'Held')]);
		expect(r.map((x) => x.app)).toEqual(['f', 'g', 'h']);
	});
	for (const hs of ['incident', 'calm'] as const) it(`${hs}: each app once; the four counts add up to the total`, () => {
		const s = fleetStatesOf(hs as never);
		expect(s.failing + s.held + s.moving + s.healthy).toBe(s.total);
		void homePage;
	});
});
