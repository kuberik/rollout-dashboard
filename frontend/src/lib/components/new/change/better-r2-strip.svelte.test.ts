import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { install as installRb } from '$lib/demo/auto-rollback-fixtures';
import { install as installFilm } from '$lib/demo/film-app-fixtures';
import { install as installStress } from '$lib/demo/change-stress-fixtures';
import { installLiveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { findChange } from './detail-model';
import { whereOf, betterRowsOf } from './where-model';
import { prRefOf } from './pr-ref';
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


describe('?opt=better round 2: the strip is the default EnvRow boxes, one column', () => {
	it('every tier box has its label; no dashed border, no "of 3" count, no bare dot', () => {
		for (const k of ['held', 'multi', 'failed', 'landed', 'stress']) {
			const { container, unmount } = draw(k, 'better');
			const s = container.querySelector('[data-better-strip]')!;
			const boxes = [...s.querySelectorAll('[data-env-box]')];
			expect(boxes.length, k).toBeGreaterThan(0);
			for (const b of boxes) expect(b.querySelector('.env-name')?.textContent?.trim(), k).toBeTruthy();
			expect(s.querySelector('[data-stop-dashed], [data-stop-bare], .sv-stop--next'), k).toBeNull();
			expect(s.textContent, k).not.toMatch(/\b\d+ of \d+\b/);
			unmount();
		}
	}, 30000);
	it('one column (no pairs), a 40px join; film round 2b: NO separate state column, the state WORD is inside every pill', () => {
		for (const k of ['held', 'multi', 'failed', 'landed', 'stress']) {
			const { container, unmount } = draw(k, 'better');
			const s = container.querySelector('[data-better-strip]')!;
			expect(s.querySelector('.env-grid--pairs'), k).toBeNull();
			expect(s.querySelector('[data-env-join]')!.getAttribute('data-env-join'), k).toBe('40');
			expect(s.querySelectorAll('[data-env-state]').length, k).toBe(0);
			const boxes = [...s.querySelectorAll('[data-env-box]')];
			expect(boxes.length, k).toBeGreaterThan(0);
			for (const b of boxes) {
				expect(b.querySelector('.env-name')?.textContent?.trim(), k).toBeTruthy();
				expect(b.querySelector('.env-word')?.textContent?.trim(), k + ' pill word').toBeTruthy();
				expect(b.querySelector('[data-env-word-slot]'), k + ' reserved slot').not.toBeNull();
			}
			unmount();
		}
	}, 30000);
	it('a single app draws no glyph or name; several apps link their name to /apps/<app>', () => {
		const one = draw('held', 'better').container.querySelector('[data-better-strip]')!;
		expect(one.querySelector('[data-where-name]')).toBeNull();
		const many = draw('multi', 'better').container.querySelector('[data-better-strip]')!;
		const names = [...many.querySelectorAll('a[data-where-name]')];
		expect(names.length).toBe(betterRowsOf(whereOf(chg('multi'), 'incident').all).rows.length);
		expect(names.length).toBeGreaterThan(1);
		for (const a of names) expect(a.getAttribute('href')).toMatch(/^\/apps\//);
	});
	it('fold: only fully deployed apps are folded, and the fold says what it hides (stress)', () => {
		const w = whereOf(chg('stress'), 'incident');
		const { rows, folds } = betterRowsOf(w.all);
		const hidden = new Set(folds.flatMap((f) => f.apps));
		const bad = w.all.filter((a) => hidden.has(a.app) && a.word !== 'Deployed');
		const pend = folds.find((f) => f.key === 'pending');
		if (pend) expect(pend.text).toMatch(/^\d+ more( · \d+ [a-z ]+)+$/);
		for (const f of folds.filter((x) => x.key === 'deployed')) {
			expect(f.text).toMatch(/^\d+ more apps? · deployed$/);
			for (const a of w.all.filter((x) => f.apps.includes(x.app))) expect(a.word, a.app).toBe('Deployed');
		}
		expect(bad.filter((a) => !pend?.apps.includes(a.app))).toEqual([]);
		for (const a of rows) expect(typeof a.app).toBe('string');
		const { container } = draw('stress', 'better');
		const btn = container.querySelector('[data-better-strip] [data-where-more]') as HTMLElement;
		expect(btn.getAttribute('aria-expanded')).toBe('false');
	});
	it('fold rule on synthetic apps: <= 3 shows all; deployed never mixed with pending; overflow fold names its mix', () => {
		const mk = (n: string, word: string, state: string) => ({ app: n, word, state, mark: 'done', pills: state === 'rest' ? [{ reached: true, state: 'rest', word: null }] : [{ reached: true, state, word }] }) as never;
		const apps = [...Array.from({ length: 6 }, (_, i) => mk('c' + i, 'Checking', 'checking')), ...Array.from({ length: 4 }, (_, i) => mk('w' + i, 'Waiting', 'approval')), ...Array.from({ length: 5 }, (_, i) => mk('d' + i, 'Deployed', 'rest'))];
		const r = betterRowsOf(apps);
		expect(r.rows.length).toBe(8);
		expect(r.folds.map((f) => f.text)).toEqual(['2 more · 2 waiting', '5 more apps · deployed']);
		expect(betterRowsOf(apps.slice(0, 3)).folds).toEqual([]);
		const only = betterRowsOf(Array.from({ length: 6 }, (_, i) => mk('d' + i, 'Deployed', 'rest')));
		expect(only.rows.length).toBe(3);
		expect(only.folds[0].text).toBe('3 more apps · deployed');
	});
});
