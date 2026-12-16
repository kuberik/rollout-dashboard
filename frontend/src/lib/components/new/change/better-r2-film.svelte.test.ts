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
	it('side=c rows are the film\'s side-card rows: one lead mark slot each, no label:value sheet (Luka "i hate tables")', () => {
		for (const k of Object.keys(CASES)) {
			const { container, unmount } = draw(k);
			const rows = [...container.querySelectorAll('[data-side="c"] > li')];
			if (!rows.length) continue; /* a bare commit with no checks or builds has no row left once timing moved to Time to prod: the card is not drawn */
			for (const r of rows) {
				expect(r.className, k).toContain('cf-r');
				expect(r.querySelector('.cf-m'), k).not.toBeNull();
			}
			expect(container.querySelector('aside.cd-rail dl, aside.cd-rail dt'), k).toBeNull();
			unmount();
		}
	});
});
