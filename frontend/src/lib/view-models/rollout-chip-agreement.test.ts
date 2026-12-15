import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { install as installRb } from '$lib/demo/auto-rollback-fixtures';
import { install as installFilm } from '$lib/demo/film-app-fixtures';
import { install as installStress } from '$lib/demo/change-stress-fixtures';
import { install as installFleet } from '$lib/demo/stress-fleet-fixtures';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { fixtureSource } from '$lib/components/home/sketch/home-data';
import { rollouts, placeHolds, tabPill } from '$lib/components/new/data';
import { stateKeyOf, STATE_WORD } from './app-state-word';
import { rolloutStateChip } from './rollout-state-chip';

/**
 * A held place never reads Deployed on a rollout page. The rollout page's header chip and the app page say ONE word for a place:
 * the word table is app-state-word.ts. Checked over every rollout of the demo fixtures (auto-rollback, film-app, change-stress)
 * and the 200-service stress fleet.
 */
import { EKS_ROLLOUT } from '$lib/demo/eks-mock';
beforeAll(() => {
	installRb(true); installFilm(true); installStress(true); installFleet(true);
	resetDemoState();
	const l = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const base = fixtureSource();
	installLiveSource({ ...base, rollouts: l.rollouts.items, environments: l.environments.items, rolloutDependencies: l.rolloutDependencies } as never);
});
afterAll(() => { installLiveSource(null); installFleet(false); installStress(false); installFilm(false); installRb(false); resetDemoState(); });

describe('the rollout chip says the app page\'s word for the place', () => {
	it('every place: held / waiting / paused / deploying / checking agree, and no held place reads DEPLOYED', () => {
		const rows = rollouts('incident').rows;
		expect(rows.length).toBeGreaterThan(50);
		const seen = new Set<string>();
		const byApp = new Map<string, ReturnType<typeof placeHolds>>();
		for (const r of rows) {
			if (r.app === EKS_ROLLOUT) continue; // the HTTP-feed demo (eks-mock.ts) is a plain waiting candidate, not part of this story fleet
			if (!byApp.has(r.app)) byApp.set(r.app, placeHolds(r.app, 'incident'));
			const p = byApp.get(r.app)!.find((x) => x.href === r.href);
			if (!p) continue;
			const key = stateKeyOf(p.state, p.bakePaused, p.rolledBack);
			const word = tabPill(r).word;
			seen.add(key);
			if (key === 'rest' || key === 'rolledBack') continue;
			if (key === 'failed' || key === 'stuck') { expect(word, `${r.href} (${key})`).not.toBe('DEPLOYED'); continue; }
			expect(word, `${r.app} ${r.href}`).toBe(STATE_WORD[key].toUpperCase());
		}
		expect(seen.has('held') && seen.has('approval'), `fixtures hold both kinds: ${[...seen]}`).toBe(true);
	}, 120_000);
});

describe('rolloutStateChip with a place state', () => {
	it('a rule or approval hold outranks a Succeeded bake', () => {
		expect(rolloutStateChip('Succeeded', null, false, false, 'held-by-rule')).toMatchObject({ role: 'held', label: 'held' });
		expect(rolloutStateChip('Succeeded', null, false, false, 'awaiting-approval')).toMatchObject({ role: 'held', label: 'waiting' });
	});
	it('any other place state keeps the bake word', () => {
		expect(rolloutStateChip('Succeeded', null, false, false, 'healthy')).toMatchObject({ role: 'ready', label: 'deployed' });
		expect(rolloutStateChip('Succeeded')).toMatchObject({ label: 'deployed' });
	});
});
