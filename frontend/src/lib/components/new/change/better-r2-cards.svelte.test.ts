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
	it('1: every case has a Change card with a rollup and a commit row carrying a hex short sha', () => {
		for (const k of ['held', 'held2', 'multi', 'failed', 'landed', 'rolledback']) {
			const { container, unmount } = draw(k, 'better');
			expect(words(container.querySelector('[data-change-rollup]')!), k).toMatch(/1 commit/);
			const rows = [...container.querySelectorAll('.cd-change [data-commit]')];
			expect(rows.length, k).toBeGreaterThan(0);
			expect(rows[0].getAttribute('data-commit'), k).toMatch(/^[0-9a-f]{7,40}$/);
			unmount();
		}
	});
	it('2: held2 keeps ONE banner action; 3: its Holding card does not repeat the banner', () => {
		const { container } = draw('held2', 'better');
		const st = container.querySelector('[data-statement]')!;
		expect(words(st)).toMatch(/Open rollout/);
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
	it('8: multi Summary says what is checking; ONE label for the prod row everywhere', () => {
		const m = draw('multi', 'better');
		expect(words(m.container.querySelector('[data-summary-places] dd')!)).toMatch(/checking/);
		m.unmount();
		for (const k of ['held', 'multi', 'stress']) {
			const r = draw(k, 'better');
			const dt = r.container.querySelector('[data-summary-prod] dt');
			if (dt) expect(words(dt), k).toBe('Prod regions deployed');
			r.unmount();
		}
	});
	it('10: one avatar per login: the same size on every surface', () => {
		const { container } = draw('held2', 'better');
		const by = new Map<string, Set<string>>();
		for (const el of container.querySelectorAll('[data-people-name], [data-ev-who], [data-commit-author]')) {
			const name = el.getAttribute('data-people-name') ?? words(el).replace(/ \(.*$/, '');
			const av = el.querySelector('[aria-label], img');
			const key = av ? (av.getAttribute('style') ?? av.getAttribute('class') ?? '') + '|' + (av.getAttribute('width') ?? '') : 'none';
			(by.get(name) ?? by.set(name, new Set()).get(name)!).add(key);
		}
		expect(by.size).toBeGreaterThan(0);
		for (const [n, set] of by) expect(set.size, n).toBe(1);
	});
	it('11: the header ref link is the 13px mono role and never wraps', () => {
		const { container } = draw('held', 'better');
		const a = container.querySelector('[data-pr-ref]')!;
		expect(a.className).toMatch(/(^|\s)t-code(\s|$)/);
		expect(a.className).toContain('whitespace-nowrap');
		expect(a.querySelector('span')!.className).not.toContain('break-all');
	});
	it('12: the Change card reserves its height (two 48px rows) while checks arrive; the default page does not', () => {
		expect(draw('held', 'better').container.querySelector('[data-change-list]')!.className).toContain('min-h-24');
		const d = draw('held', 'default').container;
		expect(d.querySelector('[data-change-list]')!.className).not.toContain('min-h-24');
		expect(d.querySelector('[data-pr-ref]')!.className).toContain('t-code-sm');
	});
});
