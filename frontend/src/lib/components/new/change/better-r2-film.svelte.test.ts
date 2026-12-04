import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { install as installRb } from '$lib/demo/auto-rollback-fixtures';
import { install as installFilm } from '$lib/demo/film-app-fixtures';
import { install as installStress } from '$lib/demo/change-stress-fixtures';
import { installLiveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { findChange } from './detail-model';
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

const CASES: Record<string, [string, string]> = { multi: ['platform-telemetry', 'Bump the shared platform-telemetry client to v3'], held: ['checkout-api', 'Fix tax calculation for EU regions'], held2: ['payout-api', 'Add a sign-off step for payouts over the daily limit'], failed: ['search-indexer', 'Boost in-stock items in results'], rolledback: ['cart-service', 'Fix stale totals after a coupon is removed'], landed: ['orders-api', 'Fix decimal rounding in order totals'] };
const chg = (k: string) => {
	const [repo, title] = CASES[k];
	const c = gh.changes.find((x) => x.htmlUrl.includes(`/exampleco/${repo}/`) && x.title === title)!;
	return findChange('github.com/exampleco/' + c.htmlUrl.replace('https://github.com/exampleco/', '').replace('/commit/', '/'), 'incident')!;
};
const draw = (k: string) => render(ChangeDetail, { props: { change: chg(k), scenario: 'incident', better: true } as never });

describe('?opt=better film round 2b', () => {
	it('every strip pill says a non-empty state word, neutral ink, in the 12/500 role', () => {
		for (const k of Object.keys(CASES)) {
			const { container, unmount } = draw(k);
			const words = [...container.querySelectorAll('[data-better-strip] [data-env-box] .env-word')];
			expect(words.length, k).toBeGreaterThan(0);
			for (const w of words) {
				expect(w.textContent!.trim(), k).toMatch(/^[A-Z][a-z]+( [a-z]+)?$/);
				expect(w.className, k).toContain('t-ui-sm');
				expect(w.className, k).toContain('text-fg-muted');
			}
			expect(container.querySelector('[data-env-state]'), k).toBeNull();
			unmount();
		}
	}, 30000);
	it('Summary rows are one line: 48px (h-12), label t-ui, value t-ui-sm, no wrapping children', () => {
		for (const k of Object.keys(CASES)) {
			const { container, unmount } = draw(k);
			const rows = [...container.querySelectorAll('[data-summary-better] > div')];
			expect(rows.length, k).toBeGreaterThan(1);
			for (const r of rows) {
				expect(r.className, k).toContain('h-12');
				expect(r.className, k).not.toMatch(/\bpy-/);
				const dt = r.querySelector('dt')!, dd = r.querySelector('dd')!;
				expect(dt.className, k).toContain('t-ui');
				expect(dt.className, k).toContain('text-fg');
				expect(dd.className, k).toContain('t-ui-sm');
				expect(dd.className, k).toContain('text-fg-muted');
				expect(dd.querySelectorAll('br, p, li').length, k).toBe(0);
			}
			expect(container.querySelector('[data-summary-better]')!.outerHTML, k).not.toMatch(/\b(py-3|px-3\.5|p[xy]-5|gap-5|mt-5|mb-5)\b/);
			unmount();
		}
	}, 30000);
	it('the held banner is the one word "Held" (its facts line is StatementBanner place / build / since)', () => {
		const { container } = draw('held');
		expect(container.textContent).toMatch(/Held/);
		expect(container.textContent).not.toMatch(/Held by .* in staging/);
	});
});
