import { defineConfig } from '@playwright/test';

/**
 * The layout rules test (e2e/layout.test.ts): runs against a MOCK_API=1 dev server it starts itself.
 *   pnpm run test:layout            (CI: the `frontend-layout` job in .github/workflows/ci.yml)
 * Point it at a server you already run with BASE_URL=https://host:port (then no server is started).
 */
const base = process.env.BASE_URL;
export default defineConfig({
	testDir: '.',
	testMatch: ['layout.test.ts', 'type-audit.test.ts', 'overflow-menu.test.ts', 'ink-census.test.ts'],
	timeout: 120_000,
	workers: 1,
	use: { baseURL: base ?? 'https://localhost:5733', ignoreHTTPSErrors: true },
	webServer: base
		? undefined
		: {
				command: 'MOCK_API=1 MOCK_FIXTURES=auto-rollback,film-app pnpm exec vite dev --port 5733 --strictPort',
				url: 'https://localhost:5733',
				ignoreHTTPSErrors: true,
				reuseExistingServer: true,
				timeout: 120_000
			}
});
