import { defineConfig } from '@playwright/test';

/**
 * The layout rules test (e2e/layout.test.ts): runs against a MOCK_API=1 dev server it starts itself.
 *   pnpm run test:layout            (CI: the `frontend-layout` job in .github/workflows/ci.yml)
 * Point it at a server you already run with BASE_URL=https://host:port (then no server is started).
 */
const base = process.env.BASE_URL;
/** LAYOUT_PORT: start this run's own dev server on that port (never reuse one that is already up) */
const port = process.env.LAYOUT_PORT ?? '5733';
export default defineConfig({
	testDir: '.',
	testMatch: ['layout.test.ts', 'type-audit.test.ts', 'overflow-menu.test.ts', 'ink-census.test.ts'],
	timeout: 120_000,
	workers: 1,
	use: { baseURL: base ?? `https://localhost:${port}`, ignoreHTTPSErrors: true },
	webServer: base
		? undefined
		: {
				command: (process.env.LAYOUT_PORT ? 'tail -f /dev/null | ' : '') + 'MOCK_API=1 MOCK_FIXTURES=auto-rollback,film-app node_modules/.bin/vite dev --port ' + port + ' --strictPort',
				url: `https://localhost:${port}`,
				cwd: '..',
				ignoreHTTPSErrors: true,
				reuseExistingServer: !process.env.LAYOUT_PORT,
				timeout: 120_000
			}
});
