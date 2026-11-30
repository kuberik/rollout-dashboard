import { afterAll, expect, it } from 'vitest';
import { respondGithub } from './github-data';
import { install as autoRollback } from './auto-rollback-fixtures';
import { install as overviewFilm } from './overview-film-fixtures';
import { install as filmApp } from './film-app-fixtures';

/* MOCK_FIXTURES=auto-rollback,film-app installs in this order (dev-mock-api.ts). A later install must ADD its apps' GitHub data, never replace it:
   film-app -> release-switch once replaced the registry and basket-api's header read "Release commit for build b4622b6" (r5 rollouts lane). */
it('every stacked fixture keeps its GitHub data', () => {
	autoRollback(true);
	overviewFilm(true);
	filmApp(true);
	const j = JSON.parse(respondGithub('GET', '/api/github/changes', new URLSearchParams({ days: '365' }))?.body ?? '{}') as { changes: { repo: string }[] };
	const repos = new Set(j.changes.map((c) => c.repo));
	for (const r of ['cart-service', 'catalog-sync', 'basket-api', 'invoice-api', 'checkout-web', 'ledger-api']) expect(repos.has(r), r).toBe(true);
});
afterAll(() => { filmApp(false); overviewFilm(false); autoRollback(false); });
