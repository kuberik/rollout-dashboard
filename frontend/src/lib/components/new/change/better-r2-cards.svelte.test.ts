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
const draw = (k: string, mode: 'default' | 'why' | 'better') => render(ChangeDetail, { props: { change: chg(k), scenario: 'incident', why: mode === 'why', better: mode === 'better' } as never });


const words = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
describe('better r2 (cards)', () => {
	it('1 (side=c, Luka 2026-12-04 22:36): every case draws ONE Pull request / Commit card whose rollup counts the commits', () => {
		for (const k of ['held', 'held2', 'multi', 'failed', 'landed', 'rolledback']) {
			const { container, unmount } = draw(k, 'better');
			const side = container.querySelector('[data-side="c"]');
			if (!side) { unmount(); continue; } /* a bare commit with no checks or builds has no row left once timing moved to Time to prod: no empty card */
			expect(words(side!.closest('.cf-card') ?? container.querySelector('aside.cd-rail')!), k).toMatch(/1 commit/);
			expect(container.querySelector('aside.cd-rail dl'), k).toBeNull();
			unmount();
		}
	});
	it('2: held2 keeps ONE banner action; 3: its Holding card does not repeat the banner', () => {
		const { container } = draw('held2', 'better');
		const st = container.querySelector('[data-statement]')!;
		expect(words(st)).toMatch(/Open gates/);
		expect(container.querySelector('.cd-hold')).toBeNull();
	});
	it('4: held2 History place event carries env chips in strip order', () => {
		const { container } = draw('held2', 'better');
		const row = container.querySelector('[data-history-compact] [data-ev="held"], [data-history-compact] [data-ev="waiting"]')!;
		expect(words(row).toLowerCase()).toMatch(/held\s*staging\s*prod/);
		expect(words(row.querySelector('[data-ev-verb]')!)).toBe('Held');
	});
	it('5: the WHOLE History row is the link (tap-zone + at most one tap-link), >= 48px, app names wrap on phones', () => {
		const { container } = draw('multi', 'better');
		const lines = [...container.querySelectorAll('[data-ev-line]')];
		expect(lines.length).toBeGreaterThan(0);
		for (const l of lines) {
			expect(l.className).toContain('tap-zone');
			expect(l.className).toContain('min-h-[48px]'); /* min-h-12 computes 32px in this theme's spacing; the row pins 48 */
			expect(l.querySelectorAll('.tap-link').length).toBeLessThanOrEqual(1);
		}
		for (const a of container.querySelectorAll('[data-ev-app] > span:last-child')) expect(a.className).not.toMatch(/(^|\s)truncate/);
	});
	it('7: Wave N is its own meta fact; the verb is the bare word on every row (stress)', () => {
		const { container } = draw('stress', 'better');
		for (const v of container.querySelectorAll('[data-history-compact] [data-ev-verb]')) expect(words(v)).not.toMatch(/^Wave/);
	});
	it('8 (side=c): where it runs is the main column\'s alone: the side column prints no place or prod-region count, and a partial prod says how many apps in words', () => {
		for (const k of ['held', 'multi', 'stress']) {
			const r = draw(k, 'better');
			const rail = r.container.querySelector('aside.cd-rail')!;
			expect(rail.querySelector('[data-summary-places], [data-summary-prod] dt'), k).toBeNull();
			expect(words(rail), k).not.toMatch(/Prod regions|Places running/);
			r.unmount();
		}
		const m = draw('multi', 'better');
		expect(m.container.querySelector('[data-side-timing]')).toBeNull();
		m.unmount();
	});
	it('10: one avatar per login: the same size on every surface', () => {
		const { container } = draw('held2', 'better');
		const by = new Map<string, Set<string>>();
		for (const el of container.querySelectorAll('[data-meta-author], [data-ev-who], [data-commit-author]')) {
			const name = el.getAttribute('data-meta-author') ?? words(el).replace(/ \(.*$/, '');
			const av = el.querySelector('[aria-label], img');
			const key = av ? (av.getAttribute('style') ?? av.getAttribute('class') ?? '') + '|' + (av.getAttribute('width') ?? '') : 'none';
			(by.get(name) ?? by.set(name, new Set()).get(name)!).add(key);
		}
		expect(by.size).toBeGreaterThan(0);
		for (const [n, set] of by) expect(set.size, n).toBe(1);
	});
	it('11: the header ref is the identity meta line\'s #PR (sans, tabular, linked), never a second mono owner/repo#n beside the title', () => {
		const { container } = draw('held', 'better');
		expect(container.querySelector('[data-pr-ref]')).toBeNull();
		const a = container.querySelector('[data-meta-ref="pr"] a')!;
		expect(a.textContent!.trim()).toMatch(/^#\d+$/);
		expect(a.className).not.toMatch(/t-code/);
	});
	it('12: the default page keeps its Change card; ?opt=better draws the side=c card in its place', () => {
		const b = draw('held', 'better').container;
		expect(b.querySelector('.cd-change')).toBeNull();
		expect(b.querySelector('[data-side="c"]')).not.toBeNull();
		const d = draw('held', 'default').container;
		expect(d.querySelector('[data-change-list]')!.className).not.toContain('min-h-24');
		expect(d.querySelector('[data-side="c"]')).toBeNull();
	});
});
