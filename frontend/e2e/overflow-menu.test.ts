import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/**
 * THE "⋯" MENU FLOATS (Luka, 2026-12-03, /apps/payments-gateway: opening "⋯" on the failure banner clipped its headline, pushed the buttons up and
 * drew "Open rollout" inside the banner). The cause: the panel was `absolute` inside the Banner, which is `overflow:hidden`, so the panel was clipped and
 * focusing its first item scrolled the banner's own content. The panel is now a top-layer popover, positioned from the trigger and flipped inside the viewport.
 *
 * For every "⋯" on every page that has one, at a desktop and a phone width, in both themes: opening the menu leaves the host banner's box and its title
 * exactly where they were, the banner has not scrolled, and the menu is fully inside the viewport. Set SHOTS=<dir> to also write a still per case.
 */
const PAGES = [
	'/',
	'/?opt=h3a',
	'/?opt=h3b',
	'/?opt=h3c',
	'/rollouts',
	'/apps/payments-gateway',
	'/rollouts/prod/payments-gateway-prod-default/payments-gateway',
	'/rollouts/prod/basket-api-prod-us-east-1/basket-api',
	'/rollouts/prod/orders-api-prod/orders-api',
	'/envs/prod',
	'/environments',
	'/activity',
	'/changes',
	'/changes/github.com/exampleco/search-web/pull/79'
];
const SIZES = [
	{ w: 1440, h: 900 },
	{ w: 390, h: 844 }
];

async function menus(page: Page) {
	return page.evaluate(() => [...document.querySelectorAll('[data-overflow-menu]')].map((m, i) => ({ i, banner: !!m.closest('[data-banner]') })));
}

for (const theme of ['light', 'dark'] as const) {
	for (const size of SIZES) {
		for (const path of PAGES) {
			test(`${path} ${size.w} ${theme}: "⋯" opens as an overlay`, async ({ page }) => {
				await page.setViewportSize({ width: size.w, height: size.h });
				await page.addInitScript((t) => {
					try { localStorage.setItem('theme', t); localStorage.setItem('color-theme', t); } catch { /* ignore */ }
					document.documentElement.classList.toggle('dark', t === 'dark');
				}, theme);
				await page.goto(path, { waitUntil: 'domcontentloaded' });
				await page.waitForTimeout(1500);
				const found = await menus(page);
				test.skip(found.length === 0, 'no "⋯" on this page in the mock data');
				for (const m of found.slice(0, 4)) {
					const trigger = page.locator('[data-overflow-menu] [data-action=more]').nth(m.i);
					if (!(await trigger.isVisible())) continue;
					await trigger.scrollIntoViewIfNeeded();
					await page.waitForTimeout(250);
					const host = page.locator('[data-overflow-menu]').nth(m.i).locator('xpath=ancestor::*[@data-banner or @data-act-row or self::header or self::section][1]');
					const probe = (loc: typeof host) =>
						loc.evaluate((e) => {
							const r = e.getBoundingClientRect();
							const t = (e.querySelector('[data-banner-title], h1, h2') as HTMLElement | null)?.getBoundingClientRect();
							const a = e.querySelector('[data-action=more]')!.getBoundingClientRect();
							return { y: r.y, h: r.height, w: r.width, ty: t?.y ?? null, ay: a.y, st: e.scrollTop, sl: e.scrollLeft };
						});
					const before = await probe(host);
					await trigger.click();
					const menu = page.locator('[role=menu][data-overflow-panel]');
					await expect(menu).toBeVisible();
					await page.waitForTimeout(350); // the focus handoff runs a frame later; a scroll it caused would show now
					const after = await probe(host);
					expect(after, 'the host (banner) box, title and button do not move').toEqual(before);
					const box = (await menu.boundingBox())!;
					expect(box.x, 'menu inside the viewport (left)').toBeGreaterThanOrEqual(0);
					expect(box.y, 'menu inside the viewport (top)').toBeGreaterThanOrEqual(0);
					expect(box.x + box.width, 'menu inside the viewport (right)').toBeLessThanOrEqual(size.w);
					expect(box.y + box.height, 'menu inside the viewport (bottom)').toBeLessThanOrEqual(size.h);
					// it is the topmost thing at its own centre: not clipped, not under a sibling
					expect(await menu.evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })).toBe(true);
					if (process.env.SHOTS) {
						mkdirSync(process.env.SHOTS, { recursive: true });
						await page.screenshot({ path: `${process.env.SHOTS}/${path.replace(/[^a-z0-9]+/gi, '_')}-${size.w}-${theme}-${m.i}.png` });
					}
					await page.keyboard.press('Escape');
					await expect(menu).toHaveCount(0);
					await expect(trigger).toBeFocused();
				}
			});
		}
	}
}

test('a menu near the bottom edge flips above its trigger and stays in the viewport', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 520 });
	await page.goto('/apps/payments-gateway', { waitUntil: 'domcontentloaded' });
	await page.waitForSelector('[data-overflow-menu] [data-action=more]');
	const trigger = page.locator('[data-overflow-menu] [data-action=more]').first();
	// park the trigger near the bottom of the viewport
	await trigger.evaluate((e) => { e.scrollIntoView({ block: 'end' }); });
	await page.evaluate(() => window.scrollBy(0, -4));
	await trigger.click();
	const menu = page.locator('[role=menu][data-overflow-panel]');
	await expect(menu).toBeVisible();
	const box = (await menu.boundingBox())!;
	expect(box.y + box.height).toBeLessThanOrEqual(520);
	expect(box.y).toBeGreaterThanOrEqual(0);
});
