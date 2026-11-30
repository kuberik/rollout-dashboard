import { test, expect, type Page } from '@playwright/test';

/**
 * THE LAYOUT RULES, as a test (Luka, 2026-11-30: "On the activity page it doesn't make sense to separate activity into two columns ... it's not a newspaper."
 * "On the rollouts page, on big screens, the sidebar is fixed, which is weird, instead of scaling with the screen. I said this so many times already.").
 *
 *   1. NO FIXED SIDE COLUMN. Two columns that sit side by side must both grow when the viewport grows: measured on the same element at 1920 and 3840.
 *      A column (a `main` descendant at least 200 x 150 beside a sibling) whose width is unchanged while its container grew 25%+ fails.
 *   2. NO NEWSPAPER. A feed or list (`ul`, `ol`, `[role=list]`, `[data-feed]`) of 4+ item rows (each 240px+ wide) is ONE column: all its items share one left edge.
 *   3. THE PAGE SCALES. The widest block of `main` takes 85%+ of `main` at every width (no max-w on a page body).
 *
 * A legitimate canvas or card grid opts out in MARKUP: `data-layout="canvas"` (a drawing with its own geometry: graph, timeline, log pane) or
 * `data-layout="grid"` (a grid of independent cards, each its own object, not one list split in two), with a comment saying why.
 * Everything inside such an element is skipped.
 *
 * Routes come from the mock server's own links, so a renamed mock app does not break the test. `owner` marks a page another lane is rebuilding.
 */
const WIDTHS = [1920, 2560, 3840] as const;

type Col = { key: string; w: number; cw: number; tag: string; label: string };
type Measure = { cols: Col[]; split: { key: string; label: string; lefts: number[]; n: number }[]; mainW: number; contentW: number };

async function measure(page: Page): Promise<Measure> {
	return page.evaluate(() => {
		const main = (document.querySelector('main') ?? document.body) as HTMLElement;
		const opted = (el: Element) => !!el.closest('[data-layout]');
		const visible = (el: Element) => {
			const r = el.getBoundingClientRect();
			const cs = getComputedStyle(el);
			return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
		};
		const keyOf = (el: Element) => {
			const parts: string[] = [];
			for (let e: Element | null = el; e && e !== main; e = e.parentElement) {
				const i = e.parentElement ? Array.from(e.parentElement.children).indexOf(e) : 0;
				parts.push(`${e.tagName.toLowerCase()}${i}`);
			}
			return parts.reverse().join('>');
		};
		const labelOf = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${typeof (el as HTMLElement).className === 'string' && (el as HTMLElement).className ? '.' + (el as HTMLElement).className.trim().split(/\s+/).slice(0, 3).join('.') : ''}`;
		const cols: Col[] = [];
		for (const el of Array.from(main.querySelectorAll('*'))) {
			if (opted(el) || !visible(el)) continue;
			const cs = getComputedStyle(el);
			if (!(cs.display.includes('grid') || (cs.display.includes('flex') && !cs.flexDirection.startsWith('column')))) continue;
			const kids = Array.from(el.children).filter((k) => visible(k) && !opted(k)) as HTMLElement[];
			const big = kids.filter((k) => { const r = k.getBoundingClientRect(); return r.width >= 200 && r.height >= 150; });
			if (big.length < 2) continue;
			const rects = big.map((k) => k.getBoundingClientRect());
			// side by side: some pair overlaps vertically and differs in x
			let side = false;
			for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
				const a = rects[i], b = rects[j];
				if (Math.abs(a.x - b.x) > 40 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 40) side = true;
			}
			if (!side) continue;
			const cw = el.getBoundingClientRect().width;
			big.forEach((k, i) => cols.push({ key: keyOf(k), w: rects[i].width, cw, tag: k.tagName.toLowerCase(), label: labelOf(k) }));
		}
		const split: Measure['split'] = [];
		for (const el of Array.from(main.querySelectorAll('ul, ol, [role=list], [data-feed]'))) {
			if (opted(el) || !visible(el)) continue;
			const items = Array.from(el.children).filter((k) => visible(k)) as HTMLElement[];
			const rows = items.filter((k) => k.getBoundingClientRect().width >= 240);
			if (rows.length < 4 || rows.length < items.length * 0.8) continue;
			const lefts = Array.from(new Set(rows.map((k) => Math.round(k.getBoundingClientRect().left / 8) * 8)));
			if (lefts.length > 1) split.push({ key: keyOf(el), label: labelOf(el), lefts, n: rows.length });
		}
		const mainW = main.getBoundingClientRect().width;
		let contentW = 0;
		for (const el of Array.from(main.querySelectorAll('*'))) {
			if (opted(el) || !visible(el)) continue;
			const r = el.getBoundingClientRect();
			if (r.height > 60) contentW = Math.max(contentW, r.width);
		}
		return { cols, split, mainW, contentW };
	});
}

async function settle(page: Page) {
	await page.waitForSelector('main', { state: 'visible', timeout: 30_000 });
	await expect(page.locator('[data-fleet-loading]')).toHaveCount(0, { timeout: 30_000 });
	await page.waitForFunction(() => Array.from(document.querySelectorAll('main *')).some((e) => e.getBoundingClientRect().height > 60 && e.getBoundingClientRect().width > 200), undefined, { timeout: 30_000 });
	await page.waitForTimeout(1200);
}

const first = async (page: Page, from: string, sel: string, not?: RegExp) => {
	await page.goto(from);
	await settle(page);
	const hrefs = await page.locator(sel).evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? ''));
	return hrefs.find((h) => h && (!not || !not.test(h))) ?? null;
};

type Spec = { name: string; owner?: string; url: (page: Page) => Promise<string | null> };
const fixed = (name: string, url: string, owner?: string): Spec => ({ name, owner, url: async () => url });
const linked = (name: string, from: string, sel: string, not?: RegExp, suffix = '', owner?: string): Spec => ({
	name,
	owner,
	url: async (page) => {
		const h = await first(page, from, sel, not);
		return h ? h.replace(/\/$/, '') + suffix : null;
	}
});
const namespace: Spec = {
	name: 'namespace page',
	url: async (page) => {
		const h = await first(page, '/rollouts', 'a[href^="/rollouts/"]', /^\/rollouts\/?$/);
		const ns = h?.split('/')[3];
		return ns ? `/namespaces/${ns}` : null;
	}
};
const rollout = (tab: string): Spec => ({
	name: `rollout ${tab || 'overview'}`,
	url: async (page) => {
		const h = await first(page, '/rollouts', 'a[href^="/rollouts/"]', /^\/rollouts\/?$/);
		return h ? h.split('/').slice(0, 5).join('/') + tab : null;
	}
});

const SPECS: Spec[] = [
	fixed('home', '/'),
	fixed('rollouts', '/rollouts'),
	fixed('apps', '/apps'),
	fixed('environments', '/environments', 'ship-envs-v2'),
	fixed('activity', '/activity'),
	fixed('changes', '/changes'),
	fixed('dependencies', '/dependencies'),
	linked('app page', '/apps', 'a[href^="/apps/"]', /^\/apps\/?$/),
	linked('app progress', '/apps', 'a[href^="/apps/"]', /^\/apps\/?$/, '/progress'),
	linked('env page', '/environments', 'a[href^="/envs/"]', undefined, '', 'ship-envs-v2'),
	linked('change page', '/changes', 'a[href^="/changes/"]', /^\/changes\/?$/),
	namespace,
	rollout(''),
	rollout('/gates'),
	rollout('/history'),
	rollout('/logs')
];

for (const spec of SPECS) {
	test(`${spec.name}${spec.owner ? ` [owned by ${spec.owner}]` : ''}: scales with the viewport, never splits a list`, async ({ page }) => {
		await page.setViewportSize({ width: 1920, height: 1080 });
		const url = await spec.url(page);
		expect(url, `the mock server must give a link for ${spec.name}`).toBeTruthy();
		const failures: string[] = [];
		const m = new Map<number, Measure>();
		for (const w of WIDTHS) {
			await page.setViewportSize({ width: w, height: 1080 });
			await page.goto(url!);
			await settle(page);
			m.set(w, await measure(page));
		}
		const a = m.get(1920)!;
		const b = m.get(3840)!;
		// 1. no fixed side column
		const at = new Map(a.cols.map((c) => [c.key, c]));
		for (const c of b.cols) {
			const o = at.get(c.key);
			if (o && c.cw >= o.cw * 1.25 && Math.abs(c.w - o.w) <= 3) failures.push(`fixed-width column ${c.label} is ${Math.round(c.w)}px at 1920 and 3840`);
		}
		// 2. no newspaper
		for (const w of WIDTHS) for (const s of m.get(w)!.split) failures.push(`list ${s.label} (${s.n} items) splits into ${s.lefts.length} columns at ${w}`);
		// 3. the page scales
		for (const w of WIDTHS) {
			const x = m.get(w)!;
			if (x.contentW < x.mainW * 0.85) failures.push(`page body is ${Math.round(x.contentW)}px of ${Math.round(x.mainW)}px main at ${w}`);
		}
		expect(Array.from(new Set(failures)), `${spec.name} (${url}): layout rule violations (opt out a real canvas/card grid with data-layout in markup)`).toEqual([]);
	});
}
