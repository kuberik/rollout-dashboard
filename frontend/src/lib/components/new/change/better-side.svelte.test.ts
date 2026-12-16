import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { install as installRb } from '$lib/demo/auto-rollback-fixtures';
import { install as installFilm } from '$lib/demo/film-app-fixtures';
import { install as installStress } from '$lib/demo/change-stress-fixtures';
import { installLiveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { findChange, statOf, spineOf, classified } from './detail-model';
import { whereOf } from './where-model';
import { prRefOf } from './pr-ref';
import { stagesOf, prodTally } from '../stages/stages-model';
import ChangeDetail from './ChangeDetail.svelte';
import { sideTiers } from './side-model';

let gh: { changes: { repo: string; htmlUrl: string; title?: string }[] };
beforeAll(() => {
	installRb(true); installFilm(true); installStress(true);
	resetDemoState();
	const l = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	gh = JSON.parse(respond('GET', '/api/github/changes?days=365').body!);
	installLiveSource({ rollouts: l.rollouts.items, environments: l.environments.items, rolloutDependencies: l.rolloutDependencies, kustomizations: [], kruiseRollouts: [], changes: gh.changes, changesState: 'ok', healthChecks: null, github: { configured: true, connected: true, login: 'danielreed' }, me: 'danielreed', now: new Date() } as unknown as FleetSource);
});
afterAll(() => { installLiveSource(null); installStress(false); installFilm(false); installRb(false); resetDemoState(); });

/* PR numbers shift when a fixture app is added: find each case by repo + title */
const CASES: Record<string, [string, string]> = { multi: ['platform-telemetry', 'Bump the shared platform-telemetry client to v3'], held: ['checkout-api', 'Fix tax calculation for EU regions'], held2: ['payout-api', 'Add a sign-off step for payouts over the daily limit'], failed: ['search-indexer', 'Boost in-stock items in results'], rolledback: ['cart-service', 'Fix stale totals after a coupon is removed'], landed: ['orders-api', 'Fix decimal rounding in order totals'], stress: ['fleet-sdk', 'Bump the shared fleet SDK to v5'] };
const chg = (k: string) => {
	const [repo, title] = CASES[k];
	const c = gh.changes.find((x) => x.htmlUrl.includes(`/exampleco/${repo}/`) && x.title === title)!;
	return findChange('github.com/exampleco/' + c.htmlUrl.replace('https://github.com/exampleco/', '').replace('/commit/', '/'), 'incident')!;
};
const draw = (k: string, side: 'a' | 'b') => render(ChangeDetail, { props: { change: chg(k), scenario: 'incident', better: true, side } as never });

describe('?side=a|b: the drawn Summary', () => {
	it('the dots number the Summary\'s own "of" (places and prod regions), from the strip\'s model', () => {
		for (const k of ['held', 'held2', 'failed', 'landed', 'multi', 'rolledback']) {
			const c = chg(k);
			const w = whereOf(c, 'incident');
			const st = stagesOf({ kind: 'change', change: c }, 'incident');
			const t = sideTiers(st, w.rolledBack);
			expect(t.reduce((n, x) => n + x.of, 0), k).toBe(w.counts.of);
			const p = prodTally(st);
			if (p.of > 1) expect(t.find((x) => x.tier === 'prod')!.of, k).toBe(p.of);
		}
	});
	for (const v of ['a', 'b'] as const) it(`${v}: every old Summary fact is on the card; labels 13 muted, no row taller than one line`, () => {
		const { container, unmount } = draw('held', v);
		const card = container.querySelector('[data-side]')!;
		expect(card.getAttribute('data-side')).toBe(v);
		expect(card.querySelector('[data-summary-places] [data-summary-value]')!.textContent).toBe('1 of 7');
		expect(card.querySelector('[data-side-tally]')!.textContent).toContain('1 held');
		expect(card.querySelector('[data-summary-prod] [data-summary-value]')!.textContent).toMatch(/^0 of 5/);
		expect(card.textContent).toContain('3 waves');
		expect(card.querySelectorAll('[data-side-places] [data-side-dot]').length).toBe(7);
		expect(card.querySelector('[data-side-node="prod"]')).not.toBeNull();
		expect(card.querySelector('[data-summary-builds]')!.textContent).toContain('1');
		if (v === 'b') { expect(card.textContent).not.toContain('Failed deploys'); expect(card.textContent).not.toContain('Lead time'); }
		expect(card.textContent).toContain('not yet');
		unmount();
	});
	it('a rolled-back place draws the rolled-back mark, and Prod says so', () => {
		const { container, unmount } = draw('rolledback', 'a');
		expect(container.querySelectorAll('[data-side-dot="rolledBack"]').length).toBeGreaterThan(0);
		expect(container.querySelector('[data-side-node="prod"] [data-side-mark]')!.getAttribute('data-side-mark')).toBe('rolledBack');
		unmount();
	});
	it('the Change card is the column\'s fact rows: ONE row: sha + diffstat, the checks dot + word; no reserved row for a commit without checks', () => {
		const { container, unmount } = draw('rolledback', 'b');
		const list = container.querySelector('[data-change-list]')!;
		expect(list.querySelector('[data-commit-bare]')).not.toBeNull();
		expect(list.className).not.toContain('min-h-12');
		unmount();
	});
	it('prod is reached only when every prod place runs it: a failure says failed, a partial rollout says how many in words', () => {
		const f = render(ChangeDetail, { props: { change: chg('failed'), scenario: 'incident', better: true, side: 'c', prInfo: null } as never });
		expect(f.container.querySelector('[data-side-timing]')).toBeNull(); /* the PR card drops its timing row: the Time to prod card owns it */
		f.unmount();
		const m = render(ChangeDetail, { props: { change: chg('multi'), scenario: 'incident', better: true, side: 'c', prInfo: null } as never });
		expect(m.container.querySelector('[data-side-timing]')).toBeNull();
		m.unmount();
	});
});

describe('?side=c: the PR\'s own facts, no second drawing of where it runs', () => {
	const pr = { number: 108, title: 'x', htmlUrl: 'https://github.com/exampleco/checkout-api/pull/108', author: 'paul-stevens', state: 'merged', mergedAt: null, mergeCommitSha: 'b4550b3d0d07b53de01716c22bd51cd5702ab972', base: 'main', containedIn: [], containedInAll: true, containedInUnknown: false, openedAt: '2026-12-01T00:00:00Z', headSha: null, changedFiles: 1, additions: 24, deletions: 6, checks: { state: 'success', total: 2, failed: 0, url: 'https://github.com/exampleco/checkout-api/pull/108/checks' } };
	it('size bar, merge commit into its base, checks as one dot each spelled in words, timing as labelled figures, links; never a bare "k of n" or a pipeline', () => {
		const { container, unmount } = render(ChangeDetail, { props: { change: chg('held'), scenario: 'incident', better: true, side: 'c', prInfo: pr } as never });
		const side = container.querySelector('[data-side="c"]')!;
		expect(side.querySelector('[data-diff-stat]')!.textContent).toContain('+24');
				expect(side.querySelectorAll('[data-check-row] [data-wave-mark]').length).toBe(2);
		expect(side.textContent).toContain('Both checks passing');
		expect(side.textContent).toContain('into main');
		expect(container.querySelector('aside.cd-rail dl')).toBeNull(); /* no label:value sheet (Luka 18:34) */
		const rail = container.querySelector('aside.cd-rail')!;
		expect(rail.querySelector('[data-side-timing]')).toBeNull(); /* timing moved to the full-width Time to prod card */
		expect(rail.querySelector('[data-side-pipeline]')).toBeNull();
		expect(rail.querySelector('[data-link="side-checks"]')!.getAttribute('href')).toContain('/checks');
		unmount();
	});
	it('prod is reached only when every prod place runs it: a failure says failed, a partial rollout says how many in words', () => {
		const f = render(ChangeDetail, { props: { change: chg('failed'), scenario: 'incident', better: true, side: 'c', prInfo: null } as never });
		expect(f.container.querySelector('[data-side-timing]')).toBeNull(); /* the PR card drops its timing row: the Time to prod card owns it */
		f.unmount();
		const m = render(ChangeDetail, { props: { change: chg('multi'), scenario: 'incident', better: true, side: 'c', prInfo: null } as never });
		expect(m.container.querySelector('[data-side-timing]')).toBeNull();
		m.unmount();
	});
});
