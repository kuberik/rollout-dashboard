import { test, expect, type Page } from '@playwright/test';
// @ts-expect-error plain ESM helper shared with ink-census.mjs (the before/after runner)
import { censusInPage, THRESHOLD } from './ink-census-lib.mjs';

/**
 * THE INK CENSUS as a test (Luka 2026-12-03: "i'm more not liking the colored text").
 * No text node in the header or <main> may have a computed colour with OKLCH chroma above THRESHOLD (0.03). State words, causes, reasons, counts and links are
 * neutral ink (text-fg / text-fg-muted); colour lives only on the small state mark (not text), env badges and app glyphs. The two exemptions are marked in markup,
 * with their reason: data-ink="badge" (an env badge: identity tint, never state) and data-ink="glyph" (an app glyph's monogram: identity colour).
 * /environments is owned by another lane and is not walked here. /apps (f3), /apps?opt=f3b and ?opt=f3c are walked (round 8).
 */
async function settle(page: Page) {
	await page.waitForSelector('main', { state: 'visible', timeout: 30_000 });
	await expect(page.locator('[data-fleet-loading]')).toHaveCount(0, { timeout: 30_000 });
	await page.waitForTimeout(1500);
}
async function first(page: Page, from: string, sel: string, not?: RegExp) {
	await page.goto(from);
	await settle(page);
	const hrefs = await page.locator(sel).evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? ''));
	return hrefs.find((h) => h && (!not || !not.test(h))) ?? null;
}

test('no coloured text on any page (both themes, 1440)', async ({ page }) => {
	test.setTimeout(240_000);
	await page.setViewportSize({ width: 1440, height: 1000 });
	const ro = (await first(page, '/rollouts', 'a[href^="/rollouts/"]', /^\/rollouts\/?$/))!.split('/').slice(0, 5).join('/');
	const app = (await first(page, '/apps', 'a[href^="/apps/"]', /^\/apps\/?$/))!.replace(/\/$/, '');
	const ch = (await first(page, '/changes', 'a[href^="/changes/"]', /^\/changes\/?$/))!;
	const env = (await first(page, '/environments', 'a[href^="/envs/"]'))!;
	const routes: Record<string, string> = {
		home: '/', 'home h1': '/?opt=h1', 'home h2': '/?opt=h2', 'home h3': '/?opt=h3', 'home h2a': '/?opt=h2a', 'home h2b': '/?opt=h2b', 'home h2c': '/?opt=h2c', apps: '/apps', 'apps f3b': '/apps?opt=f3b', 'apps f3c': '/apps?opt=f3c', rollouts: '/rollouts', 'rollout overview': ro, 'rollout gates': ro + '/gates', 'rollout history': ro + '/history', 'rollout logs': ro + '/logs',
		'app overview': app, 'app progress': app + '/progress', dependencies: '/dependencies', activity: '/activity', changes: '/changes', 'change page': ch,
		'env page': env, namespace: '/namespaces/' + ro.split('/')[3], 'envs/prod': '/envs/prod'
	};
	const bad: string[] = [];
	for (const theme of ['light', 'dark']) {
		for (const [name, url] of Object.entries(routes)) {
			await page.goto(url);
			await page.evaluate((t) => { localStorage.setItem('theme', t); document.documentElement.classList.toggle('dark', t === 'dark'); }, theme);
			await settle(page);
			const nodes = (await page.evaluate(censusInPage, THRESHOLD)) as { text: string; cls: string; chroma: number; exempt: string | null }[];
			for (const n of nodes) if (!n.exempt) bad.push(`${name} [${theme}] "${n.text}" ${n.cls} chroma ${n.chroma}`);
		}
	}
	expect(bad, 'coloured text (make it text-fg / text-fg-muted; colour belongs on the mark)').toEqual([]);
});

/* exp/envs-r8: the two /environments takes (?opt=e1 stage canvas, ?opt=e2 stage gauges) carry no coloured text either; their colour is
   the band / gauge, the marks, the env badges and the app glyphs */
test('no coloured text on /environments ?opt=e1 / e2 (both themes, 1440)', async ({ page }) => {
	test.setTimeout(120_000);
	await page.setViewportSize({ width: 1440, height: 1000 });
	const bad: string[] = [];
	for (const theme of ['light', 'dark']) {
		for (const opt of ['e1', 'e2']) {
			await page.goto(`/environments?opt=${opt}`);
			await page.evaluate((t) => { localStorage.setItem('theme', t); document.documentElement.classList.toggle('dark', t === 'dark'); }, theme);
			await settle(page);
			await page.waitForSelector('[data-environments-page]');
			const nodes = (await page.evaluate(censusInPage, THRESHOLD)) as { text: string; cls: string; chroma: number; exempt: string | null }[];
			for (const n of nodes) if (!n.exempt) bad.push(`${opt} [${theme}] "${n.text}" ${n.cls} chroma ${n.chroma}`);
		}
	}
	expect(bad, 'coloured text on the environments takes').toEqual([]);
});
